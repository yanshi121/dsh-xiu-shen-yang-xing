import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const indexUrl = pathToFileURL(path.resolve(import.meta.dirname, '..', 'index.js')).href

test('host：注册面板路由、任务中双倍打坐、完成结算×2、奇遇确认与存档', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xsyx-host-'))
  const saveFile = path.join(dir, 'save.json')
  const { apply } = await import(indexUrl)
  const handlers = []
  const routes = []
  const cleanups = []
  const ctx = {
    effect(fn) {
      const dispose = fn()
      if (typeof dispose === 'function') cleanups.push(dispose)
    },
    on(type, fn) {
      handlers.push([type, fn])
      return () => {}
    },
    inject(_deps, cb) {
      const conn = { fetch: { register(route) { routes.push(route); return () => {} } } }
      cb({ get: () => conn, effect: ctx.effect })
    },
  }
  apply(ctx, { saveFile })

  try {
    assert.equal(routes.length, 2)
    const stateRoute = routes.find((r) => r.path.endsWith('/state'))
    const actionRoute = routes.find((r) => r.path.endsWith('/action'))
    const onEvent = handlers.find(([type]) => type === 'session/event')[1]
    assert.equal(typeof onEvent, 'function')

    const callState = async () => {
      const res = await stateRoute.fetch(new Request('http://local/state', { method: 'POST' }))
      assert.equal(res.status, 200)
      return res.json()
    }

    const session = { header: { id: 's1' } }
    onEvent(session, { type: 'turn/start', seq: 1, data: {} })
    onEvent(session, { type: 'tool/call', seq: 2, data: { name: 'read' } })
    onEvent(session, { type: 'todo/write', seq: 3, data: { todos: [{ content: '写一个测试', status: 'in_progress' }] } })

    await new Promise((r) => setTimeout(r, 3200))

    const running = await callState()
    assert.equal(running.ok, true)
    assert.equal(running.snapshot.activeTasks, 1)
    assert.equal(running.snapshot.perTick, 2)

    onEvent(session, { type: 'turn/end', seq: 4, data: { reason: { kind: 'completed' } } })
    const done = await callState()
    const snap = done.snapshot
    assert.equal(snap.activeTasks, 0)
    assert.equal(snap.totals.tasks, 1)
    // 任务期间每跳 2：3.2s 内至少结算过 1 跳
    assert.ok(snap.totals.idle >= 2, '任务中打坐应有双倍收益')
    assert.equal(snap.totals.idle % 2, 0, '任务中的打坐收益应成对出现')
    const task = snap.recentTasks[0]
    assert.equal(task.label, '写一个测试')
    assert.equal(task.tools, 1)
    assert.ok(task.xp >= 16 && task.xp % 2 === 0, '任务历练应为基础值 ×2')
    assert.ok(fs.existsSync(saveFile), '应有存档落盘')

    // 未完成任务不结算
    onEvent(session, { type: 'turn/start', seq: 5, data: {} })
    onEvent(session, { type: 'turn/end', seq: 6, data: { reason: { kind: 'aborted' } } })
    const after = (await callState()).snapshot
    assert.equal(after.totals.tasks, 1)
    assert.equal(after.activeTasks, 0)

    // 奇遇确认：有则消费一份，无则未知 id 返回失败
    if (snap.pendingEvents.length > 0) {
      const id = snap.pendingEvents[0].id
      const res = await actionRoute.fetch(
        new Request('http://local/action', { method: 'POST', body: JSON.stringify({ action: 'ack', id }) })
      )
      assert.equal(res.status, 200)
      const data = await res.json()
      assert.equal(data.ok, true)
      assert.equal(data.snapshot.pendingEvents.some((e) => e.id === id), false)
      assert.equal(data.snapshot.events.find((e) => e.id === id).seen, true)
      assert.equal(data.snapshot.pendingEvents.length, snap.pendingEvents.length - 1)
    } else {
      const res = await actionRoute.fetch(
        new Request('http://local/action', { method: 'POST', body: JSON.stringify({ action: 'ack', id: 'missing' }) })
      )
      assert.equal(res.status, 200)
      const data = await res.json()
      assert.equal(data.ok, false)
    }
    const bad = await actionRoute.fetch(
      new Request('http://local/action', { method: 'POST', body: JSON.stringify({ action: 'noop' }) })
    )
    assert.equal(bad.status, 400)

    // 重启后从存档恢复修为与任务数
    const totalXp = done.snapshot.xp
    const calls2 = []
    const routes2 = []
    const cleanups2 = []
    const ctx2 = {
      effect(fn) { const d = fn(); if (typeof d === 'function') cleanups2.push(d) },
      on(type, fn) { calls2.push([type, fn]); return () => {} },
      inject(_deps, cb) { cb({ get: () => ({ fetch: { register(route) { routes2.push(route); return () => {} } } }), effect: ctx2.effect }) },
    }
    apply(ctx2, { saveFile })
    const restored = await (await routes2.find((r) => r.path.endsWith('/state')).fetch(
      new Request('http://local/state', { method: 'POST' })
    )).json()
    assert.ok(restored.snapshot.xp >= totalXp, '重启后应保留原有修为')
    assert.equal(restored.snapshot.totals.tasks, 1)
    for (const c of [...cleanups2, ...cleanups]) { try { await c() } catch {} }
  } finally {
    for (const c of cleanups) { try { await c() } catch {} }
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
