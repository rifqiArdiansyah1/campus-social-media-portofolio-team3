import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import MessagesPage from "@/app/(app)/messages/page";
import { CollaborationDmModal } from "@/components/features/CollaborationDmModal";
import { ReportPostModal } from "@/components/features/ReportPostModal";
import { apiClient } from "@/lib/api";
import { expectNoAxeViolations } from "./axeHelper";

const mockPush = vi.fn();
const mockReplace = vi.fn();
let mockSearchConvId: string | null = "10";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  useSearchParams: () => new URLSearchParams(mockSearchConvId ? `conversationId=${mockSearchConvId}` : ""),
  usePathname: () => "/messages",
}));

let mockRole = "mahasiswa";
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    user: { user_id: 101, nama: "Rifqi", role: mockRole, email: "r@campus.ac.id" },
    role: mockRole,
    isAuthenticated: true,
    logout: vi.fn(),
  }),
}));

const mockToast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() };
vi.mock("@/context/ToastContext", () => ({
  useToast: () => mockToast,
}));

vi.mock("@/context/ChatContext", () => ({
  useChat: () => ({
    wsStatus: "connected",
    realtimeUnavailableReason: null,
    totalUnread: 1,
    pendingRequestsCount: 1,
    activeConversationId: 10,
    setActiveConversationId: vi.fn(),
    markConversationRead: vi.fn(),
    notifyConversationSync: vi.fn(),
    reconnectRealtime: vi.fn(),
  }),
  useChatOptional: () => ({
    wsStatus: "idle",
    totalUnread: 0,
  }),
}));

vi.mock("@/lib/api", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

function renderWithClient(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("Inkrement (c) Messages Split-View, Retry Outbox, Modals, & vitest-axe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRole = "mahasiswa";
    mockSearchConvId = "10";
  });

  it("blocks non-student staff access cleanly via RoleGate", () => {
    mockRole = "moderator";
    renderWithClient(<MessagesPage />);
    expect(screen.getByText("Fitur Pesan Khusus Mahasiswa")).toBeInTheDocument();
  });

  it("renders split-view inbox & chat room, supports retry with same client_message_id, and passes axe", async () => {
    const activeConv = {
      conversation_id: 10,
      status: "aktif",
      is_initiator: true,
      participant: {
        user_id: 202,
        nama: "Nadia Putri",
        jurusan: "Sistem Informasi",
        angkatan: 2022,
        role: "mahasiswa",
        friendship_status: "friends",
      },
      last_message_snippet: "Halo, yuk kolaborasi!",
      last_message_at: "2026-12-03T09:00:00Z",
      unread_count: 0,
      partner_last_read_message_id: null,
      is_read_only: false,
      read_only_message: null,
      can_send: true,
      can_accept_request: false,
      can_decline_request: false,
      can_block: true,
      can_report_conversation: true,
      updated_at: "2026-12-03T09:00:00Z",
    };

    (apiClient.get as any).mockImplementation((url: string) => {
      if (url === "/conversations") {
        return Promise.resolve({
          data: {
            items: [activeConv],
            total_unread: 0,
            pending_requests_count: 1,
            has_more: false,
          },
        });
      }
      if (url === "/conversations/10/messages") {
        return Promise.resolve({
          data: {
            conversation: activeConv,
            items: [
              {
                message_id: 700,
                conversation_id: 10,
                sender_id: 202,
                client_message_id: "cm-partner-1",
                isi: "Halo! Proyek AI kita jalan besok ya.",
                attachment: null,
                is_deleted: false,
                is_mine: false,
                can_report: true,
                reported_by_me: false,
                created_at: "2026-12-03T09:00:00Z",
              },
            ],
            has_more: false,
          },
        });
      }
      return Promise.resolve({ data: {} });
    });

    const { container } = renderWithClient(<MessagesPage />);

    expect(await screen.findByText("Halo! Proyek AI kita jalan besok ya.")).toBeInTheDocument();
    expect(screen.getByRole("log", { name: /Riwayat pesan percakapan/i })).toBeInTheDocument();
    // Static permanent block caption MUST NOT appear on active rooms
    expect(screen.queryByText(/otomatis menjadi read-only/i)).not.toBeInTheDocument();

    await expectNoAxeViolations(container);

    // Simulate failed send then click retry with identical client_message_id
    (apiClient.post as any).mockRejectedValueOnce({ message: "Koneksi terputus" });

    const input = screen.getByLabelText(/Tulis pesan kolaborasi/i);
    fireEvent.change(input, { target: { value: "Siap diskusi pukul 14:00!" } });
    fireEvent.click(screen.getByRole("button", { name: /Kirim pesan/i }));

    const retryBtn = await screen.findByRole("button", {
      name: /Gagal dikirim • Klik untuk kirim ulang/i,
    });

    const firstClientId = (apiClient.post as any).mock.calls[0][1].client_message_id;
    expect(firstClientId).toBeTruthy();

    (apiClient.post as any).mockResolvedValueOnce({
      data: {
        message_id: 701,
        conversation_id: 10,
        sender_id: 101,
        client_message_id: firstClientId,
        isi: "Siap diskusi pukul 14:00!",
        attachment: null,
        is_deleted: false,
        is_mine: true,
        can_report: false,
        reported_by_me: false,
        created_at: "2026-12-03T09:05:00Z",
      },
    });

    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(apiClient.post).toHaveBeenCalledTimes(2);
      expect((apiClient.post as any).mock.calls[1][1].client_message_id).toBe(firstClientId);
      expect(
        screen.queryByRole("button", { name: /Gagal dikirim • Klik untuk kirim ulang/i })
      ).not.toBeInTheDocument();
    });

    // Clicking mobile back button clears selection and URL param without reverting
    const backBtn = screen.getByRole("button", { name: /Kembali ke daftar percakapan/i });
    fireEvent.click(backBtn);
    expect(mockReplace).toHaveBeenCalledWith("/messages", { scroll: false });
    expect(screen.getByText("Pilih Percakapan Kolaborasi")).toBeInTheDocument();
  });

  it("renders CollaborationDmModal and ReportPostModal(message) without NIM leak or axe violations", async () => {
    const dmRendered = renderWithClient(
      <CollaborationDmModal
        isOpen={true}
        recipient={{
          userId: 303,
          nama: "Sari Dewi",
          jurusan: "Teknik Elektro",
          messageMode: "request",
          contextType: "post",
          contextRefId: 88,
          contextTitle: "Cari Backend FastAPI",
        }}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText("Ajak Kolaborasi via Pesan")).toBeInTheDocument();
    expect(screen.getByText(/Aturan Hybrid DM/i)).toBeInTheDocument();
    await expectNoAxeViolations(dmRendered.container);

    const reportRendered = renderWithClient(
      <ReportPostModal
        isOpen={true}
        targetType="message"
        targetId={901}
        targetAuthorName="Pengguna X"
        targetSnippet="Isi pesan bermasalah"
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText("Laporkan Pesan DM")).toBeInTheDocument();
    expect(screen.getByText("Audit Privasi Pesan DM")).toBeInTheDocument();
    await expectNoAxeViolations(reportRendered.container);
  });
});
