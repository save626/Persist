import { statfsSync } from 'node:fs'
import { dirname } from 'node:path'
import type { ServerConfig } from '../config.js'
import type { PersistDatabase } from '../db/index.js'
import type { FastifyInstance } from 'fastify'

/**
 * GET /api/health —— 部署验收用：返回 200 即代表进程与 Nginx 反代都通了。
 *
 * 2026-12-05 安全审查收敛公开面：只返回前端实际依赖的 `status` 与 `ai` 两个字段。
 * 服务名、服务器时间、库状态明细、磁盘使用率不再对外回显——它们是运行指纹，
 * 对公网访问者没有用途。磁盘水位改为服务端日志告警（`disk_usage_high`），
 * 运维在 journald 里看，语义不变。
 *
 * 前端只读取 `status` 与 `ai` 两个字段（见 `ai-chat-client.ts`）。
 */

export interface StorageStatus {
  /** 与 df 一致的口径：used / (used + avail)，保留一位小数。 */
  usedPercent: number
  status: 'ok' | 'warn'
}

export function assessStorage(
  stats: { blocks: number; bfree: number; bavail: number },
  warnPercent: number,
): StorageStatus {
  const used = stats.blocks - stats.bfree
  const denominator = used + stats.bavail
  const usedPercent = denominator > 0 ? Math.round((used / denominator) * 1_000) / 10 : 0
  return { usedPercent, status: usedPercent >= warnPercent ? 'warn' : 'ok' }
}

/** 读库所在分区；读不到（相对路径还没建、容器里没有 statfs）就返回 null，不影响健康判定。 */
export function readStorage(dbPath: string, warnPercent: number): StorageStatus | null {
  try {
    const stats = statfsSync(dbPath === ':memory:' ? '.' : dirname(dbPath), { bigint: true })
    return assessStorage(
      { blocks: Number(stats.blocks), bfree: Number(stats.bfree), bavail: Number(stats.bavail) },
      warnPercent,
    )
  } catch {
    return null
  }
}

export function registerHealthRoute(
  app: FastifyInstance,
  options: { config: ServerConfig; db: PersistDatabase },
): void {
  app.get('/api/health', async (request) => {
    let dbOk = true
    try {
      options.db.db.prepare('SELECT 1 AS probe').get()
    } catch {
      dbOk = false
    }
    const storage = readStorage(options.config.dbPath, options.config.diskWarnPercent)
    if (storage && storage.status === 'warn') {
      request.log.warn(
        { warning: 'disk_usage_high', usedPercent: storage.usedPercent },
        'persist disk usage above threshold',
      )
    }
    return {
      status: dbOk ? 'ok' : 'degraded',
      ai: options.config.deepseekApiKey ? 'deepseek' : 'disabled',
    }
  })
}
