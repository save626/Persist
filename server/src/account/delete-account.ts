import { existsSync, rmSync } from 'node:fs'
import type { AccountDeleteResponse, AccountDeletionCounts } from '@persist/shared/contract/account'
import { checksumPath, createBackup, listBackups, type BackupEntry } from '../db/backup.js'
import type { Db } from '../db/driver.js'

/**
 * 14d：硬删除当前账号及其服务端数据。
 *
 * 数据库内的删除全部在一个 `BEGIN IMMEDIATE` 事务里完成；任何一步失败都整体回滚。
 *
 * 备份口径（2026-12-05 安全审查修复）：整库快照不能按账号裁剪，旧快照里必然还留着
 * 被删账号的数据。此前「多账号 + 有快照就拒绝删除」会让删除权被备份架构整体阻断；
 * 现改为**快照轮换**：删除事务提交后，先用删除后的库生成一份新快照（其他账号仍有
 * 可恢复副本），再清掉含被删账号数据的旧快照。新快照创建失败时旧快照原样保留并报错，
 * 绝不出现「旧副本已毁、新副本没建」的窗口。
 */

export type AccountDeleteErrorCode =
  'account_delete_blocked' | 'account_not_found' | 'backup_cleanup_failed'

export class AccountDeleteError extends Error {
  constructor(
    readonly code: AccountDeleteErrorCode,
    message: string,
    readonly statusCode = 409,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = 'AccountDeleteError'
  }
}

export interface DeleteAccountOptions {
  db: Db
  backupDir: string
  /** 生产库文件路径；存在旧快照时用于生成删除后的新快照。内存库无法轮换。 */
  dbPath?: string
  userId: string
  now: () => number
}

const ENTITY_TABLES = [
  'profiles',
  'settings',
  'plan_items',
  'study_records',
  'fitness_sessions',
  'diet_entries',
  'water_logs',
  'goals',
  'long_term_plans',
  'reports',
] as const

function countRows(db: Db, table: string, userId: string): number {
  const row = db
    .prepare<{ total: number }>(`SELECT COUNT(*) AS total FROM ${table} WHERE user_id = ?`)
    .get(userId)
  return row ? Number(row.total) : 0
}

function deleteRows(db: Db, table: string, userId: string): number {
  return db.prepare(`DELETE FROM ${table} WHERE user_id = ?`).run(userId).changes
}

function removeBackupFiles(entries: BackupEntry[]): number {
  let removed = 0
  for (const entry of entries) {
    const sidecar = checksumPath(entry.path)
    for (const path of [sidecar, entry.path]) {
      if (!existsSync(path)) continue
      try {
        rmSync(path, { force: true })
        removed += 1
      } catch (error) {
        throw new AccountDeleteError(
          'backup_cleanup_failed',
          '账号数据已删除，但备份文件清理未完成，请检查服务端日志。',
          500,
          { cause: error },
        )
      }
    }
  }
  return removed
}

export function deleteAccount(options: DeleteAccountOptions): AccountDeleteResponse {
  const snapshots = listBackups(options.backupDir)
  const canRotate =
    typeof options.dbPath === 'string' && options.dbPath !== '' && options.dbPath !== ':memory:'
  // 有旧快照但无法生成新快照（内存库/未提供路径）时维持拒绝：
  // 不能为了删账号把其他账号唯一的可恢复副本直接毁掉。
  if (snapshots.length > 0 && !canRotate) {
    throw new AccountDeleteError(
      'account_delete_blocked',
      '存在整库快照但当前数据库无法生成删除后的新快照，已拒绝删除。',
      409,
    )
  }

  const deletedAt = Math.trunc(options.now())
  const counts = options.db.transaction<AccountDeletionCounts>(() => {
    const next: AccountDeletionCounts = {
      profile: countRows(options.db, 'profiles', options.userId),
      settings: countRows(options.db, 'settings', options.userId),
      planItems: countRows(options.db, 'plan_items', options.userId),
      studyRecords: countRows(options.db, 'study_records', options.userId),
      fitnessSessions: countRows(options.db, 'fitness_sessions', options.userId),
      dietEntries: countRows(options.db, 'diet_entries', options.userId),
      waterLogs: countRows(options.db, 'water_logs', options.userId),
      goals: countRows(options.db, 'goals', options.userId),
      longTermPlans: countRows(options.db, 'long_term_plans', options.userId),
      reports: countRows(options.db, 'reports', options.userId),
      analysisReports: countRows(options.db, 'analysis_reports', options.userId),
      jobRuns: countRows(options.db, 'job_runs', options.userId),
      syncOps: countRows(options.db, 'sync_ops', options.userId),
      devices: countRows(options.db, 'devices', options.userId),
      backupFiles: 0,
    }

    for (const table of ENTITY_TABLES) deleteRows(options.db, table, options.userId)
    deleteRows(options.db, 'analysis_reports', options.userId)
    deleteRows(options.db, 'job_runs', options.userId)
    deleteRows(options.db, 'sync_ops', options.userId)
    deleteRows(options.db, 'devices', options.userId)
    // 审计行**不删**，只把 user_id 置空：事件本身（某时刻有人动过几台设备、删了一个账号）
    // 仍是运维事实，但号已经不存在了，留着 id 就等于把「已删除账号」的标识永久留在库里。
    // 放在同一事务里，避免「账号删了、审计还指着它」的中间态。
    options.db
      .prepare('UPDATE audit_log SET user_id = NULL WHERE user_id = ?')
      .run(options.userId)
    // AI 运维表同样不能留着账号标识（2026-12-05 安全审查）：
    // ai_calls 保留事件但 key_id 置为 'deleted'；ai_usage 是纯计数，整行删除。
    const aiKeyId = `user:${options.userId}`
    options.db.prepare("UPDATE ai_calls SET key_id = 'deleted' WHERE key_id = ?").run(aiKeyId)
    options.db.prepare('DELETE FROM ai_usage WHERE key_id = ?').run(aiKeyId)
    const deletedUsers = options.db.prepare('DELETE FROM users WHERE id = ?').run(options.userId)
    if (deletedUsers.changes !== 1) {
      throw new AccountDeleteError('account_not_found', '账号不存在或已被删除。', 409)
    }
    return next
  })

  // 快照轮换：先建「删除后」的新快照，成功后才清旧快照。
  // 新快照失败时旧快照原样保留（宁可暂留被删账号的副本，也不让其他账号失去唯一副本），
  // 以 500 报错交运维处理。
  if (snapshots.length > 0) {
    // 快照文件名按秒编码：删除与建快照可能落在同一秒（测试时钟更是如此），
    // 轮换时间取「删除时刻」与「最新旧快照 + 1s」的较大者，避免重名被拒。
    const rotationNow = Math.max(
      deletedAt,
      ...snapshots.map((entry) => entry.createdAt + 1_000),
    )
    try {
      createBackup({
        dbPath: options.dbPath as string,
        backupDir: options.backupDir,
        reason: 'manual',
        now: rotationNow,
      })
    } catch (error) {
      throw new AccountDeleteError(
        'backup_cleanup_failed',
        '账号数据已删除，但删除后的新快照创建失败，旧快照未清理，请检查服务端日志。',
        500,
        { cause: error },
      )
    }
  }
  counts.backupFiles = removeBackupFiles(snapshots)
  return { deleted: true, deletedAt, counts }
}
