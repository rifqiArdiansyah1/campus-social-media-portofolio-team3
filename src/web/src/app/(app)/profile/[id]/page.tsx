"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Mail,
  GraduationCap,
  Calendar,
  Award,
  Heart,
  Globe,
  ShieldAlert,
  FolderOpen,
  Bookmark,
  MessageSquare,
  FileText,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { apiClient } from "@/lib/api";
import { getInitials, getApiErrorMessage } from "@/lib/utils";
import { EmptyState } from "@/components/common/EmptyState";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ProfileActionBar } from "@/components/profile/ProfileActionBar";
import {
  ProfilePortfolioTabs,
  ProfileSkpiSummary,
  PublicPortfolioItem,
} from "@/components/profile/ProfilePortfolioTabs";
import { BookmarkNoteModal } from "@/components/features/BookmarkNoteModal";
import { CollaborationDmModal } from "@/components/features/CollaborationDmModal";
import { SkpiTranscriptPreviewModal } from "@/components/features/SkpiTranscriptPreviewModal";
import { VerifySkpiModal } from "@/components/features/VerifySkpiModal";
import type { CollaborationMessageMode } from "@/types/api";

interface UserSkillData {
  skill_id: number;
  nama: string;
  tipe: "skill" | "minat";
  level: "pemula" | "menengah" | "mahir";
}

interface PublicProfileData {
  user_id: number;
  nama: string;
  jurusan: string | null;
  angkatan: number | null;
  bio: string | null;
  kontak_url: string | null;
  role: string;
  created_at: string;
  skills: UserSkillData[];
  friendship_status: "none" | "pending_sent" | "pending_received" | "friends" | "blocked";
  friendship_id?: number | null;
  friendship_direction?: "incoming" | "outgoing" | null;
  blocked_by_me: boolean;
  can_friend?: boolean;
  can_block?: boolean;
  can_unblock?: boolean;
  is_bookmarked?: boolean;
  bookmark_note?: string | null;
  can_bookmark?: boolean;
  can_message?: boolean;
  message_mode?: CollaborationMessageMode;
  nim: string | null;
  email: string | null;
  is_visible: boolean;
}

