import type { Db } from '../db/driver.js'

/**
 * AI 调用的日配额（P0 Step 2 次数 / Step 3 token）。
 *
 * 为什么需要它：凭据门（Step 1）只解决「拿不到 key 的人不能调用」，但 key 被内联在 APK
 * 里，反编译就能提取。一旦泄露，攻击者可以用作者的 Key 无限调用，账单仍然是作者的。
 * 配额是唯一的止损手段——它不阻止滥用，但把「无限」变成「每天有限」。
 *
 * 两维上限，缺一不可：
 * - **次数**管滥用频率（脚本刷接口）；
 * - **token** 管真实成本。100 次里可以是 100 条短对话，也可以是几十份长报告，
 *   只数次数等于放开了费用。
 *
 * 归属口径按 `keyId`，不按账号、不按设备：
 * - 与同步开关解耦（同步关闭时 AI 仍可用，见 P0 §5 决策表）；
 * - 轮换 key 即换一套计数，不需要清理历史；
 * - 门未识别身份时（`off` / `warn` 模式）归到 `anonymous`，保证「把门关掉」不能绕过配额。
 *
 * 次数是**预占**：请求进入网关就 +1，失败不退还。理由是失败请求同样消耗了
 * 作者的钱（上游可能已经计费），且「失败可退」会给攻击者一个把配额刷回来的口子。
 *
 * token 是**预占 + 结算**（2026-12-05 安全审查修复）：进门时按「输入字符估算 + 输出
 * max_tokens 上限」预占一份保守额度并计入判余，出门时释放预占、记入真实用量。
 * 并发请求各自预占，不能同时看到「额度未用完」而集体放行；预占不足导致的超限
 * 至多是单个请求的估算误差，不再是一整批并发请求。
 * 拿不到 usage（流被中途 abort）时**不释放预占**：宁可高估成本，也不给「掐断流
 * 就能白嫖」留口子。预占按天滚动，次日自然清零。
 */

/** 门没有识别出身份时的计数归属。 */
export const ANONYMOUS_KEY_ID = 'anonymous'

export interface AiQuotaOptions {
  /** 计数归属；空值归到 `anonymous`。 */
  keyId?: string | null
  /** 每日请求次数上限；`<= 0` 表示这一维不设限。 */
  requestLimit: number
  /** 每日 token 上限（输入 + 输出）；`<= 0` 表示这一维不设限。 */
  tokenLimit?: number
  /** 本次请求预占的 token 估算（输入估算 + 输出上限）；缺省 0。 */
  reserveTokens?: number
  now: () => number
}

/** 被拒的原因：便于给出「明天恢复」之外更具体的文案，也便于日志区分。 */
export type AiQuotaReason = 'requests' | 'tokens'

export interface AiQuotaDecision {
  allowed: boolean
  /** 仅 `allowed === false` 时有值。 */
  reason?: AiQuotaReason
  /** 本次请求之后的当日已用次数（被拒时是当前已用数）。 */
  used: number
  limit: number
  /** 当日已记账 + 在途预占 token（被拒时是当前值）。 */
  tokensUsed: number
  tokenLimit: number
  /** 本次请求实际预占的 token 数（被拒或配额关闭时为 0），结算时原样传回。 */
  reservedTokens: number
  /** 额度重置时刻（次日零点，服务器本地时区）。用于 429 的 `retry-after`。 */
  resetAt: number
}

/**
 * 服务器本地日期，`YYYY-MM-DD`。
 *
 * 刻意用本地日期而不是 UTC：使用者在 CST，UTC 的日界落在早上 8 点，
 * 会让「今天用了多少」和直觉差半天。依赖服务器时区（生产为 CST）。
 */
export function localDayKey(nowMs: number): string {
  const date = new Date(nowMs)
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** 次日零点（本地时区）的时间戳。用 Date 的日期进位，自动处理月末与夏令时。 */
export function nextLocalMidnight(nowMs: number): number {
  const date = new Date(nowMs)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, 0, 0, 0, 0).getTime()
}

export interface AiUsageSnapshot {
  day: string
  requests: number
  promptTokens: number
  completionTokens: number
  /** 在途请求的预占 token。 */
  reservedTokens: number
  /** 输入 + 输出 + 在途预占，配额判余用的是这个数。 */
  tokens: number
  updatedAt: number | null
}

