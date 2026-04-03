/**
 * Frontend logger with ISO timestamps and structured context.
 * Mirrors the backend logger format for consistent log correlation.
 *
 * Usage:
 *   import log from '../utils/logger';
 *   log.info('SOCKET', 'Connected', { socketId: '...' });
 *   log.error('UI', 'Render failed', err);
 *   log.ws('EMIT', 'audio-chunk', { role: 'interviewer', bytes: 1234 });
 */

const ts = () => new Date().toISOString();
const pad = (label) => label.padEnd(10);

const formatMeta = (meta) => {
  if (!meta) return '';
  if (meta instanceof Error) return ` | err=${meta.message}`;
  if (typeof meta === 'object') {
    try {
      const parts = Object.entries(meta).map(
        ([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`
      );
      return ` | ${parts.join(' | ')}`;
    } catch {
      return ` | ${String(meta)}`;
    }
  }
  return ` | ${meta}`;
};

const info = (scope, msg, meta) => {
  console.log(`[${ts()}] [INFO]  [${pad(scope)}] ${msg}${formatMeta(meta)}`);
};

const warn = (scope, msg, meta) => {
  console.warn(`[${ts()}] [WARN]  [${pad(scope)}] ${msg}${formatMeta(meta)}`);
};

const error = (scope, msg, meta) => {
  console.error(`[${ts()}] [ERROR] [${pad(scope)}] ${msg}${formatMeta(meta)}`);
};

const debug = (scope, msg, meta) => {
  if (import.meta.env.DEV || import.meta.env.VITE_DEBUG_LOGS === 'true') {
    console.log(`[${ts()}] [DEBUG] [${pad(scope)}] ${msg}${formatMeta(meta)}`);
  }
};

/**
 * WebSocket-specific logger — logs direction (EMIT / RECV / EVENT) for easy filtering.
 * Example: [2026-04-03T06:30:00.000Z] [WS]    [EMIT      ] audio-chunk | role=interviewer | bytes=4096
 */
const ws = (direction, event, meta) => {
  console.log(`[${ts()}] [WS]    [${pad(direction)}] ${event}${formatMeta(meta)}`);
};

export default { info, warn, error, debug, ws };
