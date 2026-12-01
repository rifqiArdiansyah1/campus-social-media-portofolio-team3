import { describe, it, expect } from 'vitest';
import {
  canAccessTargetSkpiTranscript,
  extractFilenameFromContentDisposition,
  formatSkpiCategoryLabel,
  normalizeProdiName,
  sanitizePdfFilename,
} from '../utils/skpiTranscriptHelpers';

describe('skpiTranscriptHelpers', () => {
  it('enforces RBAC on SKPI transcript access including null/empty jurusan variants', () => {
    const studentTi = { user_id: 10, role: 'mahasiswa', jurusan: 'Teknik Informatika' };
    const otherStudentTi = { user_id: 11, role: 'mahasiswa', jurusan: 'Teknik Informatika' };
    const kaprodiTiLower = { user_id: 20, role: 'moderator', jurusan: '  teknik   informatika ' };
    const kaprodiEmpty = { user_id: 21, role: 'moderator', jurusan: '' };
    const kaprodiNull = { user_id: 22, role: 'moderator', jurusan: null };
    const kaprodiSi = { user_id: 23, role: 'moderator', jurusan: 'Sistem Informasi' };
    const admin = { user_id: 30, role: 'admin', jurusan: null };

    expect(canAccessTargetSkpiTranscript(studentTi, studentTi)).toBe(true);
    expect(canAccessTargetSkpiTranscript(otherStudentTi, studentTi)).toBe(false);
    expect(canAccessTargetSkpiTranscript(kaprodiTiLower, studentTi)).toBe(true);
    expect(canAccessTargetSkpiTranscript(kaprodiEmpty, studentTi)).toBe(false);
    expect(canAccessTargetSkpiTranscript(kaprodiNull, studentTi)).toBe(false);
    expect(canAccessTargetSkpiTranscript(kaprodiNull, { user_id: 12, role: 'mahasiswa', jurusan: null })).toBe(false);
    expect(canAccessTargetSkpiTranscript(kaprodiSi, studentTi)).toBe(false);
    expect(canAccessTargetSkpiTranscript(admin, studentTi)).toBe(true);
    expect(canAccessTargetSkpiTranscript(admin, kaprodiTiLower)).toBe(false);
  });

  it('sanitizes Content-Disposition filenames safely and formats SKPI categories', () => {
    expect(normalizeProdiName('  Teknik   INFORMATIKA ')).toBe('teknik informatika');
    expect(
      extractFilenameFromContentDisposition('attachment; filename="Transkrip-SKPI-240601.pdf"')
    ).toBe('Transkrip-SKPI-240601.pdf');
    expect(sanitizePdfFilename('../../evil path/Transkrip.pdf', '12345')).toBe('Transkrip.pdf');
    expect(sanitizePdfFilename(undefined, '240601')).toBe('Transkrip-SKPI-240601.pdf');
    expect(formatSkpiCategoryLabel('artikel_ilmiah')).toBe('Artikel Ilmiah');
  });
});
