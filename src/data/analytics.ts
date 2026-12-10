import { API_URL, apiRequest, isSharedBackendConfigured } from '../api/client';
import { getInstallId } from './install';

/**
 * Lightweight product events (which screen was opened, whether sync failed). Never sends health records, step counts, location, invoices,
 * passwords or free text: the server also drops anything outside a short allow-list. Failures are silent and never affect the app.
 */
const sessionId = Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
let queue: { name: string; sessionId: string; props?: Record<string, string | number | boolean> }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  if (!queue.length || !isSharedBackendConfigured()) { queue = []; return; }
  const events = queue.splice(0, 20);
  try { await apiRequest('/v1/events', { method: 'POST', body: JSON.stringify({ installId: await getInstallId(), events }) }); } catch { /* analytics must never disturb the app */ }
}

export function track(name: string, props?: Record<string, string | number | boolean>) {
  if (!API_URL) return;
  queue.push({ name, sessionId, props });
  if (!timer) timer = setTimeout(() => { void flush(); }, 3000);
}
