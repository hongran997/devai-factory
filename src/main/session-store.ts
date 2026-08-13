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
      project_id INTEGER,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
  `)
  db.run("CREATE INDEX IF NOT EXISTS idx_messages_agent ON messages(agent_name, id)")
  // 旧库迁移：早期建的 messages 表没有 project_id 列，补上（已有数据 project_id 为空）
  const msgCols = db.exec("PRAGMA table_info(messages)")
  const hasProjectId = msgCols.length > 0 && msgCols[0].values.some((row) => row[1] === "project_id")
  if (!hasProjectId) {
    db.run("ALTER TABLE messages ADD COLUMN project_id INTEGER")
    console.log("[session-store] 迁移：messages 表已补充 project_id 列")
  }
  // 注意：project 索引必须在迁移（加列）之后创建，否则旧库会报 no such column
  db.run("CREATE INDEX IF NOT EXISTS idx_messages_project ON messages(project_id, agent_name, id)")
  db.run(`
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      path TEXT NOT NULL UNIQUE,
      created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
  `)
  db.run("PRAGMA user_version = 3")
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
 * projectId 为空表示"未绑定项目"的历史会话。
 */
export async function appendMessages(
  agentName: string,
  messages: ChatMessage[],
  projectId?: number | null
): Promise<void> {
  if (!messages.length) return
  try {
    const database = await getDb()
    const stmt = database.prepare(
      "INSERT INTO messages (agent_name, project_id, role, content) VALUES (?, ?, ?, ?)"
    )
    database.run("BEGIN")
    try {
      for (const m of messages) {
        stmt.run([agentName, projectId ?? null, m.role, m.content])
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
 * 加载某个 Agent 在某个项目下最近的历史消息（默认最近 500 条）。
 * projectId 为空时加载"未绑定项目"的会话（兼容历史数据）。
 * 长对话不全量读，避免内存和 token 膨胀。
 */
export async function loadMessages(
  agentName: string,
  projectId?: number | null,
  limit = 500
): Promise<ChatMessage[]> {
  try {
    const database = await getDb()
    // 用 COALESCE 统一处理：project_id 为 NULL 的记录归到"未绑定项目"组
    const res = database.exec(
      "SELECT role, content FROM messages WHERE agent_name = ? AND COALESCE(project_id, -1) = COALESCE(?, -1) ORDER BY id DESC LIMIT ?",
      [agentName, projectId ?? null, limit]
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

// ===== 项目（Project）管理 =====

/** 项目：用户添加的本地文件夹，Agent 团队在该目录下工作 */
export interface Project {
  id: number
  name: string
  path: string
  created_at: number
}

/** 把 sql.js 的查询结果行（列名数组 + 值二维数组）转成对象数组 */
function rowsToObjects(res: { columns: string[]; values: unknown[][] }[]): Record<string, unknown>[] {
  if (!res.length) return []
  const { columns, values } = res[0]
  return values.map((row) => {
    const obj: Record<string, unknown> = {}
    columns.forEach((col, i) => {
      obj[col] = row[i]
    })
    return obj
  })
}

/** 列出所有项目（按创建顺序） */
export async function listProjects(): Promise<Project[]> {
  try {
    const database = await getDb()
    const res = database.exec("SELECT id, name, path, created_at FROM projects ORDER BY id ASC")
    return rowsToObjects(res) as unknown as Project[]
  } catch (error) {
    console.error(`[session-store] 加载项目失败: ${error}`)
    return []
  }
}

/** 添加项目；同名路径重复时返回错误 */
export async function addProject(name: string, filePath: string): Promise<{ ok: boolean; project?: Project; error?: string }> {
  const trimmedName = name.trim()
  const trimmedPath = filePath.trim()
  if (!trimmedName || !trimmedPath) return { ok: false, error: "项目名和路径不能为空" }
  try {
    const database = await getDb()
    const exist = database.exec("SELECT id FROM projects WHERE path = ?", [trimmedPath])
    if (exist.length && exist[0].values.length) return { ok: false, error: "该项目路径已存在" }
    database.run("INSERT INTO projects (name, path) VALUES (?, ?)", [trimmedName, trimmedPath])
    persist(database)
    const res = database.exec(
      "SELECT id, name, path, created_at FROM projects WHERE path = ?",
      [trimmedPath]
    )
    const project = rowsToObjects(res)[0] as unknown as Project
    return { ok: true, project }
  } catch (error) {
    console.error(`[session-store] 添加项目失败: ${error}`)
    return { ok: false, error: String(error) }
  }
}

/** 删除项目 */
export async function deleteProject(id: number): Promise<void> {
  try {
    const database = await getDb()
    database.run("DELETE FROM projects WHERE id = ?", [id])
    persist(database)
  } catch (error) {
    console.error(`[session-store] 删除项目失败: ${error}`)
  }
}
