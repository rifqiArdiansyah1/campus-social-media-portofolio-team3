"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import {
  AlertTriangle,
  Clock,
  CornerDownRight,
  Edit3,
  Flag,
  Loader2,
  MoreHorizontal,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { getInitials } from "@/lib/utils";
import { getStaffCommentBadgeLabel } from "@/lib/commentHelpers";
import type { CommentDetailResponse } from "@/types/api";

export interface CommentItemRowProps {
  comment: CommentDetailResponse;
  isReply?: boolean;
  isFocused?: boolean;
  isSavingEdit?: boolean;
  onReply?: (comment: CommentDetailResponse) => void;
  onSaveEdit: (commentId: number, nextIsi: string) => Promise<void>;
  onRequestDelete: (comment: CommentDetailResponse) => void;
  onReport: (comment: CommentDetailResponse) => void;
  onStaffTakedown: (comment: CommentDetailResponse) => void;
}

export const CommentItemRow = React.memo(function CommentItemRow({
  comment,
  isReply = false,
  isFocused = false,
  isSavingEdit = false,
  onReply,
  onSaveEdit,
  onRequestDelete,
  onReport,
  onStaffTakedown,
}: CommentItemRowProps) {
  const [isRevealed, setIsRevealed] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(comment.isi);

  // Tombstone rendering (anonymous user_id=null when staff takedown or parent delete with replies)
  if (comment.is_deleted) {
    return (
      <div
        id={`comment-${comment.comment_id}`}
        data-testid={`comment-tombstone-${comment.comment_id}`}
        className={`p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500 italic flex items-center gap-2 ${
          isReply ? "ml-7 border-l-2 border-l-slate-300" : ""
        } ${isFocused ? "ring-2 ring-primary/40" : ""}`}
      >
        <ShieldAlert className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
        <span>
          {comment.deleted_reason_label ||
            "Komentar ini telah dihapus."}
        </span>
      </div>
    );
  }

  // Reported & shielded placeholder (reversible)
  if (comment.reported_by_me && !isRevealed) {
    return (
      <div
        id={`comment-${comment.comment_id}`}
        data-testid={`comment-shielded-${comment.comment_id}`}
        className={`p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs ${
          isReply ? "ml-7" : ""
        }`}
      >
        <span className="text-slate-600 truncate">
          Komentar dari <strong>{comment.author?.nama || "Pengguna"}</strong> Anda laporkan.
        </span>
        <button
          type="button"
          onClick={() => setIsRevealed(true)}
          className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold text-[11px] hover:bg-slate-100 flex-shrink-0"
        >
          Buka tampilan
        </button>
      </div>
    );
  }

  const authorName = comment.author?.nama || "Sivitas CampusFolio";
  const staffLabel = getStaffCommentBadgeLabel(comment.author?.role, comment.author?.jurusan);
  const isOwnerPending =
    comment.is_owner &&
    (comment.status === "menunggu_review" ||
      comment.status === "direview" ||
      comment.status === "revisi" ||
      comment.status === "ditolak");
  const hasMenu =
    comment.can_edit || comment.can_delete || comment.can_report || comment.can_takedown;

  const handleSaveInlineEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = editText.trim();
    if (!trimmed || trimmed.length > 1000 || isSavingEdit) return;
    await onSaveEdit(comment.comment_id, trimmed);
    setIsEditing(false);
  };

  return (
    <div
      id={`comment-${comment.comment_id}`}
      data-testid={`comment-row-${comment.comment_id}`}
      className={`p-3.5 rounded-2xl border transition-colors ${
        isFocused
          ? "bg-indigo-50/60 border-primary ring-2 ring-primary/30"
          : "bg-white border-border-subtle"
      } ${isReply ? "ml-6 sm:ml-8 border-l-2 border-l-indigo-200" : ""}`}
    >
      {comment.reported_by_me && isRevealed && (
        <div className="mb-2 p-2 rounded-lg bg-slate-100 text-[11px] text-slate-600 flex items-center justify-between">
          <span>Komentar ini Anda laporkan.</span>
          <button
            type="button"
            onClick={() => setIsRevealed(false)}
            className="text-primary font-semibold hover:underline"
          >
            Sembunyikan kembali
          </button>
        </div>
      )}

      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-indigo-50 border border-indigo-100 text-primary font-bold text-[11px] flex items-center justify-center flex-shrink-0">
            {getInitials(authorName)}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {comment.author?.user_id ? (
                <Link
                  href={`/profile/${comment.author.user_id}`}
                  className="text-xs font-bold text-slate-900 hover:text-primary font-heading"
                >
                  {authorName}
                </Link>
              ) : (
                <span className="text-xs font-bold text-slate-900 font-heading">{authorName}</span>
              )}

              {staffLabel && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-primary text-[10px] font-bold">
                  <ShieldCheck className="w-3 h-3" />
                  <span>{staffLabel}</span>
                </span>
              )}

              {isOwnerPending && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                  <Clock className="w-2.5 h-2.5" />
                  <span>
                    {comment.status === "menunggu_review" || comment.status === "direview"
                      ? "Menunggu Tinjauan AI / Moderator"
                      : comment.status === "revisi"
                      ? "Perlu Revisi"
                      : "Ditolak"}
                  </span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mt-0.5">
              {comment.author?.jurusan && <span>{comment.author.jurusan}</span>}
              {comment.author?.jurusan && <span>•</span>}
              <time dateTime={comment.created_at}>
                {new Date(comment.created_at).toLocaleDateString("id-ID", {
                  day: "numeric",
                  month: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
              {comment.edited_at && <span className="italic">(disunting)</span>}
            </div>
          </div>
        </div>

        {hasMenu && (
          <Menu as="div" className="relative flex-shrink-0">
            <MenuButton
              aria-label={`Opsi komentar dari ${authorName}`}
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <MoreHorizontal className="w-4 h-4" />
            </MenuButton>
            <MenuItems
              transition
              className="absolute right-0 mt-1 w-44 rounded-xl bg-white shadow-lg border border-border-subtle py-1 z-20 text-xs font-medium focus:outline-none"
            >
              {comment.can_edit && (
                <MenuItem>
                  {({ focus }) => (
                    <button
                      type="button"
                      onClick={() => {
                        setEditText(comment.isi);
                        setIsEditing(true);
                      }}
                      className={`w-full flex items-center gap-2 px-3 py-2 text-left text-primary ${
                        focus ? "bg-indigo-50" : ""
                      }`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit Komentar</span>
                    </button>
                  )}
                </MenuItem>
              )}

              {comment.can_delete && (
                <MenuItem>
                  {({ focus }) => (
                    <button
                      type="button"
                      onClick={() => onRequestDelete(comment)}
                      className={`w-full flex items-center gap-2 px-3 py-2 text-left text-rose-700 ${
                        focus ? "bg-rose-50" : ""
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus Komentar</span>
                    </button>
                  )}
                </MenuItem>
              )}

              {comment.can_report && (
                <MenuItem>
                  {({ focus }) => (
                    <button
                      type="button"
                      onClick={() => onReport(comment)}
                      className={`w-full flex items-center gap-2 px-3 py-2 text-left text-slate-700 ${
                        focus ? "bg-slate-50" : ""
                      }`}
                    >
                      <Flag className="w-3.5 h-3.5 text-rose-500" />
                      <span>Laporkan Komentar</span>
                    </button>
                  )}
                </MenuItem>
              )}

              {comment.can_takedown && (
                <MenuItem>
                  {({ focus }) => (
                    <button
                      type="button"
                      onClick={() => onStaffTakedown(comment)}
                      className={`w-full flex items-center gap-2 px-3 py-2 text-left text-rose-700 ${
                        focus ? "bg-rose-50" : ""
                      }`}
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>Takedown Komentar</span>
                    </button>
                  )}
                </MenuItem>
              )}
            </MenuItems>
          </Menu>
        )}
      </div>

      {comment.moderation_note && (
        <div className="mt-2 p-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-start gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 flex-shrink-0 mt-0.5" />
          <span>Catatan Moderasi: {comment.moderation_note}</span>
        </div>
      )}

      {isEditing ? (
        <form onSubmit={handleSaveInlineEdit} className="mt-2.5 space-y-2">
          <textarea
            rows={2}
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            aria-label="Edit isi komentar"
            className="w-full text-xs p-2.5 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={isSavingEdit}
              onClick={() => setIsEditing(false)}
              className="px-3 py-1 rounded-lg text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSavingEdit || !editText.trim() || editText.length > 1000}
              className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-primary text-white hover:bg-primary/90 inline-flex items-center gap-1 disabled:opacity-50"
            >
              {isSavingEdit && <Loader2 className="w-3 h-3 animate-spin" />}
              <span>Simpan</span>
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-2 text-xs text-slate-800 whitespace-pre-line leading-relaxed font-body">
          {comment.isi}
        </p>
      )}

      {/* Depth-1 Reply Action (no comment likes per contract!) */}
      {!isReply && comment.can_reply && onReply && !isEditing && (
        <div className="mt-2 pt-2 border-t border-slate-100 flex items-center gap-3">
          <button
            type="button"
            onClick={() => onReply(comment)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-primary transition-colors"
          >
            <CornerDownRight className="w-3.5 h-3.5" />
            <span>Balas</span>
          </button>
        </div>
      )}
    </div>
  );
});
