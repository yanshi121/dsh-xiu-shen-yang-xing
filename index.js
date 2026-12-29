/**
 * 《修身养性》宿主端（Host half）。
 *
 * 职责：
 *  - 存档：%DSH_HOME%/xiu-shen-yang-xing/save.json（可用环境变量 XSYX_SAVE_PATH 或 config.saveFile 覆盖）
 *  - 修炼：入道设定页点「开启修行」提交即自动开始，每 3 秒累积修为；之后可手动暂停/继续。
 *    读到已开局的存档（含旧档）自动开始；每次启动不补算离线收益
 *  - 任务事件：监听 session/event，任务进行中打坐收益 ×2，回合正常完成且修炼中时结算历练（×2）并可能触发奇遇
 *  - HTTP 路由：/api/xiu-shen-yang-xing/state 与 /action，供 Client 面板轮询与确认奇遇
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  ackEvent,
  attemptBreakthrough,
  buildSnapshot,
  completeSetup,
  createInitialState,
  normalizeState,
  pauseMeditation,
  settleTask,
  startMeditation,
  tickAccrual,
  upgrade,
} from './lib/game.js'

const API_PREFIX = '/api/xiu-shen-yang-xing'
const TURN_STALE_MS = 6 * 60 * 60 * 1000
const TICK_CHECK_MS = 500

function resolveSaveFile(config) {
  if (config && typeof config.saveFile === 'string' && config.saveFile.trim()) return path.resolve(config.saveFile.trim())
  if (process.env.XSYX_SAVE_PATH) return path.resolve(process.env.XSYX_SAVE_PATH)
  return path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), 'xiu-shen-yang-xing', 'save.json')
}

function readSave(file, now) {
  try {
    if (!fs.existsSync(file)) return createInitialState(now)
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    return normalizeState(raw, now)
  } catch (err) {
    console.error('[xiu-shen-yang-xing] 读取存档失败，改用新存档：', err)
    return createInitialState(now)
  }
}

function todoLabelFrom(event) {
  const todos = Array.isArray(event?.data?.todos) ? event.data.todos : []
  let current = todos.find((t) => t && t.status === 'in_progress')
  if (!current) current = todos.find((t) => t && t.status === 'pending')
  if (!current) return ''
  const text = String(current.content ?? '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  const chars = Array.from(text)
  return chars.length > 28 ? `${chars.slice(0, 28).join('')}…` : text
}

function jsonResponse(payload, status = 200) {
  return Response.json(payload, {
    status,
    headers: { 'cache-control': 'no-store' },
  })
}

export function apply(ctx, config = {}) {
  const file = resolveSaveFile(config)
  const state = readSave(file, Date.now())
  /** 正在执行任务的会话：sessionId -> { startedAt, tools, label } */
  const active = new Map()

  function persist() {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, JSON.stringify(state), 'utf8')
    } catch (err) {
      console.error('[xiu-shen-yang-xing] 写入存档失败：', err)
    }
  }

  function tick() {
    const now = Date.now()
    for (const [sid, turn] of active) {
      if (now - turn.startedAt > TURN_STALE_MS) active.delete(sid)
    }
    const gained = tickAccrual(state, now, { taskActive: active.size > 0 })
    if (gained > 0) persist()
    return gained
  }

  // 启动不结算离线收益：把 lastTickAt 对齐到此刻。已开局的存档读档即 running=true（自动开始）。顺手落盘一次以完成旧档迁移。
  {
    state.lastTickAt = Date.now()
    persist()
  }

  ctx.effect(() => {
    const timer = setInterval(tick, TICK_CHECK_MS)
    return () => {
      clearInterval(timer)
      try {
        tick()
        state.running = false
        persist()
      } catch (err) {
        console.error('[xiu-shen-yang-xing] 停用时保存失败：', err)
      }
    }
  })

  ctx.effect(() => ctx.on('session/event', (session, event) => {
    const type = event?.type
    if (!type) return
    const sid = String(session?.header?.id ?? session?.id ?? 'unknown')
    if (type === 'turn/start') {
      active.set(sid, { startedAt: Date.now(), tools: 0, label: '' })
      return
    }
    if (type === 'tool/call') {
      const turn = active.get(sid)
      if (turn) turn.tools += 1
      return
    }
    if (type === 'todo/write') {
      const turn = active.get(sid)
      if (turn && !turn.label) {
        const label = todoLabelFrom(event)
        if (label) turn.label = label
      }
      return
    }
    if (type === 'turn/end') {
      const turn = active.get(sid)
      if (!turn) return
      const completed = event?.data?.reason?.kind === 'completed'
      if (completed) {
        // 先把收尾瞬间尚未结算的打坐跳数按「任务中」记完，再结束任务
        tick()
        active.delete(sid)
        const now = Date.now()
        const result = settleTask(state, {
          durationMs: Math.max(0, now - turn.startedAt),
          tools: turn.tools,
          now,
          label: turn.label,
        })
        persist()
        if (result.event) {
          console.info(`[xiu-shen-yang-xing] 奇遇「${result.event.title}」修为 +${result.event.reward}（区间 ${result.event.lo}~${result.event.hi}）`)
        }
      } else {
        active.delete(sid)
      }
      return
    }
    if (type === 'session/disposed' || type === 'session/deleted') active.delete(sid)
  }))

  function snapshot() {
    return buildSnapshot(state, { now: Date.now(), activeTasks: active.size })
  }

  // HTTP 路由：与宿主 Web / Desktop 同源，由 connection.fetch 提供
  ctx.inject(['connection'], (connCtx) => {
    const conn = connCtx.get('connection')
    if (!conn?.fetch || typeof conn.fetch.register !== 'function') return
    const routes = [
      {
        path: `${API_PREFIX}/state`,
        methods: ['POST'],
        requestBody: 'buffered',
        fetch: async () => {
          try {
            return jsonResponse({ ok: true, snapshot: snapshot() })
          } catch (err) {
            console.error('[xiu-shen-yang-xing] state 失败：', err)
            return jsonResponse({ ok: false, error: String(err?.message || err) }, 500)
          }
        },
      },
      {
        path: `${API_PREFIX}/action`,
        methods: ['POST'],
        requestBody: 'buffered',
        fetch: async (req) => {
          try {
            let body = {}
            try {
              body = await req.json()
            } catch {
              body = {}
            }
            if (body?.action === 'ack') {
              const id = typeof body.id === 'string' ? body.id : ''
              const ok = id ? ackEvent(state, id) : false
              if (ok) persist()
              return jsonResponse({ ok, snapshot: snapshot() })
            }
            if (body?.action === 'setup') {
              const result = completeSetup(state, {
                name: body?.name,
                locationId: body?.locationId,
                talentId: body?.talentId,
                now: Date.now(),
              })
              if (!result.ok) return jsonResponse({ ok: false, error: result.message || result.error, snapshot: snapshot() }, 400)
              persist()
              return jsonResponse({ ok: true, snapshot: snapshot() })
            }
            if (body?.action === 'start') {
              const result = startMeditation(state, { now: Date.now() })
              if (!result.ok) return jsonResponse({ ok: false, error: result.message || result.error, snapshot: snapshot() }, 409)
              persist()
              return jsonResponse({ ok: true, result, snapshot: snapshot() })
            }
            if (body?.action === 'pause') {
              const result = pauseMeditation(state, { now: Date.now(), taskActive: active.size > 0 })
              persist()
              return jsonResponse({ ok: true, result, snapshot: snapshot() })
            }
            if (body?.action === 'upgrade') {
              const result = upgrade(state, body?.kind)
              if (!result.ok) return jsonResponse({ ok: false, error: result.message || result.error, snapshot: snapshot() }, 400)
              persist()
              return jsonResponse({ ok: true, result, snapshot: snapshot() })
            }
            if (body?.action === 'breakthrough') {
              const result = attemptBreakthrough(state, { now: Date.now() })
              if (!result.ok) return jsonResponse({ ok: false, error: result.message || result.error, snapshot: snapshot() }, 409)
              persist()
              return jsonResponse({ ok: true, result, snapshot: snapshot() })
            }
            return jsonResponse({ ok: false, error: 'unknown action' }, 400)
          } catch (err) {
            console.error('[xiu-shen-yang-xing] action 失败：', err)
            return jsonResponse({ ok: false, error: String(err?.message || err) }, 500)
          }
        },
      },
    ]
    const disposers = routes.map((route) => conn.fetch.register(route))
    connCtx.effect(() => async () => {
      for (const dispose of disposers) {
        try {
          await dispose()
        } catch {
          /* 已经释放 */
        }
      }
    })
  })
}
