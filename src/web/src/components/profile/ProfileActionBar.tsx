"use client";

import React from "react";
import Link from "next/link";
import {
  Ban,
  Check,
  Clock,
  Edit3,
  FileCheck,
  GraduationCap,
  Loader2,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  UserX,
} from "lucide-react";

export interface ProfileActionBarProfile {
  user_id: number;
  role: string;
  jurusan: string | null;
  friendship_status: "none" | "pending_sent" | "pending_received" | "friends" | "blocked";
  can_friend?: boolean;
  can_block?: boolean;
  can_bookmark?: boolean;
  is_bookmarked?: boolean;
  can_message?: boolean;
  message_mode?: string;
}

export interface ProfileActionBarProps {
  profile: ProfileActionBarProfile;
  isOwner: boolean;
  canFriendship: boolean;
  isStaffViewer: boolean;
  isCurrentStudent: boolean;
  isTargetStudent: boolean;
  currentUserRole?: string | null;
  currentUserJurusan?: string | null;
  isFriendActionLoading: boolean;
  onSendFriendRequest: () => void;
  onCancelFriendRequest: () => void;
  onAcceptFriendRequest: () => void;
  onRejectFriendRequest: () => void;
  onOpenUnfriendDialog: () => void;
  onOpenBlockDialog: () => void;
  // Hooks opsional untuk fitur v2 (Inkrement e)
  extraPeerActions?: React.ReactNode;
}

export function ProfileActionBar({
  profile,
  isOwner,
  canFriendship,
  isStaffViewer,
  isCurrentStudent,
  isTargetStudent,
  currentUserRole,
  currentUserJurusan,
  isFriendActionLoading,
  onSendFriendRequest,
  onCancelFriendRequest,
  onAcceptFriendRequest,
  onRejectFriendRequest,
  onOpenUnfriendDialog,
  onOpenBlockDialog,
  extraPeerActions,
}: ProfileActionBarProps) {
  return (
    <div className="flex items-center gap-2 self-stretch sm:self-auto justify-end flex-wrap">
      {isOwner ? (
        <Link
          href="/profile/edit"
          className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-primary bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-colors border border-indigo-200"
        >
          <Edit3 className="w-3.5 h-3.5" />
          <span>Edit Profil</span>
        </Link>
      ) : canFriendship ? (
        <>
          {extraPeerActions}

          {profile.friendship_status === "friends" ? (
            <div className="flex items-center gap-1.5">
              <span className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 rounded-xl border border-emerald-200">
                <Check className="w-3.5 h-3.5" />
                <span>Berteman</span>
              </span>
              <button
                type="button"
                onClick={onOpenUnfriendDialog}
                disabled={isFriendActionLoading}
                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors border border-border-subtle"
                title="Hapus Pertemanan"
                aria-label="Hapus Pertemanan"
              >
                <UserMinus className="w-4 h-4" />
              </button>
            </div>
          ) : profile.friendship_status === "pending_sent" ? (
            <div className="flex items-center gap-1.5">
              <span className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-700 bg-amber-50 rounded-xl border border-amber-200">
                <Clock className="w-3.5 h-3.5" />
                <span>Permintaan Terkirim</span>
              </span>
              <button
                type="button"
                onClick={onCancelFriendRequest}
                disabled={isFriendActionLoading}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors border border-border-subtle"
                title="Batalkan Permintaan"
              >
                {isFriendActionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "Batal"}
              </button>
            </div>
          ) : profile.friendship_status === "pending_received" ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onAcceptFriendRequest}
                disabled={isFriendActionLoading}
                className="flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors shadow-sm disabled:opacity-50"
              >
                {isFriendActionLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <UserCheck className="w-3.5 h-3.5" />
                )}
                <span>Terima</span>
              </button>
              <button
                type="button"
                onClick={onRejectFriendRequest}
                disabled={isFriendActionLoading}
                className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-xl transition-colors border border-border-subtle disabled:opacity-50"
              >
                <UserX className="w-3.5 h-3.5" />
                <span>Tolak</span>
              </button>
            </div>
          ) : profile.can_friend ? (
            <button
              type="button"
              onClick={onSendFriendRequest}
              disabled={isFriendActionLoading}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-primary hover:bg-primary-hover rounded-xl transition-colors shadow-sm disabled:opacity-50"
            >
              {isFriendActionLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <UserPlus className="w-3.5 h-3.5" />
              )}
              <span>Tambah Teman</span>
            </button>
          ) : null}

          {profile.can_block && (
            <button
              type="button"
              onClick={onOpenBlockDialog}
              className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
              title="Blokir pengguna"
              aria-label="Blokir pengguna"
            >
              <Ban className="w-4 h-4" />
            </button>
          )}
        </>
      ) : (
        <div className="flex items-center gap-2">
          {isStaffViewer && isTargetStudent ? (
            <>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-xl">
                <GraduationCap className="w-3.5 h-3.5 text-indigo-600" />
                <span>Mahasiswa Bimbingan {profile.jurusan ? `• ${profile.jurusan}` : ""}</span>
              </span>
              {((currentUserRole === "moderator" && currentUserJurusan === profile.jurusan) ||
                currentUserRole === "admin") && (
                <Link
                  href="/portfolio/review"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl transition shadow-xs"
                  title="Buka Antrean Review SKPI Kaprodi"
                >
                  <FileCheck className="w-3.5 h-3.5 text-amber-600" />
                  <span>Review SKPI</span>
                </Link>
              )}
            </>
          ) : isCurrentStudent && !isTargetStudent ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                {profile.role === "admin"
                  ? "Administrator Kampus"
                  : `Kaprodi • ${profile.jurusan || "Program Studi"}`}
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 rounded-xl">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-500" />
              <span>{profile.role === "admin" ? "Administrator" : "Koordinator Prodi"}</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
