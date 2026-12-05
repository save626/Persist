/**
 * 极简按 IP 滑动窗口限流（真·滑动日志，2026-12-05 安全审查修复）。
 *
 * 此前是固定窗口：窗口边界两侧可以各用满一次额度，短时实际通过量接近配置值的两倍。
 * 现在每个 key 保存窗口内每次放行的时间戳，判余时先剔除滑出窗口的记录——
 * 任意连续 windowMs 内最多放行 max 次，不存在边界突发。
 * 每 key 的时间戳数组长度不超过 max，内存有界。
 *
 * 目的只是防止单个 IP 把 DeepSeek 额度刷爆（公网 IP 直接暴露、没有登录体系），
 * 不做分布式共享：单进程单机，重启即清零，够用且没有额外依赖。
 */

export interface RateLimiterOptions {
  max: number
  windowMs: number
  now?: () => number
  /**
   * 容量硬上限：不同 key 的数量超过它时，拒绝新 key 而不是无限建桶（默认 10 000）。
   * 防止攻击者用大量伪造来源 IP 撑爆内存（2026-11-25 安全审查）。
   */
  maxKeys?: number
  /**
   * 过期桶清理间隔（毫秒，默认 60 000）。0 表示不自动清理。
   * 清理由 take() 触发，不额外起定时器——保持单进程、无后台句柄。
   */
  sweepIntervalMs?: number
}

export interface RateLimitDecision {
  allowed: boolean
  /** 窗口内剩余次数（拒绝时为 0） */
  remaining: number
  /** 建议的 Retry-After，毫秒 */
  retryAfterMs: number
}

export interface RateLimiter {
  take(key: string): RateLimitDecision
  /** 仅测试用：清空全部计数 */
  reset(): void
}

export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  const max = Math.max(1, Math.floor(options.max))
  const windowMs = Math.max(1, Math.floor(options.windowMs))
  const now = options.now ?? (() => Date.now())
  const maxKeys = Math.max(1, Math.floor(options.maxKeys ?? 10_000))
  const sweepIntervalMs = Math.max(0, Math.floor(options.sweepIntervalMs ?? 60_000))
  const buckets = new Map<string, number[]>()
  let lastSweep = now()

  /** 惰性清理空桶：只在间隔到达时扫描一次，不引入 setInterval 句柄。 */
  function sweep(current: number): void {
    if (sweepIntervalMs === 0 || current - lastSweep < sweepIntervalMs) return
    lastSweep = current
    for (const [key, hits] of buckets) {
      const newest = hits[hits.length - 1]
      if (hits.length === 0 || (newest !== undefined && current - newest >= windowMs)) {
        buckets.delete(key)
      }
    }
  }

  function take(key: string): RateLimitDecision {
    const current = now()
    sweep(current)
    let hits = buckets.get(key)
    if (!hits) {
      // 容量硬上限：新 key 超限时按「拒绝」处理， retryAfterMs 给一个窗口值让客户端退避。
      if (buckets.size >= maxKeys) {
        return { allowed: false, remaining: 0, retryAfterMs: windowMs }
      }
      hits = []
      buckets.set(key, hits)
    }
    // 剔除滑出窗口的记录：任意连续 windowMs 内最多 max 次。
    const cutoff = current - windowMs
    while (hits.length > 0 && (hits[0] as number) <= cutoff) hits.shift()
    if (hits.length < max) {
      hits.push(current)
      return { allowed: true, remaining: max - hits.length, retryAfterMs: 0 }
    }
    const oldest = hits[0] as number
    return {
      allowed: false,
      remaining: 0,
      retryAfterMs: Math.max(0, oldest + windowMs - current),
    }
  }

  return {
    take,
    reset() {
      buckets.clear()
    },
  }
}
