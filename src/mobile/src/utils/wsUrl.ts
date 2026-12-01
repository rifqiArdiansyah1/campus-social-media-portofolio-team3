/**
 * Builds WebSocket endpoint URL for DM chat from API base URL.
 * Production builds enforce encrypted wss:// and reject cleartext ws:// / http://.
 */
export function buildWebSocketChatUrl(baseUrl: string, isDev: boolean): string {
  const trimmed = (baseUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('URL dasar API tidak tersedia untuk koneksi WebSocket.');
  }

  let wsBase: string;
  if (trimmed.startsWith('https://')) {
    wsBase = `wss://${trimmed.slice('https://'.length)}`;
  } else if (trimmed.startsWith('wss://')) {
    wsBase = trimmed;
  } else if (trimmed.startsWith('http://') || trimmed.startsWith('ws://')) {
    if (!isDev) {
      throw new Error('Koneksi WebSocket produksi wajib menggunakan HTTPS/WSS terenkripsi.');
    }
    console.warn('[ChatSocket] Menggunakan WebSocket cleartext (ws://) pada mode pengembangan:', trimmed);
    wsBase = trimmed.startsWith('http://') ? `ws://${trimmed.slice('http://'.length)}` : trimmed;
  } else {
    throw new Error(`Protokol URL backend tidak valid untuk WebSocket: ${trimmed}`);
  }

  return wsBase.endsWith('/api/v1') ? `${wsBase}/ws/chat` : `${wsBase}/api/v1/ws/chat`;
}
