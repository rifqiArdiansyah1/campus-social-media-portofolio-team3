export const MAX_BOOKMARK_NOTE_LENGTH = 160;

export function validateBookmarkNote(raw: string): {
  isValid: boolean;
  cleaned: string | null;
  errorMessage?: string;
} {
  const cleaned = raw.trim();
  if (cleaned.length > MAX_BOOKMARK_NOTE_LENGTH) {
    return {
      isValid: false,
      cleaned,
      errorMessage: `Catatan pribadi maksimal ${MAX_BOOKMARK_NOTE_LENGTH} karakter.`,
    };
  }
  return {
    isValid: true,
    cleaned: cleaned.length > 0 ? cleaned : null,
  };
}
