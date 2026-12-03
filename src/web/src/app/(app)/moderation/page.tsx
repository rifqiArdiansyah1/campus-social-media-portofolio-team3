"use client";

import React, { useState, useEffect, useCallback, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { RoleGate } from "@/components/auth/RoleGate";
import {
  Award,
  Flag,
  Loader2,
  MessageSquareText,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { apiClient } from "@/lib/api";
import { getApiErrorMessage } from "@/lib/utils";
import { buildCsvDocument } from "@/lib/csvExport";
import { useToast } from "@/context/ToastContext";
import { TakedownPostModal } from "@/components/features/TakedownPostModal";
import {
  StaffDecisionModal,
  StaffModerationAction,
} from "@/components/features/StaffDecisionModal";
import { SkpiTranscriptPreviewModal } from "@/components/features/SkpiTranscriptPreviewModal";
import {
  ModerationQueueItem,
  PostsModerationTab,
} from "@/components/moderation/PostsModerationTab";
import { CommentsModerationTab } from "@/components/moderation/CommentsModerationTab";
import {
  ReportItem,
  ReportResolutionAction,
  ReportsModerationTab,
} from "@/components/moderation/ReportsModerationTab";
import {
  DuplicateCheckResult,
  PortfolioQueueItem,
  SkpiReviewTab,
} from "@/components/moderation/SkpiReviewTab";
import type { CommentModerationQueueItemResponse } from "@/types/api";

interface SummaryMetrics {
  post_menunggu: number;
  comment_menunggu: number;
  laporan_baru: number;
  portofolio_menunggu: number;
}

type ModerationTab = "queue" | "comments" | "reports" | "portfolio";

function ModerationAuditPageContent() {
  const toast = useToast();
  const router = useRouter();
  const searchParams = useSearchParams();

  const tabParam = searchParams?.get("tab");
  const initialTab: ModerationTab =
    tabParam === "reports"
      ? "reports"
      : tabParam === "comments"
      ? "comments"
      : tabParam === "portfolio" || tabParam === "skpi"
      ? "portfolio"
      : "queue";

  const [activeTab, setActiveTab] = useState<ModerationTab>(initialTab);

  useEffect(() => {
    if (tabParam === "reports" && activeTab !== "reports") {
      setActiveTab("reports");
    } else if (tabParam === "comments" && activeTab !== "comments") {
      setActiveTab("comments");
    } else if ((tabParam === "portfolio" || tabParam === "skpi") && activeTab !== "portfolio") {
      setActiveTab("portfolio");
    } else if ((tabParam === "queue" || tabParam === "posts") && activeTab !== "queue") {
      setActiveTab("queue");
    }
  }, [tabParam, activeTab]);

  const handleTabChange = (newTab: ModerationTab) => {
    setActiveTab(newTab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", newTab);
      router.replace(url.pathname + url.search, { scroll: false });
    }
  };

  const [metrics, setMetrics] = useState<SummaryMetrics>({
    post_menunggu: 0,
    comment_menunggu: 0,
    laporan_baru: 0,
    portofolio_menunggu: 0,
  });

  const [queue, setQueue] = useState<ModerationQueueItem[]>([]);
  const [isLoadingQueue, setIsLoadingQueue] = useState(true);
  const [commentQueue, setCommentQueue] = useState<CommentModerationQueueItemResponse[]>([]);
  const [isLoadingComments, setIsLoadingComments] = useState(false);
  const [decisionTarget, setDecisionTarget] = useState<{
    post: ModerationQueueItem | null;
    comment: CommentModerationQueueItemResponse | null;
    action: StaffModerationAction | null;
  }>({ post: null, comment: null, action: null });
  const [skpiTranscriptTarget, setSkpiTranscriptTarget] = useState<{
    userId: number;
    nama: string;
  } | null>(null);

  const [reports, setReports] = useState<ReportItem[]>([]);
  const [isLoadingReports, setIsLoadingReports] = useState(false);
  const [reportOffset, setReportOffset] = useState<number>(0);
  const [hasMoreReports, setHasMoreReports] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const REPORT_LIMIT = 20;
  const [reportStatusFilter, setReportStatusFilter] = useState<string>("baru");
  const [reportCategoryFilter, setReportCategoryFilter] = useState<string>("all");
  const [takedownModal, setTakedownModal] = useState<{
    isOpen: boolean;
    postId: number | null;
    authorName?: string;
  }>({ isOpen: false, postId: null, authorName: undefined });

  const [portfolioTab, setPortfolioTab] = useState<"antrean" | "riwayat">("antrean");
  const [portfolioList, setPortfolioList] = useState<PortfolioQueueItem[]>([]);
  const [isLoadingPortfolio, setIsLoadingPortfolio] = useState<boolean>(false);
  const [targetJurusan, setTargetJurusan] = useState<string | null>(null);
  const [selectedPortfolio, setSelectedPortfolio] = useState<PortfolioQueueItem | null>(null);
  const [portfolioFileUrl, setPortfolioFileUrl] = useState<string | null>(null);
  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(false);
  const [duplicateCheck, setDuplicateCheck] = useState<DuplicateCheckResult | null>(null);
  const [isLoadingDupCheck, setIsLoadingDupCheck] = useState<boolean>(false);
  const [portfolioActionType, setPortfolioActionType] = useState<
    "terverifikasi" | "ditolak" | "revoke" | null
  >(null);
  const [verificationNote, setVerificationNote] = useState<string>("");
  const [isSubmittingReview, setIsSubmittingReview] = useState<boolean>(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const fetchSummary = useCallback(async () => {
    try {
      const res = await apiClient.get<Partial<SummaryMetrics>>("/moderation/summary");
      setMetrics({
        post_menunggu: res.data?.post_menunggu ?? 0,
        comment_menunggu: res.data?.comment_menunggu ?? 0,
        laporan_baru: res.data?.laporan_baru ?? 0,
        portofolio_menunggu: res.data?.portofolio_menunggu ?? 0,
      });
    } catch {
      // Ignore background summary error
    }
  }, []);

  const fetchQueue = useCallback(async () => {
    try {
      setIsLoadingQueue(true);
      const res = await apiClient.get<ModerationQueueItem[]>("/moderation/queue");
      setQueue(res.data);
    } catch (err: any) {
      toast.error(getApiErrorMessage(err, "Gagal memuat antrean tinjauan."));
    } finally {
      setIsLoadingQueue(false);
    }
  }, [toast]);

  const fetchCommentQueue = useCallback(async () => {
    try {
      setIsLoadingComments(true);
      const res = await apiClient.get<CommentModerationQueueItemResponse[]>(
        "/moderation/comments/queue"
      );
      setCommentQueue(res.data);
    } catch (err: any) {
      toast.error(getApiErrorMessage(err, "Gagal memuat antrean moderasi komentar."));
    } finally {
      setIsLoadingComments(false);
    }
  }, [toast]);

  const fetchReports = useCallback(
    async (offset = 0, isAppend = false) => {
      try {
        if (isAppend) {
          setIsLoadingMore(true);
        } else {
          setIsLoadingReports(true);
        }

        const params: Record<string, any> = {
          limit: REPORT_LIMIT,
          offset,
        };
        if (reportStatusFilter && reportStatusFilter !== "all") {
          params.status = reportStatusFilter;
        }
        if (reportCategoryFilter && reportCategoryFilter !== "all") {
          params.kategori = reportCategoryFilter;
        }

        const res = await apiClient.get<ReportItem[]>("/reports", { params });
        if (isAppend) {
          setReports((prev) => [...prev, ...res.data]);
        } else {
          setReports(res.data);
        }
        setHasMoreReports(res.data.length === REPORT_LIMIT);
        setReportOffset(offset);
      } catch (err: any) {
        toast.error(getApiErrorMessage(err, "Gagal memuat daftar laporan pengguna."));
      } finally {
        setIsLoadingReports(false);
        setIsLoadingMore(false);
      }
    },
    [reportStatusFilter, reportCategoryFilter, toast]
  );

  const fetchPortfolio = useCallback(async () => {
    try {
      setIsLoadingPortfolio(true);
      const statusQuery = portfolioTab === "antrean" ? "menunggu_review" : "terverifikasi";
      const res = await apiClient.get<{
        items: PortfolioQueueItem[];
        total: number;
        jurusan?: string | null;
      }>("/portfolio/reviews", {
        params: { status: statusQuery, limit: 50 },
      });
      setPortfolioList(res.data.items);
      setTargetJurusan(res.data.jurusan || null);
    } catch (err: any) {
      toast.error(getApiErrorMessage(err, "Gagal memuat data tinjauan SKPI."));
    } finally {
      setIsLoadingPortfolio(false);
    }
  }, [portfolioTab, toast]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  useEffect(() => {
    if (activeTab === "queue") {
      fetchQueue();
    } else if (activeTab === "comments") {
      fetchCommentQueue();
    } else if (activeTab === "reports") {
      fetchReports(0, false);
    } else if (activeTab === "portfolio") {
      fetchPortfolio();
    }
  }, [activeTab, fetchQueue, fetchCommentQueue, fetchReports, fetchPortfolio]);

  const handleRefreshCurrentTab = () => {
    fetchSummary();
    if (activeTab === "queue") fetchQueue();
    if (activeTab === "comments") fetchCommentQueue();
    if (activeTab === "reports") fetchReports(0, false);
    if (activeTab === "portfolio") fetchPortfolio();
  };

  const handleSubmitDecision = async (note: string) => {
    const action = decisionTarget.action;
    if (!action) return;

    const actionLabels: Record<StaffModerationAction, string> = {
      setujui: "disetujui tayang",
      tolak: "ditolak",
      minta_revisi: "diminta perbaikan",
      hapus_konten: "di-takedown",
    };

    if (decisionTarget.comment) {
      const commentId = decisionTarget.comment.comment_id;
      await apiClient.post(`/moderation/comments/${commentId}/decision`, {
        keputusan: action,
        catatan: note || undefined,
      });
      toast.success(
        `Komentar #${commentId} berhasil ${actionLabels[action]}.`
      );
      setCommentQueue((prev) => prev.filter((c) => c.comment_id !== commentId));
      fetchSummary();
      return;
    }

    if (!decisionTarget.post) return;

    await apiClient.post(`/moderation/${decisionTarget.post.post_id}/decision`, {
      keputusan: action,
      catatan: note || undefined,
    });

    toast.success(
      `Postingan #${decisionTarget.post.post_id} berhasil ${actionLabels[action]}.`
    );
    setQueue((prev) => prev.filter((p) => p.post_id !== decisionTarget.post?.post_id));
    setReports((prev) => prev.filter((r) => r.post_id !== decisionTarget.post?.post_id));
    fetchSummary();
    if (activeTab === "reports") {
      fetchReports(0, false);
    }
  };

  const handleReportAction = async (
    reportId: number,
    status: "diproses" | "selesai" | "diabaikan",
    tindakan: ReportResolutionAction
  ) => {
    try {
      await apiClient.patch(`/reports/${reportId}`, {
        status,
        tindakan_diambil: tindakan,
      });
      toast.success(`Laporan #${reportId} berhasil diperbarui.`);
      setReports((prev) => prev.filter((r) => r.report_id !== reportId));
      fetchSummary();
    } catch (err: any) {
      toast.error(getApiErrorMessage(err, "Gagal memperbarui status laporan."));
    }
  };

  const handleOpenTakedownForReport = (report: ReportItem) => {
    if (!report.post_id) return;
    setTakedownModal({
      isOpen: true,
      postId: report.post_id,
      authorName: report.post?.author?.nama || "Penulis",
    });
  };

  const handleTakedownSuccess = (takedownPostId: number) => {
    setQueue((prev) => prev.filter((p) => p.post_id !== takedownPostId));
    if (reportStatusFilter === "baru" || reportStatusFilter === "diproses") {
      setReports((prev) => prev.filter((r) => r.post_id !== takedownPostId));
    } else {
      setReports((prev) =>
        prev.map((r) =>
          r.post_id === takedownPostId
            ? {
                ...r,
                status: "selesai",
                tindakan_diambil: "postingan_dihapus",
                post: r.post ? { ...r.post, status: "dihapus", gambar_url: null } : null,
              }
            : r
        )
      );
    }
    fetchSummary();
    fetchReports(0, false);
  };

  const handleSelectPortfolioItem = async (item: PortfolioQueueItem) => {
    setSelectedPortfolio(item);
    setPortfolioActionType(null);
    setVerificationNote("");
    setReviewError(null);
    setPortfolioFileUrl(null);
    setDuplicateCheck(null);

    if (item.has_file) {
      setIsLoadingDoc(true);
      try {
        const fileRes = await apiClient.get<{ signed_url: string }>(
          `/portfolio/${item.portfolio_id}/file`
        );
        setPortfolioFileUrl(fileRes.data.signed_url);
      } catch {
        toast.error("Tidak dapat memuat berkas dokumen bukti.");
      } finally {
        setIsLoadingDoc(false);
      }
    }

    if (item.nomor_dokumen) {
      setIsLoadingDupCheck(true);
      try {
        const dupRes = await apiClient.get<DuplicateCheckResult>(
          `/portfolio/${item.portfolio_id}/duplicate-check`
        );
        setDuplicateCheck(dupRes.data);
      } catch {
        // Silently handle if duplicate check fails
      } finally {
        setIsLoadingDupCheck(false);
      }
    }
  };

  const handleSubmitPortfolioReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPortfolio || !portfolioActionType) return;

    const trimmedNote = verificationNote.trim();
    const isRejectionOrRevoke =
      portfolioActionType === "ditolak" || portfolioActionType === "revoke";

    if (isRejectionOrRevoke && trimmedNote.length < 5) {
      setReviewError("Catatan verifikasi / alasan koreksi wajib diisi minimal 5 karakter.");
      return;
    }

    try {
      setIsSubmittingReview(true);
      setReviewError(null);

      const targetStatus = portfolioActionType === "revoke" ? "ditolak" : portfolioActionType;
      await apiClient.patch(`/portfolio/${selectedPortfolio.portfolio_id}/review`, {
        status_verifikasi: targetStatus,
        catatan_verifikasi: trimmedNote || undefined,
      });

      const labelMsg =
        targetStatus === "terverifikasi"
          ? "berhasil diverifikasi resmi."
          : portfolioActionType === "revoke"
          ? "berhasil dicabut (direvoke) dan dicatat di log audit."
          : "berhasil ditolak dengan catatan evaluasi.";

      toast.success(`Portofolio #${selectedPortfolio.portfolio_id} ${labelMsg}`);
      setSelectedPortfolio(null);
      fetchPortfolio();
      fetchSummary();
    } catch (err: any) {
      setReviewError(err.response?.data?.detail || "Gagal menyimpan hasil verifikasi portofolio.");
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const handleExportCsv = () => {
    if (portfolioList.length === 0) {
      toast.warning("Tidak ada data portofolio untuk diekspor.");
      return;
    }

    const headers = [
      "ID Portofolio",
      "Nama Mahasiswa",
      "NIM",
      "Program Studi",
      "Judul Portofolio",
      "Kategori",
      "No Dokumen",
      "Penerbit",
      "Status Verifikasi",
      "Tanggal Terbit",
      "Tanggal Pengajuan",
    ];

    const rows = portfolioList.map((item) => [
      item.portfolio_id,
      item.author_nama,
      item.author_nim || "-",
      item.author_jurusan || targetJurusan || "-",
      item.judul,
      item.kategori,
      item.nomor_dokumen || "-",
      item.penerbit || "-",
      item.status_verifikasi,
      item.tanggal_terbit || "-",
      item.submitted_at || item.created_at,
    ]);

    const csvContent = buildCsvDocument(headers, rows);
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute(
      "download",
      `SKPI_Staf_Audit_${targetJurusan || "All"}_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast.success("Berkas rekapitulasi CSV berhasil diunduh.");
  };

  return (
    <RoleGate
      allowedRoles={["moderator", "admin"]}
      fallback={
        <div className="max-w-xl mx-auto mt-16 p-8 bg-white rounded-2xl border border-border-subtle shadow-sm text-center">
          <ShieldAlert className="w-12 h-12 text-rose-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold font-heading text-slate-900 mb-2">Akses Dibatasi</h2>
          <p className="text-slate-600 text-sm">
            Halaman moderasi hanya dapat diakses oleh Kaprodi (Moderator) dan Administrator kampus.
          </p>
        </div>
      }
    >
      <div className="space-y-6 pb-16">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-primary/10 text-primary">
                <ShieldAlert className="w-5 h-5" />
              </span>
              <h1 className="text-2xl font-bold font-heading text-slate-900">
                Tata Kelola & Moderasi Konten
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Pusat terpadu verifikasi capaian SKPI, audit konten linimasa, dan penanganan laporan sivitas akademika.
            </p>
          </div>

          <button
            type="button"
            onClick={handleRefreshCurrentTab}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 shadow-xs transition-colors self-start sm:self-auto"
          >
            <RotateCcw className="w-4 h-4 text-slate-500" />
            <span>Perbarui Data</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            aria-label="Ringkasan Antrean AI"
            onClick={() => handleTabChange("queue")}
            className={`p-4 rounded-2xl border text-left transition-all relative overflow-hidden group ${
              activeTab === "queue"
                ? "bg-indigo-50/70 border-primary ring-2 ring-primary/20 shadow-sm"
                : "bg-white border-border-subtle hover:border-primary/40 hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600 group-hover:text-primary transition-colors">
                Antrean AI & Triage
              </span>
              <span className="p-1.5 rounded-lg bg-indigo-100 text-indigo-700">
                <Sparkles className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold font-heading text-slate-900">
                {metrics.post_menunggu}
              </span>
              <span className="text-[11px] font-medium text-slate-500">Postingan Pending</span>
            </div>
          </button>

          <button
            type="button"
            aria-label="Ringkasan Antrean Komentar"
            onClick={() => handleTabChange("comments")}
            className={`p-4 rounded-2xl border text-left transition-all relative overflow-hidden group ${
              activeTab === "comments"
                ? "bg-indigo-50/70 border-primary ring-2 ring-primary/20 shadow-sm"
                : "bg-white border-border-subtle hover:border-primary/40 hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600 group-hover:text-primary transition-colors">
                Antrean Komentar AI
              </span>
              <span className="p-1.5 rounded-lg bg-indigo-100 text-indigo-700">
                <MessageSquareText className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold font-heading text-slate-900">
                {metrics.comment_menunggu}
              </span>
              <span className="text-[11px] font-medium text-slate-500">Komentar Pending</span>
            </div>
          </button>

          <button
            type="button"
            aria-label="Ringkasan Laporan Masuk"
            onClick={() => handleTabChange("reports")}
            className={`p-4 rounded-2xl border text-left transition-all relative overflow-hidden group ${
              activeTab === "reports"
                ? "bg-rose-50/70 border-rose-500 ring-2 ring-rose-500/20 shadow-sm"
                : "bg-white border-border-subtle hover:border-rose-300 hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600 group-hover:text-rose-600 transition-colors">
                Laporan Sivitas
              </span>
              <span className="p-1.5 rounded-lg bg-rose-100 text-rose-700">
                <Flag className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold font-heading text-slate-900">
                {metrics.laporan_baru}
              </span>
              <span className="text-[11px] font-medium text-slate-500">Laporan Baru</span>
            </div>
          </button>

          <button
            type="button"
            aria-label="Ringkasan Capaian SKPI"
            onClick={() => handleTabChange("portfolio")}
            className={`p-4 rounded-2xl border text-left transition-all relative overflow-hidden group ${
              activeTab === "portfolio"
                ? "bg-emerald-50/70 border-emerald-600 ring-2 ring-emerald-600/20 shadow-sm"
                : "bg-white border-border-subtle hover:border-emerald-300 hover:bg-slate-50"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600 group-hover:text-emerald-700 transition-colors">
                Verifikasi SKPI Staf
              </span>
              <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                <Award className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="text-2xl font-extrabold font-heading text-slate-900">
                {metrics.portofolio_menunggu}
              </span>
              <span className="text-[11px] font-medium text-slate-500">Berkas Pending</span>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-2 border-b border-border-subtle pb-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => handleTabChange("queue")}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === "queue"
                ? "bg-primary text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Antrean AI & Triage ({queue.length})</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange("comments")}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === "comments"
                ? "bg-primary text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <MessageSquareText className="w-3.5 h-3.5" />
            <span>
              Antrean Komentar ({activeTab === "comments" ? commentQueue.length : metrics.comment_menunggu})
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange("reports")}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === "reports"
                ? "bg-primary text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Flag className="w-3.5 h-3.5" />
            <span>
              Laporan Sivitas ({activeTab === "reports" ? reports.length : metrics.laporan_baru})
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange("portfolio")}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap flex items-center gap-2 ${
              activeTab === "portfolio"
                ? "bg-primary text-white shadow-xs"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>
              Verifikasi SKPI (
              {activeTab === "portfolio" && portfolioTab === "antrean"
                ? portfolioList.length
                : metrics.portofolio_menunggu}
              )
            </span>
          </button>
        </div>

        {activeTab === "queue" && (
          <PostsModerationTab
            queue={queue}
            isLoading={isLoadingQueue}
            onOpenDecision={(post, action) =>
              setDecisionTarget({ post, comment: null, action })
            }
          />
        )}

        {activeTab === "comments" && (
          <CommentsModerationTab
            comments={commentQueue}
            isLoading={isLoadingComments}
            onOpenDecision={(comment, action) =>
              setDecisionTarget({ post: null, comment, action })
            }
          />
        )}

        {activeTab === "reports" && (
          <ReportsModerationTab
            reports={reports}
            isLoading={isLoadingReports}
            isLoadingMore={isLoadingMore}
            hasMore={hasMoreReports}
            statusFilter={reportStatusFilter}
            categoryFilter={reportCategoryFilter}
            onStatusFilterChange={setReportStatusFilter}
            onCategoryFilterChange={setReportCategoryFilter}
            onOpenTakedown={handleOpenTakedownForReport}
            onReportAction={handleReportAction}
            onLoadMore={() => fetchReports(reportOffset + REPORT_LIMIT, true)}
          />
        )}

        {activeTab === "portfolio" && (
          <SkpiReviewTab
            portfolioTab={portfolioTab}
            onPortfolioTabChange={setPortfolioTab}
            portfolioList={portfolioList}
            isLoading={isLoadingPortfolio}
            targetJurusan={targetJurusan}
            onExportCsv={handleExportCsv}
            onSelectPortfolioItem={handleSelectPortfolioItem}
            onOpenStudentSkpiPdf={(userId, nama) => setSkpiTranscriptTarget({ userId, nama })}
            selectedPortfolio={selectedPortfolio}
            portfolioFileUrl={portfolioFileUrl}
            isLoadingDoc={isLoadingDoc}
            duplicateCheck={duplicateCheck}
            isLoadingDupCheck={isLoadingDupCheck}
            portfolioActionType={portfolioActionType}
            verificationNote={verificationNote}
            isSubmittingReview={isSubmittingReview}
            reviewError={reviewError}
            onCloseSelectedPortfolio={() => setSelectedPortfolio(null)}
            onSetPortfolioActionType={setPortfolioActionType}
            onSetVerificationNote={(val) => {
              setVerificationNote(val);
              setReviewError(null);
            }}
            onSubmitPortfolioReview={handleSubmitPortfolioReview}
          />
        )}

        <StaffDecisionModal
          isOpen={Boolean((decisionTarget.post || decisionTarget.comment) && decisionTarget.action)}
          action={decisionTarget.action}
          targetLabel={
            decisionTarget.comment
              ? `Komentar #${decisionTarget.comment.comment_id} • ${decisionTarget.comment.author_name}`
              : decisionTarget.post
              ? `Post #${decisionTarget.post.post_id} • ${decisionTarget.post.author_name}`
              : undefined
          }
          targetExcerpt={decisionTarget.comment?.isi ?? decisionTarget.post?.isi}
          onClose={() => setDecisionTarget({ post: null, comment: null, action: null })}
          onSubmit={handleSubmitDecision}
        />

        <TakedownPostModal
          isOpen={takedownModal.isOpen}
          postId={takedownModal.postId}
          postAuthorName={takedownModal.authorName}
          onClose={() => setTakedownModal({ isOpen: false, postId: null })}
          onSuccess={handleTakedownSuccess}
        />

        {skpiTranscriptTarget && (
          <SkpiTranscriptPreviewModal
            isOpen={true}
            onClose={() => setSkpiTranscriptTarget(null)}
            userId={skpiTranscriptTarget.userId}
            studentNamaHint={skpiTranscriptTarget.nama}
          />
        )}
      </div>
    </RoleGate>
  );
}

export default function ModerationAuditPage() {
  return (
    <Suspense
      fallback={
        <div className="p-12 text-center">
          <Loader2 className="w-8 h-8 text-primary animate-spin mx-auto mb-3" />
          <p className="text-xs text-slate-500">Memuat modul tata kelola staf...</p>
        </div>
      }
    >
      <ModerationAuditPageContent />
    </Suspense>
  );
}
