import type { NextFunction, Request, Response } from 'express'

/**
 * script-src stays same-origin. hls.js plays through a blob: MediaSource and can
 * start a blob: worker, so media-src and worker-src allow blob:. hls.js also
 * attaches an empty WebVTT cue via a data: URL, so media-src allows data:.
 * Streams are fetched directly from station CDNs (and, on an http page,
 * sometimes over http), so connect-src and media-src allow those schemes
 * instead of a host list.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "frame-src 'none'",
  "form-action 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: https:",
  "font-src 'self'",
  "connect-src 'self' https: http: blob:",
  "media-src 'self' blob: data: https: http:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join('; ')

/** Applied to proxied bytes so a mislabeled body cannot run as a document. */
export const PROXY_CONTENT_SECURITY_POLICY = "default-src 'none'; sandbox"

export function securityHeaders(req: Request, res: Response, next: NextFunction) {
  res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains')
  next()
}
