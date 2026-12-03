import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  extractBlobApiErrorMessage,
  parseContentDispositionFilename,
  sanitizeDownloadFilename,
  triggerSafeBlobDownload,
} from "@/lib/skpiTranscriptHelpers";

describe("Inkrement (f) SKPI Transcript Helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("parses Content-Disposition with RFC 5987 filename* priority and path traversal sanitization", () => {
    expect(
      parseContentDispositionFilename(
        "attachment; filename=\"fallback.pdf\"; filename*=UTF-8''Transkrip%20SKPI%20Rifqi.pdf"
      )
    ).toBe("Transkrip SKPI Rifqi.pdf");

    expect(
      parseContentDispositionFilename('attachment; filename="../../etc/skpi_101.pdf"')
    ).toBe("skpi_101.pdf");

    expect(sanitizeDownloadFilename("..\\..\\secret-doc", "default.pdf")).toBe("secret-doc.pdf");
    expect(parseContentDispositionFilename(undefined)).toBe("transkrip-skpi.pdf");
  });

  it("extracts JSON detail message from Blob API error responses", async () => {
    const errorBlob = new Blob(
      [JSON.stringify({ detail: "Belum ada item SKPI terverifikasi untuk dicetak." })],
      { type: "application/json" }
    );

    const msg = await extractBlobApiErrorMessage({
      response: { status: 403, data: errorBlob },
    });

    expect(msg).toBe("Belum ada item SKPI terverifikasi untuk dicetak.");
  });

  it("delays URL.revokeObjectURL for 10,000 ms after triggering download", () => {
    vi.useFakeTimers();

    const createObjectURLMock = vi.fn(() => "blob:http://localhost/mock-pdf");
    const revokeObjectURLMock = vi.fn();
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: createObjectURLMock,
      revokeObjectURL: revokeObjectURLMock,
    });

    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    const blob = new Blob(["%PDF-1.4"], { type: "application/pdf" });
    triggerSafeBlobDownload(blob, "transkrip-skpi.pdf");

    expect(createObjectURLMock).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURLMock).not.toHaveBeenCalled();

    vi.advanceTimersByTime(9999);
    expect(revokeObjectURLMock).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(revokeObjectURLMock).toHaveBeenCalledWith("blob:http://localhost/mock-pdf");

    clickSpy.mockRestore();
    vi.unstubAllGlobals();
  });
});
