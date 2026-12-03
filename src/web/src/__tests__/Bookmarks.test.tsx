import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { BookmarkNoteModal } from "@/components/features/BookmarkNoteModal";
import { SavedBookmarksTab } from "@/components/explore/SavedBookmarksTab";
import ExplorePage from "@/app/(app)/explore/page";
import ProfileDetailPage from "@/app/(app)/profile/[id]/page";
import { normalizeBookmarkNote, validateBookmarkNote } from "@/lib/bookmarkHelpers";
import { apiClient } from "@/lib/api";
import { expectNoAxeViolations } from "./axeHelper";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  useParams: () => ({ id: "202" }),
}));

const mockToast = { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() };
vi.mock("@/context/ToastContext", () => ({
  useToast: () => mockToast,
}));

vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    user: {
      user_id: 101,
      nama: "Rifqi Mahasiswa",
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

describe("Inkrement (e) Private Candidate Bookmarks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("validates and normalizes private notes up to 160 chars", () => {
    expect(normalizeBookmarkNote("   ")).toBeNull();
    expect(normalizeBookmarkNote("  Backend FastAPI  ")).toBe("Backend FastAPI");
    expect(validateBookmarkNote("a".repeat(161))).toBeTruthy();
    expect(validateBookmarkNote("a".repeat(160))).toBeNull();
  });

  it("saves and removes bookmark with privacy reassurance and passes vitest-axe", async () => {
    (apiClient.put as any).mockResolvedValueOnce({
      data: {
        target_user_id: 205,
        is_bookmarked: true,
        catatan: "Cocok untuk tim backend",
        updated_at: "2026-12-03T06:00:00Z",
      },
    });
    const onSaved = vi.fn();
    const onClose = vi.fn();

    const { container } = render(
      <BookmarkNoteModal
        isOpen={true}
        onClose={onClose}
        targetUserId={205}
        targetNama="Nadia Putri"
        targetJurusan="Sistem Informasi"
        initialBookmarked={false}
        initialNote=""
        onSaved={onSaved}
      />
    );

    expect(screen.getByText(/100% privat/i)).toBeInTheDocument();
    expect(screen.getByText(/tidak menerima notifikasi/i)).toBeInTheDocument();
    await expectNoAxeViolations(container);

    const textarea = screen.getByLabelText(/Catatan Pribadi/i);
    fireEvent.change(textarea, { target: { value: "Cocok untuk tim backend" } });
    fireEvent.click(screen.getByRole("button", { name: /Simpan Profil/i }));

    await waitFor(() => {
      expect(apiClient.put).toHaveBeenCalledWith("/bookmarks/205", {
        catatan: "Cocok untuk tim backend",
      });
      expect(onSaved).toHaveBeenCalledWith(
        expect.objectContaining({ is_bookmarked: true, catatan: "Cocok untuk tim backend" })
      );
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("renders SavedBookmarksTab without NIM chips and passes vitest-axe", async () => {
    (apiClient.get as any).mockResolvedValue({
      data: {
        items: [
          {
            target_user_id: 305,
            nama: "Siti Aminah",
            jurusan: "Teknik Informatika",
            angkatan: 2023,
            bio: "Fokus ML dan computer vision",
            skills: [{ skill_id: 1, nama: "PyTorch", tipe: "skill" }],
            friendship_status: "none",
            catatan: "Kandidat kuat untuk GEMASTIK AI",
            can_message: true,
            message_mode: "request",
            created_at: "2026-12-03T05:00:00Z",
          },
        ],
        total: 1,
        page: 1,
        limit: 12,
        has_more: false,
      },
    });

    const { container } = render(<SavedBookmarksTab />);

    expect(await screen.findByText("Siti Aminah")).toBeInTheDocument();
    expect(screen.getByText("Kandidat kuat untuk GEMASTIK AI")).toBeInTheDocument();
    expect(screen.getByText("PyTorch")).toBeInTheDocument();
    expect(screen.queryByText(/NIM:/i)).not.toBeInTheDocument();

    await expectNoAxeViolations(container);
  });

  it("reaches Profil Tersimpan tab directly in ExplorePage even without search keyword", async () => {
    (apiClient.post as any).mockResolvedValue({
      data: { query_user_id: "101", fallback: false, recommendations: [] },
    });
    (apiClient.get as any).mockImplementation((url: string) => {
      if (url === "/bookmarks") {
        return Promise.resolve({
          data: { items: [], total: 0, page: 1, limit: 12, has_more: false },
        });
      }
      return Promise.reject(new Error(`Unexpected URL ${url}`));
    });

    render(<ExplorePage />);

    const savedTabBtn = await screen.findByRole("button", { name: /Profil Tersimpan/i });
    fireEvent.click(savedTabBtn);

    expect(await screen.findByText("Belum Ada Profil Tersimpan")).toBeInTheDocument();
    expect(apiClient.get).toHaveBeenCalledWith(
      "/bookmarks",
      expect.objectContaining({ params: expect.objectContaining({ page: 1, limit: 12 }) })
    );
  });

  it("renders Bookmark and Send Message buttons inside ProfileActionBar on ProfileDetailPage", async () => {
    (apiClient.get as any).mockImplementation((url: string) => {
      if (url === "/users/202") {
        return Promise.resolve({
          data: {
            user_id: 202,
            nama: "Andi Pratama",
            jurusan: "Teknik Informatika",
            angkatan: 2022,
            bio: "Backend engineer",
            kontak_url: null,
            role: "mahasiswa",
            created_at: "2026-12-01T00:00:00Z",
            skills: [],
            friendship_status: "none",
            friendship_id: null,
            blocked_by_me: false,
            can_friend: true,
            can_block: true,
            can_unblock: false,
            can_bookmark: true,
            is_bookmarked: true,
            bookmark_note: "Rekan backend",
            can_message: true,
            message_mode: "request",
            nim: null,
            email: null,
            is_visible: true,
          },
        });
      }
      if (url.includes("/portfolio")) {
        return Promise.resolve({ data: [] });
      }
      return Promise.resolve({ data: null });
    });

    render(<ProfileDetailPage />);

    expect(await screen.findByText("Andi Pratama")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Tersimpan/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Kirim Pesan/i })).toBeInTheDocument();
  });
});
