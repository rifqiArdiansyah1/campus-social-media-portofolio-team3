import json
import os
import re
from pathlib import Path
from typing import Dict, Set, Tuple

from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from pydantic import TypeAdapter, ValidationError

from app.core.config import Settings
from app.main import app
from app.schemas.bookmark import BookmarkUpsertRequest
from app.schemas.comment import (
    CommentCreateRequest,
    CommentDecisionRequest,
    CommentDetailResponse,
    CommentTakedownRequest,
)
from app.schemas.message import (
    DirectMessageStartRequest,
    MessageCreateRequest,
    WsClientFrame,
    WsServerFrame,
)
from app.schemas.post import PostDetailResponse
from app.schemas.report import ReportActionRequest, ReportCreate

REPO_ROOT = Path(__file__).resolve().parents[3]
COMMITTED_OPENAPI_PATH = REPO_ROOT / "docs" / "openapi.json"

# Tracker Phase 2 -> Phase 3:
# Di akhir Fase 3 seluruh endpoint ini harus terimplementasi penuh dan set ini dikosongkan menjadi set().
EXPECTED_PHASE2_STUBS: Set[Tuple[str, str]] = {
    ("PUT", "/api/v1/posts/{id}/like"),
    ("DELETE", "/api/v1/posts/{id}/like"),
    ("GET", "/api/v1/posts/{id}/likes"),
    ("GET", "/api/v1/posts/{id}/comments"),
    ("POST", "/api/v1/posts/{id}/comments"),
    ("GET", "/api/v1/comments/{comment_id}/replies"),
    ("PATCH", "/api/v1/comments/{comment_id}"),
    ("DELETE", "/api/v1/comments/{comment_id}"),
    ("POST", "/api/v1/comments/{comment_id}/takedown"),
    ("GET", "/api/v1/moderation/comments/queue"),
    ("POST", "/api/v1/moderation/comments/{comment_id}/decision"),
    ("GET", "/api/v1/conversations"),
    ("POST", "/api/v1/conversations/direct"),
    ("GET", "/api/v1/conversations/{conversation_id}/messages"),
    ("POST", "/api/v1/conversations/{conversation_id}/messages"),
    ("POST", "/api/v1/conversations/{conversation_id}/read"),
    ("POST", "/api/v1/conversations/{conversation_id}/accept"),
    ("POST", "/api/v1/conversations/{conversation_id}/decline"),
    ("GET", "/api/v1/bookmarks"),
    ("PUT", "/api/v1/bookmarks/{target_id}"),
    ("DELETE", "/api/v1/bookmarks/{target_id}"),
    ("GET", "/api/v1/users/{id}/skpi-transcript-preview"),
    ("GET", "/api/v1/users/{id}/skpi-transcript.pdf"),
    ("GET", "/api/v1/skpi-transcripts/verify/{code}"),
}


def _collect_stub_operations(schema: dict) -> Dict[Tuple[str, str], dict]:
    stubs: Dict[Tuple[str, str], dict] = {}
    for path, methods in schema.get("paths", {}).items():
        for method, op in methods.items():
            if isinstance(op, dict) and op.get("x-stub") is True:
                stubs[(method.upper(), path)] = op
    return stubs


def _has_auth_dependency(dependant) -> bool:
    call = getattr(dependant, "call", None)
    call_name = getattr(call, "__name__", "") if call else ""
    if call_name in ("get_current_user", "role_checker"):
        return True
    return any(_has_auth_dependency(sub) for sub in getattr(dependant, "dependencies", []))


def _collect_route_lookup(app_obj) -> Dict[Tuple[str, str], APIRoute]:
    lookup: Dict[Tuple[str, str], APIRoute] = {}
    try:
        from fastapi.routing import iter_route_contexts

        for ctx in iter_route_contexts(app_obj.routes):
            route = getattr(ctx, "route", None)
            if isinstance(route, APIRoute):
                path = getattr(ctx, "path", None) or route.path_format
                methods = getattr(ctx, "methods", None) or getattr(route, "methods", None) or []
                for method in methods:
                    lookup[(method.upper(), path)] = route
        if lookup:
            return lookup
    except ImportError:
        pass

    def _walk(routes, prefix: str = "") -> None:
        for route in routes:
            if isinstance(route, APIRoute):
                full_path = (
                    route.path_format
                    if route.path_format.startswith(prefix)
                    else f"{prefix}{route.path_format}"
                )
                for method in route.methods or []:
                    lookup[(method.upper(), full_path)] = route
            elif hasattr(route, "routes"):
                sub_prefix = getattr(route, "path", "") or ""
                _walk(route.routes, f"{prefix}{sub_prefix}")

    _walk(app_obj.routes)
    return lookup


