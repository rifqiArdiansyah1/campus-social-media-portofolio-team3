/**
 * Escapes CSV cell values to prevent spreadsheet formula injection (=, +, -, @, \t, \r).
 */
export function sanitizeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '""';
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `"'${str.replace(/"/g, '""')}"`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildCsvDocument(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>
): string {
  const headerLine = headers.map(sanitizeCsvCell).join(";");
  const rowLines = rows.map((row) => row.map(sanitizeCsvCell).join(";"));
  return `\uFEFF${headerLine}\n${rowLines.join("\n")}`;
}
