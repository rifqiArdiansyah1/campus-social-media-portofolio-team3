import asyncio
import json
import logging
from abc import ABC, abstractmethod
from typing import Dict, Optional, Sequence, Set

from fastapi import WebSocket
from fastapi.encoders import jsonable_encoder
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.entities import Conversation
from app.schemas.message import WsConversationUnavailableEvent

logger = logging.getLogger("campusfolio.ws")


class ChatPubSubBackend(ABC):
    """Abstract PubSub hub interface for single-worker memory or multi-worker PG LISTEN/NOTIFY."""

    @abstractmethod
    async def register_connection(self, user_id: int, websocket: WebSocket) -> None: ...

    @abstractmethod
    async def unregister_connection(self, user_id: int, websocket: WebSocket) -> None: ...

    @abstractmethod
    async def publish(self, user_ids: Sequence[int], event_payload: dict) -> None: ...

    @abstractmethod
    def publish_from_sync(self, user_ids: Sequence[int], event_payload: dict) -> None: ...


class InMemoryChatPubSubBackend(ChatPubSubBackend):
    def __init__(self) -> None:
        self._connections: Dict[int, Set[WebSocket]] = {}
        self._lock = asyncio.Lock()
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    async def register_connection(self, user_id: int, websocket: WebSocket) -> None:
        self._loop = asyncio.get_running_loop()
        async with self._lock:
            self._connections.setdefault(int(user_id), set()).add(websocket)

    async def unregister_connection(self, user_id: int, websocket: WebSocket) -> None:
        async with self._lock:
            sockets = self._connections.get(int(user_id))
            if not sockets:
                return
            sockets.discard(websocket)
            if not sockets:
                self._connections.pop(int(user_id), None)

    async def publish(self, user_ids: Sequence[int], event_payload: dict) -> None:
        encoded = jsonable_encoder(event_payload)
        dead_sockets = []
        async with self._lock:
            targets = [
                (int(uid), list(self._connections.get(int(uid), set())))
                for uid in dict.fromkeys(user_ids)
            ]

        for uid, sockets in targets:
            for ws in sockets:
                try:
                    await ws.send_json(encoded)
                except Exception:
                    dead_sockets.append((uid, ws))

        if dead_sockets:
            async with self._lock:
                for uid, ws in dead_sockets:
                    s = self._connections.get(uid)
                    if s:
                        s.discard(ws)
                        if not s:
                            self._connections.pop(uid, None)

    def publish_from_sync(self, user_ids: Sequence[int], event_payload: dict) -> None:
        if not self._loop or self._loop.is_closed():
            return
        try:
            asyncio.run_coroutine_threadsafe(self.publish(user_ids, event_payload), self._loop)
        except Exception as exc:
            logger.debug("Skipping sync WS dispatch: %s", exc)


class PostgresListenNotifyPubSubBackend(InMemoryChatPubSubBackend):
    """
    Multi-worker ChatPubSubBackend backed by PostgreSQL LISTEN/NOTIFY.
    Requires a Session/Direct connection (port 5432), not a transaction pooler.
    Dispatches locally as fallback when PG listener channel is not running.
    """

    CHANNEL = "cf_chat_events"

    async def publish(self, user_ids: Sequence[int], event_payload: dict) -> None:
        try:
            import psycopg2

            pg_url = (settings.MIGRATION_DATABASE_URL or settings.DATABASE_URL).replace(
                "postgresql+psycopg2://", "postgresql://"
            )
            envelope = json.dumps(
                {"user_ids": [int(u) for u in user_ids], "payload": jsonable_encoder(event_payload)}
            )
            conn = psycopg2.connect(pg_url)
            conn.autocommit = True
            with conn.cursor() as cur:
                cur.execute("SELECT pg_notify(%s, %s);", (self.CHANNEL, envelope))
            conn.close()
        except Exception as exc:
            logger.debug("PG NOTIFY fallback to in-memory dispatch: %s", exc)
        await super().publish(user_ids, event_payload)


def _create_ws_hub() -> ChatPubSubBackend:
    if settings.CHAT_PUBSUB_BACKEND == "postgres":
        return PostgresListenNotifyPubSubBackend()
    return InMemoryChatPubSubBackend()


ws_hub: ChatPubSubBackend = _create_ws_hub()


def notify_block_conversation_unavailable(db: Session, user_a_id: int, user_b_id: int) -> None:
    """Pushes neutral conversation.unavailable event to any active WS sockets on block."""
    low_id, high_id = min(int(user_a_id), int(user_b_id)), max(int(user_a_id), int(user_b_id))
    conv = (
        db.query(Conversation.conversation_id)
        .filter(
            and_(
                Conversation.participant_one_id == low_id,
                Conversation.participant_two_id == high_id,
            )
        )
        .first()
    )
    if not conv:
        return

    event = WsConversationUnavailableEvent(conversation_id=int(conv[0])).model_dump(mode="json")
    ws_hub.publish_from_sync([low_id, high_id], event)


def has_active_sockets_count(user_id: int) -> int:
    if isinstance(ws_hub, InMemoryChatPubSubBackend):
        return len(ws_hub._connections.get(int(user_id), set()))
    return 0


def find_counterpart_id(conv: Conversation, user_id: int) -> int:
    return int(
        conv.participant_two_id
        if int(conv.participant_one_id) == int(user_id)
        else conv.participant_one_id
    )


def get_viewer_conversation_filter(viewer_id: int):
    return or_(
        Conversation.participant_one_id == viewer_id,
        Conversation.participant_two_id == viewer_id,
    )
