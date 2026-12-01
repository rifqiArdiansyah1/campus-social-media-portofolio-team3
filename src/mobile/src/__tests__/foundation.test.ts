import { describe, it, expect, vi } from 'vitest';
import { buildWebSocketChatUrl } from '../utils/wsUrl';
import {
  getCursorNextPageParam,
  getHasMoreNextPageParam,
  getOffsetNextPageParam,
  getTotalPagesNextParam,
} from '../utils/pagination';

describe('Shared Mobile Foundation Helpers', () => {
  it('converts HTTPS base URL to WSS /api/v1/ws/chat', () => {
    expect(buildWebSocketChatUrl('https://api.campusfolio.ac.id/api/v1', false)).toBe(
      'wss://api.campusfolio.ac.id/api/v1/ws/chat'
    );
    expect(buildWebSocketChatUrl('https://api.campusfolio.ac.id/', false)).toBe(
      'wss://api.campusfolio.ac.id/api/v1/ws/chat'
    );
  });

  it('rejects cleartext HTTP/WS in release builds and warns in dev mode', () => {
    expect(() => buildWebSocketChatUrl('http://10.0.2.2:8000/api/v1', false)).toThrow(
      /HTTPS\/WSS/i
    );
    expect(() => buildWebSocketChatUrl('ws://localhost:8000/api/v1', false)).toThrow(/HTTPS\/WSS/i);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(buildWebSocketChatUrl('http://10.0.2.2:8000/api/v1', true)).toBe(
      'ws://10.0.2.2:8000/api/v1/ws/chat'
    );
    expect(warnSpy).toHaveBeenCalledTimes(1);
    warnSpy.mockRestore();
  });

  it('computes pagination next params accurately for page, total_pages, cursor, and offset', () => {
    expect(getHasMoreNextPageParam({ page: 1, has_more: true })).toBe(2);
    expect(getHasMoreNextPageParam({ page: 2, has_more: false })).toBeUndefined();

    expect(getTotalPagesNextParam({ page: 1, total_pages: 3 })).toBe(2);
    expect(getTotalPagesNextParam({ page: 3, total_pages: 3 })).toBeUndefined();

    expect(getCursorNextPageParam({ has_more: true, next_cursor: 'cur_abc' })).toBe('cur_abc');
    expect(getCursorNextPageParam({ has_more: true, next_cursor: null })).toBeUndefined();
    expect(getCursorNextPageParam({ has_more: false, next_cursor: 'cur_abc' })).toBeUndefined();

    expect(getOffsetNextPageParam(20, 0, 20)).toBe(20);
    expect(getOffsetNextPageParam(12, 20, 20)).toBeUndefined();
  });
});
