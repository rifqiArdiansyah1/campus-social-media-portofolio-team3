import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { StaffDecisionModal } from "@/components/features/StaffDecisionModal";
import { expectNoAxeViolations } from "./axeHelper";

describe("StaffDecisionModal", () => {
  it("enforces min 5 characters for non-approve actions and passes axe accessibility", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();

    const { container } = render(
      <StaffDecisionModal
        isOpen={true}
        action="tolak"
        targetLabel="Komentar #12 • Budi"
        targetExcerpt="Isi komentar uji"
        onClose={onClose}
        onSubmit={onSubmit}
      />
    );

    expect(screen.getByText("Konfirmasi Keputusan: tolak")).toBeInTheDocument();
    await expectNoAxeViolations(container);

    const textarea = screen.getByLabelText(/Catatan Pertimbangan/i);
    fireEvent.change(textarea, { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: /Simpan Keputusan/i }));

    expect(await screen.findByText(/minimal 5 karakter/i)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(textarea, { target: { value: "Bahasa kasar melanggar pedoman." } });
    fireEvent.click(screen.getByRole("button", { name: /Simpan Keputusan/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith("Bahasa kasar melanggar pedoman.");
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("pre-fills default approval note when action is setujui", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <StaffDecisionModal
        isOpen={true}
        action="setujui"
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Simpan Keputusan/i }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        "Konten telah ditinjau dan dinyatakan memenuhi pedoman komunitas kampus."
      );
    });
  });
});
