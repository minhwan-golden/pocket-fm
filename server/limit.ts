import type { NextFunction, Request, Response } from 'express'

export type LimitOptions = {
  windowMs: number
  max: number
  concurrent: number
  globalConcurrent?: number
}

type Bucket = { start: number; count: number; active: number }

export function clientAddress(req: Request): string {
  const raw = req.ip || req.socket.remoteAddress || ''
  const normalized = raw.replace(/^::ffff:/i, '').trim()
  return normalized || 'unknown'
}

export function createIpLimiter(options: LimitOptions) {
  const buckets = new Map<string, Bucket>()
  let globalActive = 0

  function sweep(now: number) {
    if (buckets.size < 2_000) return
    for (const [ip, bucket] of buckets) {
      if (bucket.active === 0 && now - bucket.start > options.windowMs * 2) buckets.delete(ip)
    }
  }

  return {
    acquire(ip: string, now = Date.now()) {
      sweep(now)
      const bucket = buckets.get(ip) ?? { start: now, count: 0, active: 0 }
      if (now - bucket.start >= options.windowMs) {
        bucket.start = now
        bucket.count = 0
      }
      buckets.set(ip, bucket)
      const globalCap = options.globalConcurrent
      if (bucket.active >= options.concurrent || (globalCap !== undefined && globalActive >= globalCap)) {
        return { ok: false as const, retryAfter: 1 }
      }
      if (bucket.count >= options.max) {
        const retryAfter = Math.max(1, Math.ceil((bucket.start + options.windowMs - now) / 1000))
        return { ok: false as const, retryAfter }
      }
      bucket.count += 1
      bucket.active += 1
      globalActive += 1
      let released = false
      return {
        ok: true as const,
        release() {
          if (released) return
          released = true
          bucket.active = Math.max(0, bucket.active - 1)
          globalActive = Math.max(0, globalActive - 1)
        },
      }
    },
  }
}

export function limitRequests(limiter: ReturnType<typeof createIpLimiter>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const decision = limiter.acquire(clientAddress(req))
    if (!decision.ok) {
      res.setHeader('retry-after', String(decision.retryAfter))
      res.status(429).type('text/plain; charset=utf-8').send('요청이 너무 많아요. 잠시 뒤에 다시 시도해 주세요.')
      return
    }
    let released = false
    const release = () => {
      if (released) return
      released = true
      decision.release()
    }
    res.on('finish', release)
    res.on('close', release)
    next()
  }
}