/** 读当日用量；没有记录时返回全 0（不写库）。 */
export function readAiUsage(
  db: Db,
  options: { keyId?: string | null; now: () => number },
): AiUsageSnapshot {
  const nowMs = options.now()
  const day = localDayKey(nowMs)
  const keyId = normalizeKeyId(options.keyId)
  const row = db
    .prepare<{
      requests: number
      prompt_tokens: number
      completion_tokens: number
      reserved_tokens: number
      updated_at: number
    }>(
      'SELECT requests, prompt_tokens, completion_tokens, reserved_tokens, updated_at FROM ai_usage WHERE key_id = ? AND day = ?',
    )
    .get(keyId, day)
  const promptTokens = row ? Number(row.prompt_tokens) : 0
  const completionTokens = row ? Number(row.completion_tokens) : 0
  const reservedTokens = row ? Number(row.reserved_tokens) : 0
  return {
    day,
    requests: row ? Number(row.requests) : 0,
    promptTokens,
    completionTokens,
    reservedTokens,
    tokens: promptTokens + completionTokens + reservedTokens,
    updatedAt: row ? Number(row.updated_at) : null,
  }
}

/** 任一维度有上限即视为启用配额；两个都关掉时不写库（回滚路径不该留下空行）。 */
export function isAiQuotaEnabled(limits: { requestLimit: number; tokenLimit: number }): boolean {
  return bounds(limits.requestLimit) > 0 || bounds(limits.tokenLimit) > 0
}

function bounds(value: number | undefined): number {
  const numeric = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : 0
  return numeric > 0 ? numeric : 0
}

/**
 * 预占一次额度。
 *
 * 「读当前值 → 判断 → 加一」放在一个事务里，避免并发请求都读到 99 然后同时放行，
 * 把 100 次的上限突破成 N 次。SQLite 单写入者的特性让这个事务足够短且不会死锁。
 *
 * 两维都关掉时直接放行且**不写库**：这是「关闭配额」的语义，不应该在库里堆积无意义行。
 * 只关掉一维时仍然写库：另一维的判余需要这一行，而且「今天用了几次、花了多少 token」
 * 本身是有用的观测数据。
 */
export function reserveAiQuota(db: Db, options: AiQuotaOptions): AiQuotaDecision {
  const nowMs = options.now()
  const resetAt = nextLocalMidnight(nowMs)
  const limit = bounds(options.requestLimit)
  const tokenLimit = bounds(options.tokenLimit)
  const base = { used: 0, limit, tokensUsed: 0, tokenLimit, reservedTokens: 0, resetAt }
  if (limit === 0 && tokenLimit === 0) return { ...base, allowed: true }

  const keyId = normalizeKeyId(options.keyId)
  const day = localDayKey(nowMs)
  const reserve = tokenLimit > 0 ? bounds(options.reserveTokens) : 0

  return db.transaction(() => {
    const row = db
      .prepare<{
        requests: number
        prompt_tokens: number
        completion_tokens: number
        reserved_tokens: number
      }>(
        'SELECT requests, prompt_tokens, completion_tokens, reserved_tokens FROM ai_usage WHERE key_id = ? AND day = ?',
      )
      .get(keyId, day)
    const used = row ? Number(row.requests) : 0
    const tokensUsed = row
      ? Number(row.prompt_tokens) + Number(row.completion_tokens) + Number(row.reserved_tokens)
      : 0
    const state = { used, limit, tokensUsed, tokenLimit, reservedTokens: 0, resetAt }

    // 次数先判：它是硬预占，token 也是硬预占，同时超限时按次数报更像使用者的直觉。
    if (limit > 0 && used >= limit) return { ...state, allowed: false, reason: 'requests' as const }
    // 预占计入判余：在途请求的估算额度也占坑，并发请求不能集体越过上限。
    // 已记账量本身到顶时（含未传估算的旧调用形态）同样拒绝。
    if (tokenLimit > 0 && (tokensUsed >= tokenLimit || tokensUsed + reserve > tokenLimit)) {
      return { ...state, allowed: false, reason: 'tokens' as const }
    }

    db.prepare(
      `INSERT INTO ai_usage (key_id, day, requests, prompt_tokens, completion_tokens, reserved_tokens, updated_at)
       VALUES (?, ?, 1, 0, 0, ?, ?)
       ON CONFLICT(key_id, day) DO UPDATE SET
         requests = requests + 1,
         reserved_tokens = reserved_tokens + excluded.reserved_tokens,
         updated_at = excluded.updated_at`,
    ).run(keyId, day, reserve, nowMs)

    return { ...state, used: used + 1, reservedTokens: reserve, allowed: true }
  })
}

export interface AiTokenRecord {
  /** 计数归属；空值归到 `anonymous`。 */
  keyId?: string | null
  promptTokens: number
  completionTokens: number
  now: () => number
}