def test_openapi_json_matches_app_without_drift():
    assert COMMITTED_OPENAPI_PATH.exists(), f"Missing committed OpenAPI spec at {COMMITTED_OPENAPI_PATH}"
    original_version = app.version
    try:
        app.version = Settings.model_fields["VERSION"].default or original_version
        app.openapi_schema = None
        live_schema = app.openapi()
    finally:
        app.version = original_version
        app.openapi_schema = None

    with COMMITTED_OPENAPI_PATH.open("r", encoding="utf-8") as f:
        committed_schema = json.load(f)

    assert live_schema == committed_schema, (
        "docs/openapi.json out of sync with FastAPI app! Jalankan `python scripts/export_openapi.py`."
    )


def test_v2_stub_inventory_and_phase3_gate():
    app.openapi_schema = None
    schema = app.openapi()
    actual_stubs = set(_collect_stub_operations(schema).keys())

    if os.getenv("ENFORCE_NO_STUBS") == "1":
        assert actual_stubs == set(), f"Masih terdapat endpoint x-stub yang belum selesai: {sorted(actual_stubs)}"
    else:
        assert actual_stubs == EXPECTED_PHASE2_STUBS


def test_all_v2_stubs_require_authentication():
    app.openapi_schema = None
    schema = app.openapi()
    stubs = _collect_stub_operations(schema)
    assert stubs, "Daftar stub OpenAPI kosong secara tidak terduga."

    route_lookup = _collect_route_lookup(app)

    client = TestClient(app)

    for (method, path), op in stubs.items():
        # 1. OpenAPI security declaration wajib ada
        assert op.get("security"), f"Stub {method} {path} wajib mendeklarasikan security scheme di OpenAPI"

        # 2. FastAPI dependency tree wajib menyertakan get_current_user atau require_roles
        api_route = route_lookup.get((method, path))
        assert api_route is not None, f"Route {method} {path} tidak ditemukan di app.routes"
        assert _has_auth_dependency(api_route.dependant), (
            f"Stub {method} {path} tidak terproteksi dependency autentikasi FastAPI"
        )

        # 3. Runtime check untuk metode tanpa body wajib mengembalikan 401 saat anonim
        if method in ("GET", "DELETE"):
            concrete_path = re.sub(r"\{[^}]+\}", "1", path)
            resp = client.request(method, concrete_path)
            assert resp.status_code == 401, (
                f"Stub {method} {concrete_path} tanpa token seharusnya 401, dapat {resp.status_code}"
            )


def test_websocket_and_zero_leakage_contracts_present():
    app.openapi_schema = None
    schema = app.openapi()
    schemas = schema.get("components", {}).get("schemas", {})

    required_schemas = [
        "WsClientFrame",
        "WsServerFrame",
        "WsAuthFrame",
        "WsPingFrame",
        "WsReadFrame",
        "WsAuthOkEvent",
        "WsMessageNewEvent",
        "WsConversationUpdatedEvent",
        "WsConversationReadEvent",
        "WsConversationUnavailableEvent",
        "WsErrorEvent",
        "PostDetailResponse",
        "PostLikeStatusResponse",
        "CommentDetailResponse",
        "CommentThreadResponse",
        "ConversationSummaryResponse",
        "ConversationParticipantBrief",
        "BookmarkItemResponse",
        "SkpiTranscriptPreviewResponse",
        "SkpiCategoryBreakdown",
        "SkpiTranscriptVerifyResponse",
        "ReportCreate",
        "ReportResponse",
    ]
    for model_name in required_schemas:
        assert model_name in schemas, f"Schema {model_name} tidak ditemukan di OpenAPI components.schemas"

    # Zero-leakage assertions: tidak boleh ada is_blocked_pair atau nilai "blocked" di kontrak DM / capability
    participant_props = schemas["ConversationParticipantBrief"]["properties"]
    assert "is_blocked_pair" not in participant_props
    assert "blocked" not in json.dumps(participant_props["friendship_status"]).lower()

    for model_name in ("PublicProfileResponse", "StudentSearchResult", "RecommendationItem", "BookmarkItemResponse"):
        props = schemas[model_name]["properties"]
        assert "is_blocked_pair" not in props
        assert "blocked" not in json.dumps(props["message_mode"]).lower()
        assert "ai_match_percent" not in props

    # Pastikan fail-closed defaults pada PostDetailResponse
    post_props = schemas["PostDetailResponse"]["properties"]
    for flag in ("can_like", "can_comment", "can_message_author", "is_liked"):
        assert post_props[flag].get("default") is False

    # Pastikan tombstone anonim (user_id nullable) pada CommentDetailResponse
    comment_props = schemas["CommentDetailResponse"]["properties"]
    assert "anyOf" in comment_props["user_id"] or comment_props["user_id"].get("nullable") is True