export default function ProfileDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user: currentUser } = useAuth();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const [profile, setProfile] = useState<PublicProfileData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isNotFound, setIsNotFound] = useState(false);
  const [activeTab, setActiveTab] = useState<"portfolio" | "skpi">("portfolio");
  const [portfolios, setPortfolios] = useState<PublicPortfolioItem[]>([]);
  const [skpiSummary, setSkpiSummary] = useState<ProfileSkpiSummary | null>(null);

  const [blockDialogOpen, setBlockDialogOpen] = useState(false);
  const [unblockDialogOpen, setUnblockDialogOpen] = useState(false);
  const [unfriendDialogOpen, setUnfriendDialogOpen] = useState(false);
  const [bookmarkModalOpen, setBookmarkModalOpen] = useState(false);
  const [dmModalOpen, setDmModalOpen] = useState(false);
  const [skpiPreviewModalOpen, setSkpiPreviewModalOpen] = useState(false);
  const [verifySkpiModalOpen, setVerifySkpiModalOpen] = useState(false);
  const [isFriendActionLoading, setIsFriendActionLoading] = useState(false);

  const rawId = params?.id;
  const isMeParam = !rawId || rawId === "me";

  const fetchProfile = useCallback(async () => {
    try {
      setIsLoading(true);
      setIsNotFound(false);

      let targetId: number | string;

      if (isMeParam) {
        const meRes = await apiClient.get<{ user_id: number }>("/users/me");
        targetId = meRes.data.user_id;
      } else {
        targetId = rawId as string;
      }

      const [resProfile, resPortfolios, resSkpi] = await Promise.allSettled([
        apiClient.get<PublicProfileData>(`/users/${targetId}`),
        apiClient.get<PublicPortfolioItem[]>(`/portfolio?user_id=${targetId}`),
        apiClient.get<ProfileSkpiSummary>(`/users/${targetId}/skpi-summary`),
      ]);

      if (resProfile.status === "fulfilled") {
        setProfile(resProfile.value.data);
      } else {
        const err = resProfile.reason as any;
        if (err?.response?.status === 404) {
          setIsNotFound(true);
          return;
        }
        toastRef.current.error(getApiErrorMessage(err, "Gagal memuat profil pengguna"));
      }

      if (resPortfolios.status === "fulfilled") {
        setPortfolios(resPortfolios.value.data);
      }
      if (resSkpi.status === "fulfilled") {
        setSkpiSummary(resSkpi.value.data);
      }
    } catch (err: any) {
      if (err.response?.status === 404) {
        setIsNotFound(true);
      } else {
        toastRef.current.error(getApiErrorMessage(err, "Gagal memuat profil pengguna"));
      }
    } finally {
      setIsLoading(false);
    }
  }, [rawId, isMeParam]);

  const handleViewDocument = async (portfolioId: number) => {
    const win = window.open("about:blank", "_blank");
    try {
      const res = await apiClient.get<{ signed_url: string }>(`/portfolio/${portfolioId}/file`);
      if (win) {
        win.location.href = res.data.signed_url;
      }
    } catch (err: any) {
      if (win) win.close();
      toast.error(err.message || "Gagal membuka dokumen bukti.");
    }
  };

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const currentUserId = currentUser?.user_id ?? (currentUser as any)?.id;
  const isOwner = Boolean(
    currentUser && profile && (currentUserId === profile.user_id || isMeParam)
  );

  const isCurrentStudent = currentUser?.role === "mahasiswa";
  const isTargetStudent = profile?.role === "mahasiswa";
  const isStaffViewer = currentUser?.role === "moderator" || currentUser?.role === "admin";
  const canFriendship = !isOwner && isCurrentStudent && isTargetStudent;

  const skillsList = profile?.skills?.filter((s) => s.tipe === "skill") || [];
  const minatsList = profile?.skills?.filter((s) => s.tipe === "minat") || [];

  const handleSendFriendRequest = async () => {
    if (!profile) return;
    try {
      setIsFriendActionLoading(true);
      const res = await apiClient.post<{ friendship_id: number }>("/friendships", {
        addressee_id: profile.user_id,
      });
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              friendship_status: "pending_sent",
              friendship_id: res.data.friendship_id,
              friendship_direction: "outgoing",
            }
          : null
      );
      toast.success("Permohonan pertemanan berhasil dikirim!");
    } catch (err: any) {
      const code = err.response?.data?.code;
      if (code === "INCOMING_REQUEST_EXISTS") {
        const fid = err.response?.data?.friendship_id;
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                friendship_status: "pending_received",
                friendship_id: fid,
                friendship_direction: "incoming",
              }
            : null
        );
        toast.info("Pengguna ini telah mengirim permohonan terlebih dahulu. Anda dapat langsung menerimanya.");
      } else {
        toast.error(getApiErrorMessage(err, "Gagal mengirim permohonan pertemanan."));
      }
    } finally {
      setIsFriendActionLoading(false);
    }
  };

  const handleCancelFriendRequest = async () => {
    if (!profile?.friendship_id) return;
    try {
      setIsFriendActionLoading(true);
      await apiClient.delete(`/friendships/${profile.friendship_id}`);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              friendship_status: "none",
              friendship_id: null,
              friendship_direction: null,
            }
          : null
      );
      toast.info("Permohonan pertemanan dibatalkan.");
    } catch (err: any) {
      toast.error(getApiErrorMessage(err, "Gagal membatalkan permohonan."));
    } finally {
      setIsFriendActionLoading(false);
    }
  };

  const handleAcceptFriendRequest = async () => {
    if (!profile?.friendship_id) return;
    try {
      setIsFriendActionLoading(true);
      await apiClient.patch(`/friendships/${profile.friendship_id}`, { status: "diterima" });
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              friendship_status: "friends",
            }
          : null
      );
      toast.success("Permohonan pertemanan diterima!");
    } catch (err: any) {
      toast.error(getApiErrorMessage(err, "Gagal menerima permohonan pertemanan."));
    } finally {
      setIsFriendActionLoading(false);
    }
  };

  const handleRejectFriendRequest = async () => {
    if (!profile?.friendship_id) return;
    try {
      setIsFriendActionLoading(true);
      await apiClient.patch(`/friendships/${profile.friendship_id}`, { status: "ditolak" });
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              friendship_status: "none",
              friendship_id: null,
              friendship_direction: null,
            }
          : null
      );
      toast.info("Permohonan pertemanan ditolak.");
    } catch (err: any) {
      toast.error(getApiErrorMessage(err, "Gagal menolak permohonan pertemanan."));
    } finally {
      setIsFriendActionLoading(false);
    }
  };

  const handleUnfriend = async () => {
    if (!profile?.friendship_id) return;
    try {
      setIsFriendActionLoading(true);
      await apiClient.delete(`/friendships/${profile.friendship_id}`);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              friendship_status: "none",
              friendship_id: null,
              friendship_direction: null,
            }
          : null
      );
      setUnfriendDialogOpen(false);
      toast.info(`Pertemanan dengan ${profile.nama} telah diputus.`);
    } catch (err: any) {
      toast.error(getApiErrorMessage(err, "Gagal memutuskan pertemanan."));
    } finally {
      setIsFriendActionLoading(false);
    }
  };

  const handleBlockUser = async () => {
    if (!profile) return;
    try {
      await apiClient.post("/blocks", { blocked_id: Number(profile.user_id) });
      setBlockDialogOpen(false);
      toast.warning(`Anda telah memblokir ${profile.nama}.`);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              blocked_by_me: true,
              friendship_status: "blocked",
              can_block: false,
              can_unblock: true,
              can_friend: false,
              friendship_id: null,
              friendship_direction: null,
              skills: [],
              bio: null,
              kontak_url: null,
            }
          : null
      );
    } catch (err: any) {
      toast.error(getApiErrorMessage(err, "Gagal memblokir pengguna."));
    }
  };

  const handleUnblockUser = async () => {
    if (!profile) return;
    try {
      await apiClient.delete(`/blocks/${profile.user_id}`);
      setUnblockDialogOpen(false);
      toast.success(`Blokir terhadap ${profile.nama} telah dibuka.`);
      fetchProfile();
    } catch (err: any) {
      toast.error(getApiErrorMessage(err, "Gagal membuka blokir pengguna."));
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-4xl mx-auto space-y-6 animate-pulse">
        <div className="h-44 bg-white rounded-2xl border border-slate-200 p-6 flex gap-4">
          <div className="w-16 h-16 rounded-full bg-slate-200"></div>
          <div className="flex-1 space-y-2">
            <div className="h-5 w-40 bg-slate-200 rounded"></div>
            <div className="h-4 w-60 bg-slate-100 rounded"></div>
            <div className="h-4 w-48 bg-slate-100 rounded"></div>
          </div>
        </div>
      </div>
    );
  }

  if (isNotFound || !profile) {
    return (
      <div className="max-w-2xl mx-auto py-12">
        <EmptyState
          title="Profil Tidak Tersedia"
          description="Profil tidak dapat ditemukan atau tidak tersedia saat ini."
          icon={FolderOpen}
          actionText="Kembali ke Beranda"
          onAction={() => router.push("/home")}
        />
      </div>
    );
  }

  const canViewEvidenceFile =
    isOwner ||
    currentUser?.role === "admin" ||
    (currentUser?.role === "moderator" && currentUser?.jurusan === profile.jurusan);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {(profile.can_unblock || profile.blocked_by_me) && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs">
            <ShieldAlert className="w-4 h-4 text-amber-600 flex-shrink-0" />
            <span>
              Anda telah memblokir pengguna ini. Data detail dan linimasa karya disembunyikan.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setUnblockDialogOpen(true)}
            className="text-xs font-semibold px-3 py-1 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 transition-colors"
          >
            Buka Blokir
          </button>
        </div>
      )}

      <div className="p-6 rounded-2xl bg-white border border-border-subtle shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-indigo-50 border border-indigo-200 text-primary font-bold text-2xl flex items-center justify-center flex-shrink-0 shadow-sm">
              {getInitials(profile.nama)}
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl font-bold text-slate-900 font-heading">{profile.nama}</h1>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50 text-primary border border-indigo-200 uppercase tracking-wide">
                  {profile.role}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                {profile.jurusan && (
                  <div className="flex items-center gap-1">
                    <GraduationCap className="w-3.5 h-3.5 text-primary" />
                    <span>{profile.jurusan}</span>
                  </div>
                )}
                {profile.angkatan && (
                  <div className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    <span>Angkatan {profile.angkatan}</span>
                  </div>
                )}
              </div>

              {(profile.nim || profile.email) && (
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 pt-1">
                  {profile.nim && (
                    <span className="font-mono bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                      NIM: {profile.nim}
                    </span>
                  )}
                  {profile.email && (
                    <div className="flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      <span>{profile.email}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <ProfileActionBar
            profile={profile}
            isOwner={isOwner}
            canFriendship={canFriendship}
            isStaffViewer={isStaffViewer}
            isCurrentStudent={isCurrentStudent}
            isTargetStudent={isTargetStudent}
            currentUserRole={currentUser?.role}
            currentUserJurusan={currentUser?.jurusan}
            isFriendActionLoading={isFriendActionLoading}
            onSendFriendRequest={handleSendFriendRequest}
            onCancelFriendRequest={handleCancelFriendRequest}
            onAcceptFriendRequest={handleAcceptFriendRequest}
            onRejectFriendRequest={handleRejectFriendRequest}
            onOpenUnfriendDialog={() => setUnfriendDialogOpen(true)}
            onOpenBlockDialog={() => setBlockDialogOpen(true)}
            extraPeerActions={
              <>
                {profile.can_bookmark && (
                  <button
                    type="button"
                    onClick={() => setBookmarkModalOpen(true)}
                    className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border transition-colors ${
                      profile.is_bookmarked
                        ? "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                        : "bg-white text-slate-700 border-slate-200 hover:bg-amber-50 hover:text-amber-800"
                    }`}
                  >
                    <Bookmark className={`w-3.5 h-3.5 ${profile.is_bookmarked ? "fill-current" : ""}`} />
                    <span>{profile.is_bookmarked ? "Tersimpan" : "Simpan"}</span>
                  </button>
                )}
                {profile.can_message &&
                  profile.message_mode !== "unavailable" &&
                  profile.message_mode !== "forbidden" && (
                    <button
                      type="button"
                      onClick={() => setDmModalOpen(true)}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-primary bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Kirim Pesan</span>
                    </button>
                  )}
              </>
            }
          />
        </div>

        {profile.bio && (
          <div className="pt-4 border-t border-border-subtle">
            <h2 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Tentang Saya
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed font-body whitespace-pre-line">
              {profile.bio}
            </p>
          </div>
        )}

        {profile.kontak_url && (
          <div className="pt-3 border-t border-border-subtle">
            <a
              href={profile.kontak_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{profile.kontak_url}</span>
            </a>
          </div>
        )}
      </div>

      {!profile.blocked_by_me && (
        <div className="p-6 rounded-2xl bg-white border border-border-subtle shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-slate-900 font-heading">
            Kompetensi & Minat Karir
          </h2>

          <div className="space-y-4">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-2">
                <Award className="w-4 h-4 text-indigo-600" />
                <span>Keahlian Utama ({skillsList.length})</span>
              </div>
              {skillsList.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {skillsList.map((skill) => (
                    <span
                      key={skill.skill_id}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-indigo-100 bg-indigo-50/60 text-xs font-medium text-slate-800 shadow-sm"
                    >
                      <span>{skill.nama}</span>
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.2 rounded-md ${
                          skill.level === "mahir"
                            ? "bg-emerald-100 text-emerald-800"
                            : skill.level === "menengah"
                            ? "bg-blue-100 text-blue-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {skill.level}
                      </span>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">Belum ada keahlian terdaftar</p>
              )}
            </div>

            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-2">
                <Heart className="w-4 h-4 text-rose-600" />
                <span>Minat & Eksplorasi ({minatsList.length})</span>
              </div>
              {minatsList.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {minatsList.map((minat) => (
                    <span
                      key={minat.skill_id}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-rose-100 bg-rose-50/60 text-xs font-medium text-slate-800 shadow-sm"
                    >
                      <span>{minat.nama}</span>
                      <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded-md bg-rose-100 text-rose-800">
                        {minat.level}
                      </span>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">Belum ada minat terdaftar</p>
              )}
            </div>
          </div>
        </div>
      )}

      {!profile.blocked_by_me && (
        <ProfilePortfolioTabs
          activeTab={activeTab}
          onTabChange={setActiveTab}
          portfolios={portfolios}
          skpiSummary={skpiSummary}
          isOwner={isOwner}
          canViewEvidenceFile={canViewEvidenceFile}
          onViewDocument={handleViewDocument}
          skpiHeaderAction={
            isTargetStudent && (canViewEvidenceFile || isOwner) ? (
              <div className="flex items-center gap-2 pb-2">
                <button
                  type="button"
                  onClick={() => setSkpiPreviewModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Transkrip PDF SKPI</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVerifySkpiModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-primary border border-indigo-200 text-xs font-semibold transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Verifikasi Kode SKPI</span>
                </button>
              </div>
            ) : undefined
          }
        />
      )}

      <ConfirmDialog
        isOpen={blockDialogOpen}
        onClose={() => setBlockDialogOpen(false)}
        onConfirm={handleBlockUser}
        title="Blokir Pengguna Ini?"
        description={`Apakah Anda yakin ingin memblokir ${profile.nama}? Pengguna ini tidak akan dapat melihat postingan, profil, atau mengirim permohonan kepada Anda. Hubungan pertemanan aktif juga akan diputus secara otomatis.`}
        confirmText="Blokir"
        variant="danger"
      />

      <ConfirmDialog
        isOpen={unblockDialogOpen}
        onClose={() => setUnblockDialogOpen(false)}
        onConfirm={handleUnblockUser}
        title={`Buka Blokir ${profile.nama}?`}
        description={`Setelah blokir dibuka, ${profile.nama} akan dapat melihat linimasa karya dan profil publik Anda kembali (kecuali jika pengguna tersebut juga memblokir Anda). Pertemanan tidak dipulihkan secara otomatis (Bukan Teman). Pihak yang bersangkutan tidak akan menerima pemberitahuan bahwa blokir telah dibuka. Anda dapat memblokir kembali akun ini kapan saja jika diperlukan.`}
        confirmText="Buka Blokir"
        variant="primary"
      />

      <ConfirmDialog
        isOpen={unfriendDialogOpen}
        onClose={() => setUnfriendDialogOpen(false)}
        onConfirm={handleUnfriend}
        title="Putus Pertemanan?"
        description={`Apakah Anda yakin ingin memutuskan hubungan pertemanan dengan ${profile.nama}? Anda dapat mengajukan pertemanan kembali sewaktu-waktu.`}
        confirmText="Putus Pertemanan"
        variant="danger"
      />

      {bookmarkModalOpen && (
        <BookmarkNoteModal
          isOpen={true}
          onClose={() => setBookmarkModalOpen(false)}
          targetUserId={profile.user_id}
          targetNama={profile.nama}
          targetJurusan={profile.jurusan}
          initialBookmarked={Boolean(profile.is_bookmarked)}
          initialNote={profile.bookmark_note ?? null}
          onSaved={(status) => {
            setProfile((prev) =>
              prev
                ? {
                    ...prev,
                    is_bookmarked: status.is_bookmarked,
                    bookmark_note: status.catatan ?? null,
                  }
                : prev
            );
          }}
        />
      )}

      {dmModalOpen && (
        <CollaborationDmModal
          isOpen={true}
          onClose={() => setDmModalOpen(false)}
          recipient={{
            userId: profile.user_id,
            nama: profile.nama,
            jurusan: profile.jurusan,
            messageMode: profile.message_mode,
          }}
        />
      )}

      {skpiPreviewModalOpen && (
        <SkpiTranscriptPreviewModal
          isOpen={true}
          onClose={() => setSkpiPreviewModalOpen(false)}
          userId={profile.user_id}
          studentNamaHint={profile.nama}
        />
      )}

      {verifySkpiModalOpen && (
        <VerifySkpiModal
          isOpen={true}
          onClose={() => setVerifySkpiModalOpen(false)}
        />
      )}
    </div>
  );
}
