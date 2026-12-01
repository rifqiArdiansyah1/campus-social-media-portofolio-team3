export function normalizeProdiName(raw?: string | null): string {
  if (!raw) return '';
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export interface SkpiAccessActor {
  user_id?: number | null;
  role?: string | null;
  jurusan?: string | null;
}

/**
 * Mirrors backend FR-19 SKPI PDF access control:
 * Target must be a student; viewer must be the owner, an admin,
 * or a moderator (Kaprodi) with non-empty matching normalized prodi.
 */
export function canAccessTargetSkpiTranscript(
  viewer: SkpiAccessActor | null | undefined,
  target: SkpiAccessActor | null | undefined
): boolean {
  if (!viewer || !target || !target.user_id) return false;
  if (target.role && target.role !== 'mahasiswa') return false;

  if (viewer.user_id && target.user_id && Number(viewer.user_id) === Number(target.user_id)) {
    return true;
  }

  if (viewer.role === 'admin') {
    return true;
  }

  if (viewer.role === 'moderator') {
    const viewerProdi = normalizeProdiName(viewer.jurusan);
    const targetProdi = normalizeProdiName(target.jurusan);
    return Boolean(viewerProdi && targetProdi && viewerProdi === targetProdi);
  }

  return false;
}

export function extractFilenameFromContentDisposition(
  headerValue?: string | null
): string | null {
  if (!headerValue) return null;
  const match = headerValue.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
  return match?.[1]?.trim() || null;
}

export function sanitizePdfFilename(
  rawName?: string | null,
  fallbackToken?: string | number | null
): string {
  const candidate = (rawName || '').split(/[\\/]/).pop()?.trim() || '';
  const cleaned = candidate.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '');
  const safeBase =
    cleaned && cleaned.replace(/\.pdf$/i, '').length > 0
      ? cleaned.replace(/\.pdf$/i, '')
      : `Transkrip-SKPI-${String(fallbackToken || 'CampusFolio').replace(/[^a-zA-Z0-9_-]/g, '') || 'Dokumen'}`;
  return `${safeBase}.pdf`;
}

export function formatSkpiCategoryLabel(category: string): string {
  switch (category) {
    case 'skpi':
      return 'SKPI';
    case 'sertifikat':
      return 'Sertifikat';
    case 'artikel_ilmiah':
      return 'Artikel Ilmiah';
    case 'proyek':
      return 'Proyek';
    default:
      return category.toUpperCase();
  }
}
