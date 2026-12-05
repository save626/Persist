import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.js'
import { loadConfig } from '../src/config.js'
import { assessStorage, readStorage } from '../src/routes/health.js'

describe('健康检查的磁盘水位：', () => {
  it('按 df 口径算使用率，到阈值报 warn：', () => {
    // used = blocks - bfree = 80，分母 = used + avail = 90 → 88.9% ≥ 85 → warn
    expect(assessStorage({ blocks: 100, bfree: 20, bavail: 10 }, 85)).toEqual({
      usedPercent: 88.9,
      status: 'warn',
    })
    // used = 60，分母 = 70 → 85.7% ≥ 85 → warn（阈值是「大于等于」）
    expect(assessStorage({ blocks: 100, bfree: 40, bavail: 10 }, 85).status).toBe('warn')
    // used = 60，分母 = 90 → 66.7% < 85 → ok
    expect(assessStorage({ blocks: 100, bfree: 40, bavail: 30 }, 85)).toEqual({
      usedPercent: 66.7,
      status: 'ok',
    })
    // 极端值不产生 NaN
    expect(assessStorage({ blocks: 0, bfree: 0, bavail: 0 }, 85)).toEqual({
      usedPercent: 0,
      status: 'ok',
    })
  })

  it('读不到分区时返回 null，不抛错：', () => {
    expect(
      readStorage(join(tmpdir(), 'persist-health-missing-dir', 'persist.sqlite'), 85),
    ).toBeNull()
    const current = readStorage(':memory:', 85)
    expect(current).not.toBeNull()
    expect(typeof current?.usedPercent).toBe('number')
  })
})

describe('GET /api/health：', () => {
  it('返回 200，公开面只有 status 与 ai（2026-12-05 收敛运行指纹）：', async () => {
    const config = loadConfig({ DB_PATH: ':memory:' } as unknown as NodeJS.ProcessEnv)
    const app = buildApp({ config })
    try {
      const response = await app.inject({ method: 'GET', url: '/api/health' })
      expect(response.statusCode).toBe(200)
      const body = response.json() as Record<string, unknown>
      expect(body.status).toBe('ok')
      expect(body.ai).toBe('disabled')
      // 服务名、服务器时间、库明细、磁盘水位不再对外回显（磁盘告警走服务端日志）。
      expect(body.service).toBeUndefined()
      expect(body.time).toBeUndefined()
      expect(body.db).toBeUndefined()
      expect(body.storage).toBeUndefined()
      expect(body.warnings).toBeUndefined()
    } finally {
      await app.close()
    }
  })

  it('不暴露 schema 版本与模型名（公网可达，属于服务端指纹）', async () => {
    const config = loadConfig({ DB_PATH: ':memory:' } as unknown as NodeJS.ProcessEnv)
    const app = buildApp({ config })
    try {
      const response = await app.inject({ method: 'GET', url: '/api/health' })
      const body = response.json() as Record<string, unknown>
      expect(body.version).toBeUndefined()
      expect(body.model).toBeUndefined()
      // 前端依赖的两个字段必须保留，否则健康检查会误判。
      expect(body.status).toBe('ok')
      expect(body.ai).toBe('disabled')
    } finally {
      await app.close()
    }
  })
})
