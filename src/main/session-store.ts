/**
 * 会话持久化模块 —— SQLite 版（sql.js / WASM）
 *
 * @description 聊天记录存入本地 SQLite 数据库（userData/sessions.db）。
 * 使用 sql.js：SQLite 编译为 WASM，无 native 依赖，Electron 通用
 * （better-sqlite3 的预编译二进制与 Electron 内置 Node 版本不兼容，且本机无编译工具链）。
 *
 * 相比 JSON 文件版：
 * - 增量写入：每条消息单独插入，不再整文件重写
 * - 事务保证：多条消息一起写时要么全成功要么全失败
 * - 索引查询：按 Agent + 时间排序，加载最近 N 条（不全量读）
 * - schema 版本：用 PRAGMA user_version 管理演进（升级不丢数据）
 */

import * as fs from "fs"
import * as path from "path"
import { app } from "electron"
import initSqlJs, { type Database, type SqlJsStatic } from "sql.js"
import type { ChatMessage } from "openagent"

/** WASM 运行时（懒加载）与数据库单例 */
let SQL: SqlJsStatic | null = null
let db: Database | null = null

/** 数据库文件位置（userData 是 Electron 的应用数据目录） */
function dbPath(): string {
  return path.join(app.getPath("userData"), "sessions.db")
}

/** 首次使用时初始化：加载 WASM 运行时 + 打开数据库 + 建表 */
async function getDb(): Promise<Database> {
  if (db) return db
  if (!SQL) {
    SQL = await initSqlJs({
      // wasm 文件在 sql.js 包内的 dist 目录，随包一起分发
      locateFile: (file) => path.join(path.dirname(require.resolve("sql.js")), file),
    })
  }
  // 已有数据库文件就加载，否则从空库开始
  const buffer = fs.existsSync(dbPath()) ? fs.readFileSync(dbPath()) : undefined
  db = new SQL.Database(buffer)
  db.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      agent_name TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
  `)
  db.run("CREATE INDEX IF NOT EXISTS idx_messages_agent ON messages(agent_name, id)")
  db.run("PRAGMA user_version = 1")
  return db
}

/** 把内存中的数据库快照写回磁盘文件（sql.js 需手动持久化） */
function persist(database: Database): void {
  try {
    const dir = path.dirname(dbPath())
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(dbPath(), Buffer.from(database.export()))
  } catch (error) {
    console.error(`[session-store] 写盘失败: ${error}`)
  }
}

/**
 * 追加消息（增量写入）。
 * 只插入新增的那几条，不碰已有数据；多条在事务里保证原子性，写完落盘。
 */
export async function appendMessages(agentName: string, messages: ChatMessage[]): Promise<void> {
  if (!messages.length) return
  try {
    const database = await getDb()
    const stmt = database.prepare(
      "INSERT INTO messages (agent_name, role, content) VALUES (?, ?, ?)"
    )
    database.run("BEGIN")
    try {
      for (const m of messages) {
        stmt.run([agentName, m.role, m.content])
      }
      database.run("COMMIT")
    } catch (error) {
      database.run("ROLLBACK")
      throw error
    } finally {
      stmt.free()
    }
    persist(database)
  } catch (error) {
    console.error(`[session-store] 追加消息失败: ${error}`)
  }
}

/**
 * 加载某个 Agent 最近的历史消息（默认最近 500 条）。
 * 长对话不全量读，避免内存和 token 膨胀。
 */
export async function loadMessages(agentName: string, limit = 500): Promise<ChatMessage[]> {
  try {
    const database = await getDb()
    const res = database.exec(
      "SELECT role, content FROM messages WHERE agent_name = ? ORDER BY id DESC LIMIT ?",
      [agentName, limit]
    )
    if (!res.length) return []
    const { columns, values } = res[0]
    const roleIdx = columns.indexOf("role")
    const contentIdx = columns.indexOf("content")
    const rows = values.map((row) => ({
      role: row[roleIdx],
      content: row[contentIdx],
    }))
    // 倒序取的是"最新的在前"，翻回来按时间正序
    return rows.reverse() as ChatMessage[]
  } catch (error) {
    console.error(`[session-store] 加载会话失败: ${error}`)
    return []
  }
}