/**
 * 记账一次调用的真实 token 用量（Step 3）。
 *
 * - 累加而不是覆盖：一次 `/api/chat` 会打两次模型（流式回复 + 结构化抽取），
 *   调用方把两次加好后一次写入，也可以分两次写，结果一样；
 * - 两项都为 0 时直接返回：上游没给 usage（被 abort、老版本响应）时不该写一行空账；
 * - **永不抛错**：记账是旁路，写失败只让配额偏松，不应把正常请求变成 500。
 */
export function addAiTokens(
  db: Db,
  record: AiTokenRecord,
  onError?: (error: unknown) => void,
): void {
  const promptTokens = bounds(record.promptTokens)
  const completionTokens = bounds(record.completionTokens)
  if (promptTokens === 0 && completionTokens === 0) return

  const nowMs = record.now()
  const keyId = normalizeKeyId(record.keyId)
  const day = localDayKey(nowMs)
  try {
    db.prepare(
      `INSERT INTO ai_usage (key_id, day, requests, prompt_tokens, completion_tokens, updated_at)
       VALUES (?, ?, 0, ?, ?, ?)
       ON CONFLICT(key_id, day) DO UPDATE SET
         prompt_tokens     = prompt_tokens + excluded.prompt_tokens,
         completion_tokens = completion_tokens + excluded.completion_tokens,
         updated_at        = excluded.updated_at`,
    ).run(keyId, day, promptTokens, completionTokens, nowMs)
  } catch (error) {
    onError?.(error)
  }
}

function normalizeKeyId(keyId: string | null | undefined): string {
  const value = keyId?.trim()
  return value && value.length > 0 ? value : ANONYMOUS_KEY_ID
}

/**
 * 输入 token 的保守估算：每 2 个字符记 1 个 token。
 * DeepSeek 对中文约 0.6 token/字、英文约 0.3 token/字符，取 0.5 是偏高的中间值，
 * 宁可预占偏多（结算时释放），也不给并发超限留缝。
 */
export function estimateAiPromptTokens(chars: number): number {
  return Number.isFinite(chars) && chars > 0 ? Math.ceil(chars / 2) : 0
}

export interface AiTokenSettlement {
  keyId?: string | null
  /** 进门时预占的量（`AiQuotaDecision.reservedTokens`），原样传回。 */
  reserved: number
  promptTokens: number
  completionTokens: number
  now: () => number
}

/**
 * 结算一次调用：释放预占、记入真实用量（2026-12-05 安全审查修复）。
 *
 * - 两项真实用量都为 0（上游没给 usage：被 abort、老版本响应）时**不释放预占**：
 *   保守计费，掐断流不能把预占的额度刷回来；预占按天滚动，次日自然清零。
 * - 释放与记账在同一事务里，避免「预占已释放、真实量还没记」的中间态被并发钻缝。
 * - **永不抛错**：结算失败只让当日预占偏多（偏紧），不应把正常请求变成 500。
 */
export function settleAiTokens(
  db: Db,
  record: AiTokenSettlement,
  onError?: (error: unknown) => void,
): void {
  const promptTokens = bounds(record.promptTokens)
  const completionTokens = bounds(record.completionTokens)
  if (promptTokens === 0 && completionTokens === 0) return

  const nowMs = record.now()
  const keyId = normalizeKeyId(record.keyId)
  const day = localDayKey(nowMs)
  const reserved = bounds(record.reserved)
  try {
    db.prepare(
      `INSERT INTO ai_usage (key_id, day, requests, prompt_tokens, completion_tokens, reserved_tokens, updated_at)
       VALUES (?, ?, 0, ?, ?, 0, ?)
       ON CONFLICT(key_id, day) DO UPDATE SET
         prompt_tokens     = prompt_tokens + excluded.prompt_tokens,
         completion_tokens = completion_tokens + excluded.completion_tokens,
         reserved_tokens   = MAX(0, reserved_tokens - ?),
         updated_at        = excluded.updated_at`,
    ).run(keyId, day, promptTokens, completionTokens, nowMs, reserved)
  } catch (error) {
    onError?.(error)
  }
}

/**
 * 按保留期清理 `ai_usage` 的历史行（day 早于 cutoffDay 的整行删除）。
 * 当日用量与在途预占不受影响；账号删除时该账号的行已被单独清掉。
 */
export function pruneAiUsage(db: Db, cutoffDay: string, batchSize = 500): number {
  let total = 0
  for (;;) {
    const changes = db
      .prepare(
        `DELETE FROM ai_usage WHERE rowid IN (
           SELECT rowid FROM ai_usage WHERE day < ? LIMIT ?
         )`,
      )
      .run(cutoffDay, batchSize).changes
    total += Number(changes)
    if (Number(changes) < batchSize) return total
  }
}