def test_v2_pydantic_validators_and_ws_discriminators():
    import pytest

    # 1. ReportCreate kompatibel mundur + tolak target konflik
    v1_rep = ReportCreate(post_id=10, kategori_laporan="spam")
    assert v1_rep.target_type == "post" and v1_rep.target_id == 10

    v2_msg = ReportCreate(target_type="message", target_id=42, kategori_laporan="ujaran_kebencian")
    assert v2_msg.post_id is None and v2_msg.target_id == 42

    with pytest.raises(ValidationError):
        ReportCreate(post_id=10, target_type="comment", target_id=10)
    with pytest.raises(ValidationError):
        ReportCreate(target_type="comment")  # missing target_id
    with pytest.raises(ValidationError):
        ReportCreate(kategori_laporan="spam")  # missing target altogether

    # 2. ReportActionRequest v2 actions
    act = ReportActionRequest(
        status="selesai",
        tindakan_diambil="pesan_dihapus",
        catatan_tinjauan="Pesan melanggar kode etik kolaborasi.",
    )
    assert act.tindakan_diambil == "pesan_dihapus"

    # 3. Comment validators & fail-closed tombstone defaults
    c_req = CommentCreateRequest(isi="  Mantap sekali proyeknya!  ", parent_comment_id=5)
    assert c_req.isi == "Mantap sekali proyeknya!"
    with pytest.raises(ValidationError):
        CommentCreateRequest(isi="   ")
    with pytest.raises(ValidationError):
        CommentDecisionRequest(keputusan="tolak", catatan="pend")
    with pytest.raises(ValidationError):
        CommentTakedownRequest(alasan_hapus="abc")

    # 4. DM paired refs & client_message_id
    dm = DirectMessageStartRequest(
        recipient_id=2,
        isi="Halo, boleh gabung tim?",
        client_message_id="uuid-12345678",
        context_type="post",
        context_ref_id=7,
    )
    assert dm.context_ref_id == 7
    with pytest.raises(ValidationError):
        DirectMessageStartRequest(
            recipient_id=2,
            isi="Halo",
            client_message_id="short",
        )
    with pytest.raises(ValidationError):
        MessageCreateRequest(
            isi="Lampiran tidak lengkap",
            client_message_id="uuid-12345678",
            attachment_type="portfolio",
        )

    # 5. Bookmark 160-char trim
    bm_empty = BookmarkUpsertRequest(catatan="   ")
    assert bm_empty.catatan is None
    with pytest.raises(ValidationError):
        BookmarkUpsertRequest(catatan="x" * 161)

    # 6. WebSocket discriminated unions
    ws_client = TypeAdapter(WsClientFrame).validate_python({"type": "ping"})
    assert ws_client.type == "ping"
    ws_server = TypeAdapter(WsServerFrame).validate_python(
        {"type": "conversation.unavailable", "conversation_id": 99}
    )
    assert ws_server.type == "conversation.unavailable"
    assert "diblokir" not in ws_server.reason_message.lower()

    # 7. Runtime schema fail-closed defaults
    assert PostDetailResponse.model_fields["can_like"].default is False
    assert CommentDetailResponse.model_fields["user_id"].default is None
