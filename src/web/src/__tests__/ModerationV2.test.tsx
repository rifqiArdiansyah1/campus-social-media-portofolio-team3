import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import ModerationAuditPage from "@/app/(app)/moderation/page";
import { ReportsModerationTab } from "@/components/moderation/ReportsModerationTab";
import { SkpiReviewTab } from "@/components/moderation/SkpiReviewTab";
import { DashboardReviewAlert } from "@/components/dashboard/DashboardReviewAlert";
import { apiClient } from "@/lib/api";
import { expectNoAxeViolations } from "./axeHelper";

const mockReplace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("tab=comments"),
}));

const mockToast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() };
vi.mock("@/context/ToastContext", () => ({
  useToast: () => mockToast,
}));

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    role: "moderator",
    user: {
      user_id: 2,
      nama: "Dr. Budi Kaprodi",
      role: "moderator",
      jurusan: "Teknik Informatika",
    },
    isLoading: false,
    isAuthenticated: true,
  }),
}));

vi.mock("@/lib/api", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("Inkrement (g) Staff Governance v2", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders 4 KPI cards, AI-2 comment queue, cross-prodi read-only badge, and submits comment decision", async () => {
    (apiClient.get as any).mockImplementation((url: string) => {
      if (url === "/moderation/summary") {
        return Promise.resolve({
          data: {
            post_menunggu: 2,
            comment_menunggu: 3,
            laporan_baru: 1,
            portofolio_menunggu: 4,
          },
        });
      }
      if (url === "/moderation/comments/queue") {
        return Promise.resolve({
          data: [
            {
              comment_id: 401,
              post_id: 88,
              parent_comment_id: null,
              user_id: 501,
              author_name: "Mahasiswa TI",
              author_jurusan: "Teknik Informatika",
              post_excerpt: "Cari anggota tim GEMASTIK.",
              parent_comment_excerpt: null,
              isi: "Komentar perlu ditinjau AI-2.",
              status: "menunggu_review",
              created_at: "2026-12-03T04:00:00Z",
              label_ai: "Toxic/Spam",
              kategori_ai: "spam",
              confidence: 0.87,
              penjelasan_ai: "Terindikasi tautan promosi tidak relevan.",
              jumlah_laporan_aktif: 2,
              kategori_laporan: ["spam"],
              can_decide: true,
              forwarded_to_department: null,
            },
            {
              comment_id: 402,
              post_id: 88,
              parent_comment_id: 401,
              user_id: 502,
              author_name: "Mahasiswa SI",
              author_jurusan: "Sistem Informasi",
              post_excerpt: "Cari anggota tim GEMASTIK.",
              parent_comment_excerpt: "Komentar perlu ditinjau AI-2.",
              isi: "Balasan lintas program studi.",
              status: "menunggu_review",
              created_at: "2026-12-03T04:05:00Z",
              label_ai: "Kasar",
              kategori_ai: "pelecehan",
              confidence: 0.91,
              penjelasan_ai: "Nada agresif.",
              jumlah_laporan_aktif: 0,
              kategori_laporan: [],
              can_decide: false,
              forwarded_to_department: "Sistem Informasi",
            },
          ],
        });
      }
      return Promise.resolve({ data: [] });
    });

    (apiClient.post as any).mockResolvedValueOnce({
      data: { message: "OK", comment_id: 401, post_id: 88, status: "tayang" },
    });

    const { container } = render(<ModerationAuditPage />);

    expect(await screen.findByLabelText("Ringkasan Antrean Komentar")).toBeInTheDocument();
    const commentMatches = await screen.findAllByText("Komentar perlu ditinjau AI-2.");
    expect(commentMatches.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Read-Only Lintas Prodi")).toBeInTheDocument();
    expect(screen.getByText(/Kaprodi Sistem Informasi/i)).toBeInTheDocument();
    expect(screen.getByText(/Toxic\/Spam \(87%\)/i)).toBeInTheDocument();

    // Only 1 comment has can_decide: true -> only 1 "Setujui Komentar" button rendered
    const approveBtns = screen.getAllByRole("button", { name: /Setujui Komentar/i });
    expect(approveBtns).toHaveLength(1);

    await expectNoAxeViolations(container);

    fireEvent.click(approveBtns[0]);
    const confirmBtn = await screen.findByRole("button", { name: /Simpan Keputusan/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledWith(
        "/moderation/comments/401/decision",
        expect.objectContaining({ keputusan: "setujui" })
      );
    });
  });

  it("renders polymorphic comment and DM audit context reports and passes vitest-axe", async () => {
    const onReportAction = vi.fn();
    const reports = [
      {
        report_id: 701,
        target_type: "comment" as const,
        post_id: 55,
        comment_id: 301,
        pelapor_id: 10,
        pelapor_nama: "Rina",
        alasan: "Bahasa kasar",
        kategori_laporan: "pelecehan",
        status: "baru",
        created_at: "2026-12-03T05:00:00Z",
        reported_comment: {
          comment_id: 301,
          post_id: 55,
          isi: "Komentar yang dilaporkan.",
          status: "tayang",
          author: { user_id: 22, nama: "Pelaku Komentar", jurusan: "TI", role: "mahasiswa" },
        },
      },
      {
        report_id: 702,
        target_type: "message" as const,
        message_id: 901,
        pelapor_id: 11,
        pelapor_nama: "Sari",
        alasan: "Ancaman lewat DM",
        kategori_laporan: "pelecehan",
        status: "baru",
        forwarded_to_department: "Teknik Elektro",
        created_at: "2026-12-03T05:10:00Z",
        reported_message: {
          message_id: 901,
          conversation_id: 44,
          isi: "Pesan bermasalah",
          privacy_notice:
            "Saat melapor pesan DM, hingga 2 pesan di sekitarnya ikut dilampirkan ke staf kampus sebagai bukti audit.",
          context_messages: [
            {
              message_id: 900,
              sender_id: 11,
              sender_nama: "Sari",
              isi: "Halo?",
              created_at: "2026-12-03T05:09:00Z",
              is_reported_target: false,
            },
            {
              message_id: 901,
              sender_id: 33,
              sender_nama: "Terlapor DM",
              isi: "Pesan bermasalah",
              created_at: "2026-12-03T05:10:00Z",
              is_reported_target: true,
            },
          ],
        },
      },
    ];

    const { container } = render(
      <ReportsModerationTab
        reports={reports}
        isLoading={false}
        isLoadingMore={false}
        hasMore={false}
        statusFilter="baru"
        categoryFilter="all"
        onStatusFilterChange={vi.fn()}
        onCategoryFilterChange={vi.fn()}
        onOpenTakedown={vi.fn()}
        onReportAction={onReportAction}
        onLoadMore={vi.fn()}
      />
    );

    expect(screen.getByText(/Privasi Audit DM/i)).toBeInTheDocument();
    expect(screen.getByText("Pesan Dilaporkan")).toBeInTheDocument();
    expect(screen.getByText(/Diteruskan ke Teknik Elektro/i)).toBeInTheDocument();

    await expectNoAxeViolations(container);

    fireEvent.click(screen.getByRole("button", { name: /Hapus Komentar Dilaporkan/i }));
    expect(onReportAction).toHaveBeenCalledWith(701, "selesai", "komentar_dihapus");

    fireEvent.click(screen.getByRole("button", { name: /Hapus Pesan DM/i }));
    expect(onReportAction).toHaveBeenCalledWith(702, "selesai", "pesan_dihapus");
  });

  it("includes pending_comments safely in DashboardReviewAlert", () => {
    render(
      <DashboardReviewAlert
        summary={{
          role: "moderator",
          jurusan: "Teknik Informatika",
          is_jurusan_configured: true,
          pending_posts: 1,
          pending_comments: 4,
          pending_reports: 2,
          pending_portfolio_reviews: 3,
        }}
      />
    );

    expect(screen.getByTestId("badge-pending-comments")).toHaveTextContent("4");
    expect(screen.getByText("10 Perlu Tindakan")).toBeInTheDocument();
  });

  it("renders Unduh PDF SKPI shortcut inside SkpiReviewTab student review modal", () => {
    const onOpenStudentSkpiPdf = vi.fn();
    render(
      <SkpiReviewTab
        portfolioTab="antrean"
        onPortfolioTabChange={vi.fn()}
        portfolioList={[]}
        isLoading={false}
        targetJurusan="Teknik Informatika"
        onExportCsv={vi.fn()}
        onSelectPortfolioItem={vi.fn()}
        onOpenStudentSkpiPdf={onOpenStudentSkpiPdf}
        selectedPortfolio={{
          portfolio_id: 90,
          user_id: 101,
          judul: "Sertifikat Cloud",
          kategori: "sertifikat",
          has_file: false,
          status_verifikasi: "menunggu_review",
          created_at: "2026-12-03T05:00:00Z",
          author_nama: "Rifqi",
          author_nim: "20220101",
          author_jurusan: "Teknik Informatika",
          is_duplicate_dokumen: false,
          skills: [],
        }}
        portfolioFileUrl={null}
        isLoadingDoc={false}
        duplicateCheck={null}
        isLoadingDupCheck={false}
        portfolioActionType={null}
        verificationNote=""
        isSubmittingReview={false}
        reviewError={null}
        onCloseSelectedPortfolio={vi.fn()}
        onSetPortfolioActionType={vi.fn()}
        onSetVerificationNote={vi.fn()}
        onSubmitPortfolioReview={vi.fn()}
      />
    );

    const pdfBtn = screen.getByRole("button", { name: /Unduh PDF SKPI/i });
    fireEvent.click(pdfBtn);
    expect(onOpenStudentSkpiPdf).toHaveBeenCalledWith(101, "Rifqi");
  });
});
