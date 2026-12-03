"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  UserPlus,
  Check,
  CheckCircle2,
  ExternalLink,
  Bookmark,
  MessageSquare,
} from "lucide-react";
import { StudentSearchResult } from "@/services/searchService";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { apiClient } from "@/lib/api";
import { BookmarkNoteModal } from "@/components/features/BookmarkNoteModal";

interface StudentResultCardProps {
  student: StudentSearchResult;
  onCollaborationInvite?: (student: StudentSearchResult) => void;
  onSkillClick?: (skillName: string) => void;
  onBookmarkUpdated?: (targetUserId: number, isBookmarked: boolean, catatan: string | null) => void;
}

export const StudentResultCard: React.FC<StudentResultCardProps> = ({
  student,
  onCollaborationInvite,
  onSkillClick,
  onBookmarkUpdated,
}) => {
  const { user } = useAuth();
  const toast = useToast();
  const isStudent = user?.role === "mahasiswa";
  const isSelf = Boolean(student.is_self || student.friendship_status === "self" || (user && user.user_id === student.user_id));
  const [friendStatus, setFriendStatus] = useState<string | null>(student.friendship_status);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isBookmarked, setIsBookmarked] = useState(Boolean(student.is_bookmarked));
  const [bookmarkNote, setBookmarkNote] = useState<string | null>(student.bookmark_note ?? null);
  const [bookmarkModalOpen, setBookmarkModalOpen] = useState(false);

  useEffect(() => {
    setIsBookmarked(Boolean(student.is_bookmarked));
    setBookmarkNote(student.bookmark_note ?? null);
  }, [student.is_bookmarked, student.bookmark_note]);

  const canMessage =
    student.can_message &&
    student.message_mode !== "unavailable" &&
    student.message_mode !== "forbidden";

  const initials = student.nama
    ? student.nama
        .split(" ")
        .slice(0, 2)
        .map((w) => w[0])
        .join("")
        .toUpperCase()
    : "CF";

  const handleSendFriendRequest = async () => {
    if (isSelf) return;
    try {
      setIsSubmitting(true);
      await apiClient.post("/friendships", {
        addressee_id: student.user_id,
      });
      setFriendStatus("menunggu");
      toast.success(`Permintaan pertemanan terkirim ke ${student.nama}.`);
    } catch (err: any) {
      const errCode = err?.response?.data?.code;
      const errDetail = err?.response?.data?.detail || "";

      if (errCode === "PENDING_REQUEST_EXISTS" || errDetail.toLowerCase().includes("sudah dikirimkan")) {
        setFriendStatus("menunggu");
        toast.info("Permintaan pertemanan sudah pernah dikirimkan sebelumnya dan sedang menunggu respon.");
      } else if (errCode === "ALREADY_FRIENDS" || errDetail.toLowerCase().includes("sudah berteman")) {
        setFriendStatus("diterima");
        toast.info("Anda sudah berteman dengan mahasiswa ini.");
      } else {
        toast.error(errDetail || "Gagal mengirim permintaan pertemanan.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <article
      data-testid={`student-card-${student.user_id}`}
      className="p-5 rounded-2xl bg-white border border-border-subtle shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between space-y-4"
    >
      <div className="space-y-3">
        {/* Header: Avatar, Name, Jurusan & NIM */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-200 text-primary font-bold text-base flex items-center justify-center flex-shrink-0 shadow-sm">
              <span>{initials}</span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <Link
                  href={`/profile/${student.user_id}`}
                  className="font-bold text-sm text-slate-900 font-heading hover:text-primary transition-colors truncate"
                >
                  {student.nama}
                </Link>
                {isSelf ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/10 text-primary border border-primary/20">
                    Anda
                  </span>
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                )}
              </div>
              <p className="text-xs text-slate-500 font-body truncate">
                {student.jurusan || "Program Studi Kampus"}
                {student.angkatan ? ` • Angkatan '${String(student.angkatan).slice(-2)}` : ""}
              </p>
            </div>
          </div>
          {isStudent && !isSelf && student.can_bookmark && (
            <button
              type="button"
              onClick={() => setBookmarkModalOpen(true)}
              aria-label={isBookmarked ? `Edit bookmark ${student.nama}` : `Simpan ${student.nama}`}
              title={isBookmarked ? "Edit Bookmark & Catatan" : "Simpan ke Profil Tersimpan"}
              className={`p-2 rounded-xl border transition-colors flex-shrink-0 ${
                isBookmarked
                  ? "bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100"
                  : "bg-slate-50 border-slate-200 text-slate-500 hover:text-amber-700 hover:bg-amber-50"
              }`}
            >
              <Bookmark className={`w-4 h-4 ${isBookmarked ? "fill-current" : ""}`} />
            </button>
          )}
        </div>

        {/* Bio */}
        {student.bio && (
          <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed font-body">
            {student.bio}
          </p>
        )}

        {/* Skills Chips */}
        {student.skills && student.skills.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {student.skills.slice(0, 5).map((s) => (
              <button
                key={s.skill_id}
                type="button"
                onClick={() => onSkillClick?.(s.nama)}
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium transition ${
                  s.tipe === "minat"
                    ? "bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
                    : "bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200"
                } ${onSkillClick ? "cursor-pointer" : ""}`}
                title={onSkillClick ? `Cari mahasiswa dengan keahlian ${s.nama}` : undefined}
              >
                {s.nama}
              </button>
            ))}
            {student.skills.length > 5 && (
              <span className="text-[10px] text-slate-400 self-center">
                +{student.skills.length - 5} lainnya
              </span>
            )}
          </div>
        )}
      </div>

      {/* Action Footer */}
      <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
        <Link
          href={`/profile/${student.user_id}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
        >
          <span>{isSelf ? "Lihat Profil Saya" : "Lihat Portofolio"}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>

        <div className="flex items-center gap-2 flex-wrap">
          {isStudent && !isSelf && canMessage && (
            <button
              type="button"
              onClick={() => onCollaborationInvite?.(student)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-primary border border-indigo-200 text-xs font-semibold transition"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Pesan</span>
            </button>
          )}

          {isSelf ? (
            <span className="inline-flex items-center gap-1 text-xs text-primary bg-primary/10 px-2.5 py-1 rounded-lg border border-primary/20 font-semibold">
              Profil Anda
            </span>
          ) : isStudent ? (
            friendStatus === "diterima" ? (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 font-medium">
                <Check className="w-3.5 h-3.5" />
                <span>Berteman</span>
              </span>
            ) : friendStatus === "menunggu" ? (
              <span className="inline-flex items-center gap-1 text-xs text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200 font-medium">
                <span>Menunggu</span>
              </span>
            ) : (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSendFriendRequest}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-primary hover:text-white text-slate-700 text-xs font-semibold transition active:scale-95 disabled:opacity-50"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Tambah Teman</span>
              </button>
            )
          ) : (
            <span className="inline-flex items-center gap-1 text-xs text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg border border-indigo-200 font-medium">
              <span>Mahasiswa</span>
            </span>
          )}
        </div>
      </div>

      {bookmarkModalOpen && (
        <BookmarkNoteModal
          isOpen={true}
          onClose={() => setBookmarkModalOpen(false)}
          targetUserId={student.user_id}
          targetNama={student.nama}
          targetJurusan={student.jurusan}
          initialBookmarked={isBookmarked}
          initialNote={bookmarkNote}
          onSaved={(status) => {
            setIsBookmarked(status.is_bookmarked);
            setBookmarkNote(status.catatan ?? null);
            onBookmarkUpdated?.(student.user_id, status.is_bookmarked, status.catatan ?? null);
          }}
        />
      )}
    </article>
  );
};
