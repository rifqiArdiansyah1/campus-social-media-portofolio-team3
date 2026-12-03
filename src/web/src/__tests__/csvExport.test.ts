import { describe, it, expect } from "vitest";
import { buildCsvDocument, sanitizeCsvCell } from "@/lib/csvExport";

describe("csvExport formula-injection protection", () => {
  it("neutralizes cells starting with =, +, -, @, tab, or CR", () => {
    expect(sanitizeCsvCell("=CMD|'/C calc'!A0")).toBe(`"'=CMD|'/C calc'!A0"`);
    expect(sanitizeCsvCell("+SUM(A1:A2)")).toBe(`"'+SUM(A1:A2)"`);
    expect(sanitizeCsvCell("-100+20")).toBe(`"'-100+20"`);
    expect(sanitizeCsvCell("@hacker")).toBe(`"'@hacker"`);
    expect(sanitizeCsvCell("\tevil")).toBe(`"'\tevil"`);
    expect(sanitizeCsvCell("\revil")).toBe(`"'\revil"`);
  });

  it("escapes double quotes and builds UTF-8 BOM semicolon CSV", () => {
    const csv = buildCsvDocument(["Nama", "Catatan"], [['Budi "A"', "=1+1"]]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(`"Budi ""A""";"'=1+1"`);
  });
});
