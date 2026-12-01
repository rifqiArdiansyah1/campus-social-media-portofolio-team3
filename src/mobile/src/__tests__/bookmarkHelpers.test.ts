import { describe, it, expect } from 'vitest';
import { MAX_BOOKMARK_NOTE_LENGTH, validateBookmarkNote } from '../utils/bookmarkHelpers';
import { getHasMoreNextPageParam } from '../utils/pagination';

describe('bookmarkHelpers & pagination', () => {
  it('validates optional private bookmark note up to 160 chars', () => {
    expect(validateBookmarkNote('   ')).toEqual({ isValid: true, cleaned: null });
    expect(validateBookmarkNote(' Kandidat UI/UX ')).toEqual({
      isValid: true,
      cleaned: 'Kandidat UI/UX',
    });

    const tooLong = 'x'.repeat(MAX_BOOKMARK_NOTE_LENGTH + 1);
    const invalid = validateBookmarkNote(tooLong);
    expect(invalid.isValid).toBe(false);
    expect(invalid.errorMessage).toMatch(/160/);
  });

  it('paginates BookmarkListResponse accurately using page + has_more', () => {
    expect(getHasMoreNextPageParam({ page: 1, has_more: true })).toBe(2);
    expect(getHasMoreNextPageParam({ page: 2, has_more: false })).toBeUndefined();
  });
});
