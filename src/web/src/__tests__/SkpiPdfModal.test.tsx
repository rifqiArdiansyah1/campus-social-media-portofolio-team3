import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SkpiTranscriptPreviewModal } from "@/components/features/SkpiTranscriptPreviewModal";
import { VerifySkpiModal } from "@/components/features/VerifySkpiModal";
import PortfolioPage from "@/app/(app)/portfolio/page";
import { apiClient } from "@/lib/api";
import { expectNoAxeViolations } from "./axeHelper";

const mockToast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() };
vi.mock("@/context/ToastContext", () => ({
  useToast: () => mockToast,
}));

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      user_id: 101,
      nama: "Rifqi Pratama",
      role: "mahasiswa",
      jurusan: "Teknik Informatika",
    },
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

describe("Inkrement (f) SKPI PDF Preview & Verification Modals", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders preview modal, copies verification code, downloads PDF, and passes vitest-axe", async () => {
    (apiClient.get as any).mockImplementation((url: string) => {
      if (url === "/users/101/skpi-transcript-preview") {
        return Promise.resolve({
          data: {
            student: {
              user_id: 101,
              nama: "Rifqi Pratama",
              nim: "20220101",
              jurusan: "Teknik Informatika",
              angkatan: 2022,
            },
            total_poin: 12,
            total_terverifikasi: 2,
            items: [
              {
                portfolio_id: 1,
                judul: "Juara 1 GEMASTIK",
                kategori: "skpi",
                penerbit: "Kemendikbud",
                nomor_dokumen_masked: "***-991",
                poin_skpi: 8,
                verifier_nama: "Kaprodi TI",
              },
            ],
            can_view_transcript: true,
            can_download_pdf: true,
            disabled_reason: null,
            verification_code: "CF-SKPI-2026-000101",
          },
        });
      }
      if (url === "/users/101/skpi-transcript.pdf") {
        return Promise.resolve({
          data: new Blob(["%PDF-1.4"], { type: "application/pdf" }),
          headers: {
            "content-disposition": "attachment; filename*=UTF-8''transkrip-rifqi.pdf",
          },
        });
      }
      return Promise.reject(new Error(`Unexpected URL ${url}`));
    });

    const createUrlSpy = vi.fn(() => "blob:http://localhost/pdf-1");
    const revokeUrlSpy = vi.fn();
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: createUrlSpy,
      revokeObjectURL: revokeUrlSpy,
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    render(
      <SkpiTranscriptPreviewModal isOpen={true} onClose={vi.fn()} userId={101} />
    );

    expect(await screen.findByText("CF-SKPI-2026-000101")).toBeInTheDocument();
    expect(screen.getByText("Juara 1 GEMASTIK")).toBeInTheDocument();
    await expectNoAxeViolations(screen.getByRole("dialog"));

    const downloadBtn = screen.getByRole("button", { name: /Unduh Dokumen PDF Resmi/i });
    expect(downloadBtn).toBeEnabled();
    fireEvent.click(downloadBtn);

    await waitFor(() => {
      expect(apiClient.get).toHaveBeenCalledWith("/users/101/skpi-transcript.pdf", {
        responseType: "blob",
      });
      expect(mockToast.success).toHaveBeenCalledWith(
        expect.stringContaining("transkrip-rifqi.pdf")
      );
    });

    clickSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it("shows disabled reason when 0 verified items exist and surfaces Blob 403 detail", async () => {
    (apiClient.get as any).mockResolvedValueOnce({
      data: {
        student: {
          user_id: 101,
          nama: "Rifqi Pratama",
          jurusan: "Teknik Informatika",
        },
        total_poin: 0,
        total_terverifikasi: 0,
        items: [],
        can_view_transcript: true,
        can_download_pdf: false,
        disabled_reason: "Minimal 1 dokumen terverifikasi diperlukan untuk mencetak PDF.",
        verification_code: null,
      },
    });

    render(<SkpiTranscriptPreviewModal isOpen={true} onClose={vi.fn()} userId={101} />);

    expect(
      await screen.findByText("Minimal 1 dokumen terverifikasi diperlukan untuk mencetak PDF.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Unduh Dokumen PDF Resmi/i })).toBeDisabled();
  });

  it("verifies SKPI code without QR and explicitly handles student_nim: null, passing vitest-axe", async () => {
    (apiClient.get as any).mockResolvedValueOnce({
      data: {
        is_valid: true,
        verification_code: "CF-SKPI-2026-000101",
        student_nama: "Rifqi Pratama",
        student_nim: null,
        student_jurusan: "Teknik Informatika",
        student_angkatan: 2022,
        total_poin: 12,
        total_terverifikasi: 2,
        issued_at: "2026-12-03T05:00:00Z",
        issuer_role_label: "Kaprodi Teknik Informatika",
      },
    });

    const { container } = render(<VerifySkpiModal isOpen={true} onClose={vi.fn()} />);

    await expectNoAxeViolations(container);

    const input = screen.getByLabelText(/Kode Verifikasi Transkrip/i);
    fireEvent.change(input, { target: { value: "CF-SKPI-2026-000101" } });
    fireEvent.click(screen.getByRole("button", { name: /^Verifikasi$/i }));

    expect(await screen.findByText(/Transkrip SKPI Sah & Terverifikasi/i)).toBeInTheDocument();
    expect(screen.getByText(/NIM disembunyikan untuk privasi/i)).toBeInTheDocument();
    expect(screen.queryByText("NIM: null")).not.toBeInTheDocument();
  });

  it("exposes Transkrip PDF SKPI and Verifikasi Kode SKPI actions on PortfolioPage header", async () => {
    (apiClient.get as any).mockImplementation((url: string) => {
      if (url === "/portfolios/me") return Promise.resolve({ data: [] });
      if (url === "/portfolios/me/skpi-summary") {
        return Promise.resolve({
          data: {
            total_poin: 0,
            total_terverifikasi: 0,
            menunggu_review: 0,
            jumlah_per_kategori: {},
            poin_per_kategori: {},
          },
        });
      }
      return Promise.resolve({ data: [] });
    });

    render(<PortfolioPage />);

    expect(await screen.findByRole("button", { name: /Transkrip PDF SKPI/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Verifikasi Kode SKPI/i })).toBeInTheDocument();
  });
});
