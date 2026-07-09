import { Request, Response, NextFunction } from 'express';
import { createHash, timingSafeEqual } from 'crypto';

/**
 * Optional bearer-token auth. Backward compatible: if FINDARWIN_TOKEN is unset,
 * this is a no-op (existing LAN/web usage unaffected). When set, every request
 * except /health and CORS preflight must carry `Authorization: Bearer <token>`.
 * The token is read per-request so it can be toggled without a restart (and to
 * keep tests simple).
 */
export function optionalBearerAuth(req: Request, res: Response, next: NextFunction): void {
  const expected = process.env.FINDARWIN_TOKEN;
  if (!expected) return next();
  if (req.method === 'OPTIONS' || req.path === '/health') return next();

  const header = req.headers.authorization ?? '';
  // Case-insensitive scheme per RFC 7235.
  const provided = /^bearer /i.test(header) ? header.slice(header.indexOf(' ') + 1) : '';
  if (provided && safeEqual(provided, expected)) return next();

  res.status(401).json({ error: 'Unauthorized' });
}

/**
 * Constant-time compare that doesn't leak length: hash both sides to a fixed
 * width first, then timingSafeEqual over equal-length buffers.
 */
function safeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}
