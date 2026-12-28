import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const indexUrl = pathToFileURL(path.resolve(import.meta.dirname, '..', 'index.js')).href

function makeCtx() {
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
  return { ctx, handlers, routes, cleanups }
}

async function callRoute(route, body) {
  const res = await route.fetch(new Request('http://local/api', { method: 'POST', body: body === undefined ? undefined : JSON.stringify(body) }))
  return { status: res.status, data: await res.json() }
}

test('host：开局前不修炼、设定后也不自动开始，点开始才计时；任务双倍与基础/加成入账、奇遇确认、存档恢复', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xsyx-host-'))
  const saveFile = path.join(dir, 'save.json')
  const { apply } = await import(indexUrl)
  const { ctx, handlers, routes, cleanups } = makeCtx()
  apply(ctx, { saveFile })

  try {
    assert.equal(routes.length, 2)
    const stateRoute = routes.find((r) => r.path.endsWith('/state'))
    const actionRoute = routes.find((r) => r.path.endsWith('/action'))
    const onEvent = handlers.find(([type]) => type === 'session/event')[1]
    assert.equal(typeof onEvent, 'function')

    const callState = async () => (await callRoute(stateRoute)).data
    const callAction = async (body) => callRoute(actionRoute, body)

    const initial = await callState()
    assert.equal(initial.ok, true)
    assert.equal(initial.snapshot.setup.done, false)
    assert.equal(initial.snapshot.xp, 0)
    assert.equal(initial.snapshot.options.locations.length, 4)
    assert.equal(initial.snapshot.options.talents.length, 6)

    // 开局设定前：任务进行中也不产生打坐收益，完成后也不结算历练
    const session = { header: { id: 's1' } }
    onEvent(session, { type: 'turn/start', seq: 1, data: {} })
    onEvent(session, { type: 'tool/call', seq: 2, data: { name: 'read' } })
    onEvent(session, { type: 'todo/write', seq: 3, data: { todos: [{ content: '写一个测试', status: 'in_progress' }] } })
    await new Promise((r) => setTimeout(r, 3200))
    const preSetup = await callState()
    assert.equal(preSetup.snapshot.activeTasks, 1)
    assert.equal(preSetup.snapshot.totals.idle, 0)
    assert.equal(preSetup.snapshot.xp, 0)
    onEvent(session, { type: 'turn/end', seq: 4, data: { reason: { kind: 'completed' } } })
    const stillZero = await callState()
    assert.equal(stillZero.snapshot.totals.tasks, 0)
    assert.equal(stillZero.snapshot.xp, 0)

    // 校验失败 → 400
    const badName = await callAction({ action: 'setup', name: ' ', locationId: 'tingyu', talentId: 'fangu' })
    assert.equal(badName.status, 400)
    assert.equal(badName.data.ok, false)
    assert.match(badName.data.error, /道号/)
    const badTalent = await callAction({ action: 'setup', name: '测试道友', locationId: 'tingyu', talentId: 'nope' })
    assert.equal(badTalent.status, 400)

    // 正常开局：听雨洞 + 凡骨（0 加成）方便验证整数
    const ok = await callAction({ action: 'setup', name: '测试道友', locationId: 'tingyu', talentId: 'fangu' })
    assert.equal(ok.status, 200)
    assert.equal(ok.data.ok, true)
    assert.equal(ok.data.snapshot.setup.done, true)
    assert.equal(ok.data.snapshot.setup.name, '测试道友')
    assert.equal(ok.data.snapshot.setup.location.name, '听雨洞')
    assert.equal(ok.data.snapshot.setup.talent.name, '凡骨')
    assert.equal(ok.data.snapshot.bonusRate, 0)
    assert.equal(ok.data.snapshot.running, false, '设定完成不应自动开始修炼')
    assert.equal(ok.data.snapshot.wallet, 0)
    // 重复设置被拒绝
    const again = await callAction({ action: 'setup', name: '再来', locationId: 'yunhai', talentId: 'daoti' })
    assert.equal(again.status, 400)

    // 设定完成后、点开始之前：即使任务在执行也不产生收益
    onEvent(session, { type: 'turn/start', seq: 5, data: {} })
    onEvent(session, { type: 'tool/call', seq: 6, data: { name: 'read' } })
    onEvent(session, { type: 'todo/write', seq: 7, data: { todos: [{ content: '写一个测试', status: 'in_progress' }] } })
    await new Promise((r) => setTimeout(r, 3400))
    const idleBeforeStart = await callState()
    assert.equal(idleBeforeStart.snapshot.running, false)
    assert.equal(idleBeforeStart.snapshot.activeTasks, 1)
    assert.equal(idleBeforeStart.snapshot.totals.idle, 0, '点开始之前不应累计打坐收益')
    assert.equal(idleBeforeStart.snapshot.xp, 0)

    // 点「开始修炼」：之后任务中打坐基础 ×2
    const started = await callAction({ action: 'start' })
    assert.equal(started.status, 200)
    assert.equal(started.data.ok, true)
    assert.equal(started.data.snapshot.running, true)
    // 宿主每 500ms 检查一次、每 3 秒记一跳：等 3.9 秒以确保至少结算一跳
    await new Promise((r) => setTimeout(r, 3900))
    const running = await callState()
    assert.equal(running.snapshot.running, true)
    assert.equal(running.snapshot.activeTasks, 1)
    assert.equal(running.snapshot.perTick, 2)
    assert.ok(running.snapshot.totals.idle >= 2, '开始后任务中打坐应有收益')
    assert.equal(running.snapshot.totals.idle % 2, 0)
    assert.equal(running.snapshot.totals.base, running.snapshot.totals.idle)
    assert.equal(running.snapshot.totals.bonus, 0)
    assert.equal(running.snapshot.wallet, running.snapshot.xp, '入账等额计入可用修为')

    onEvent(session, { type: 'turn/end', seq: 8, data: { reason: { kind: 'completed' } } })
    const done = await callState()
    const snap = done.snapshot
    assert.equal(snap.activeTasks, 0)
    assert.equal(snap.totals.tasks, 1)
    const task = snap.recentTasks[0]
    assert.equal(task.label, '写一个测试')
    assert.equal(task.tools, 1)
    assert.ok(task.base >= 8 && task.xp === task.base * 2, '任务历练应为基础值 ×2')
    assert.equal(task.bonus, task.xp - task.base)
    assert.equal(snap.totals.base + snap.totals.bonus, snap.totals.xp)
    assert.equal(snap.today.base + snap.today.bonus, snap.today.xp)
    assert.ok(fs.existsSync(saveFile), '应有存档落盘')
    const saved = JSON.parse(fs.readFileSync(saveFile, 'utf8'))
    assert.equal(saved.version, 3)
    assert.equal(saved.setup.name, '测试道友')
    assert.equal(saved.running, true)
    assert.equal(saved.setup.locationLevel, 1)
    assert.equal(saved.setup.talentLevel, 1)

    // 暂停修炼：返回暂停后的快照；重复暂停幂等
    const paused = await callAction({ action: 'pause' })
    assert.equal(paused.status, 200)
    assert.equal(paused.data.ok, true)
    assert.equal(paused.data.snapshot.running, false)
    const pausedXp = paused.data.snapshot.xp
    const pausedAgain = await callAction({ action: 'pause' })
    assert.equal(pausedAgain.status, 200)
    assert.equal(pausedAgain.data.snapshot.xp, pausedXp)
    // 暂停期间完成任务：不结算历练、不触发奇遇
    onEvent(session, { type: 'turn/start', seq: 11, data: {} })
    onEvent(session, { type: 'turn/end', seq: 12, data: { reason: { kind: 'completed' } } })
    const afterPaused = await callState()
    assert.equal(afterPaused.snapshot.totals.tasks, 1, '暂停修炼时完成的任务不结算')
    assert.equal(afterPaused.snapshot.xp, pausedXp)
    assert.equal(afterPaused.snapshot.running, false)

    // 未完成任务不结算
    onEvent(session, { type: 'turn/start', seq: 9, data: {} })
    onEvent(session, { type: 'turn/end', seq: 10, data: { reason: { kind: 'aborted' } } })
    const after = (await callState()).snapshot
    assert.equal(after.totals.tasks, 1)
    assert.equal(after.activeTasks, 0)

    // 奇遇确认：有则消费一份，无则未知 id 返回失败
    if (snap.pendingEvents.length > 0) {
      const id = snap.pendingEvents[0].id
      const res = await callAction({ action: 'ack', id })
      assert.equal(res.status, 200)
      assert.equal(res.data.ok, true)
      assert.equal(res.data.snapshot.pendingEvents.some((e) => e.id === id), false)
      assert.equal(res.data.snapshot.events.find((e) => e.id === id).seen, true)
      assert.equal(res.data.snapshot.pendingEvents.length, snap.pendingEvents.length - 1)
    } else {
      const res = await callAction({ action: 'ack', id: 'missing' })
      assert.equal(res.status, 200)
      assert.equal(res.data.ok, false)
    }
    const bad = await callAction({ action: 'noop' })
    assert.equal(bad.status, 400)

    // 尚未圆满时突破 → 409
    const early = await callAction({ action: 'breakthrough' })
    assert.equal(early.status, 409)
    assert.equal(early.data.ok, false)

    // 重启后从存档恢复：设定、修为、任务数都在
    const totalXp = done.snapshot.xp
    const second = makeCtx()
    apply(second.ctx, { saveFile })
    const restored = await callRoute(second.routes.find((r) => r.path.endsWith('/state')))
    assert.equal(restored.data.snapshot.setup.done, true)
    assert.equal(restored.data.snapshot.setup.name, '测试道友')
    assert.equal(restored.data.snapshot.running, false, '重启后不自动开始修炼')
    assert.ok(restored.data.snapshot.xp >= totalXp, '重启后应保留原有修为')
    assert.equal(restored.data.snapshot.totals.tasks, 1)
    for (const c of [...second.cleanups, ...cleanups]) { try { await c() } catch {} }
  } finally {
    for (const c of cleanups) { try { await c() } catch {} }
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('host：九层圆满后可通过突破路由尝试晋级（成功或失败都落盘、规则一致）', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xsyx-host-bt-'))
  const saveFile = path.join(dir, 'save.json')
  const now = Date.now()
  fs.writeFileSync(saveFile, JSON.stringify({
    version: 2,
    createdAt: now - 100000,
    lastTickAt: now,
    setup: { name: '圆满道友', locationId: 'tingyu', talentId: 'fangu', at: now - 100000 },
    xp: 2000,
    idleCarry: 0,
    breakthrough: { fails: 0, attempts: 0, success: 0 },
    totalIdle: 2000,
    totalTask: 0,
    totalEvent: 0,
    totalBase: 2000,
    totalBonus: 0,
    tasksCompleted: 0,
    eventCount: 0,
    eventSeq: 0,
    missCount: 0,
    daily: { '2026-12-28': { idle: 2000, task: 0, event: 0, base: 2000, bonus: 0, xp: 2000, tasks: 0 } },
    events: [],
    recentTasks: [],
  }), 'utf8')
  const { apply } = await import(indexUrl)
  const { ctx, routes, cleanups } = makeCtx()
  apply(ctx, { saveFile })
  try {
    const stateRoute = routes.find((r) => r.path.endsWith('/state'))
    const actionRoute = routes.find((r) => r.path.endsWith('/action'))
    const before = (await callRoute(stateRoute)).data.snapshot
    assert.equal(before.realm.name, '炼气期')
    assert.equal(before.realm.layer, 9)
    assert.equal(before.breakthrough.ready, true)
    assert.equal(before.breakthrough.nextName, '筑基期')
    assert.equal(before.xp, 2000)

    const res = await callRoute(actionRoute, { action: 'breakthrough' })
    assert.equal(res.status, 200)
    assert.equal(res.data.ok, true)
    const result = res.data.result
    const snap = res.data.snapshot
    assert.equal(result.ok, true)
    assert.equal(result.to, '筑基期')
    if (result.success) {
      assert.equal(snap.xp, 2001)
      assert.equal(snap.realm.name, '筑基期')
      assert.equal(snap.realm.layer, 1)
      assert.equal(snap.realm.level, 10)
      assert.equal(snap.breakthrough.attempts, 1)
      assert.equal(snap.breakthrough.success, 1)
    } else {
      assert.equal(snap.xp, 1700)
      assert.equal(snap.realm.name, '炼气期')
      assert.equal(snap.breakthrough.fails, 1)
      assert.equal(snap.breakthrough.success, 0)
      assert.equal(snap.breakthrough.ready, false)
    }
    const persisted = JSON.parse(fs.readFileSync(saveFile, 'utf8'))
    assert.equal(persisted.breakthrough.attempts, 1)
    assert.equal(persisted.xp, snap.xp)
  } finally {
    for (const c of cleanups) { try { await c() } catch {} }
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('host：upgrade 路由花可用修为升级地点/天赋、只进加成修为、不扣境界修为与日历基础；余额不足返回 400', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xsyx-host-up-'))
  const saveFile = path.join(dir, 'save.json')
  const now = Date.now()
  fs.writeFileSync(saveFile, JSON.stringify({
    version: 3,
    createdAt: now - 100000,
    lastTickAt: now,
    running: false,
    setup: { name: '经营道友', locationId: 'tingyu', talentId: 'fangu', at: now - 100000, locationLevel: 1, talentLevel: 1 },
    xp: 500,
    wallet: 300,
    idleCarry: 0,
    breakthrough: { fails: 0, attempts: 0, success: 0 },
    totalIdle: 500,
    totalTask: 0,
    totalEvent: 0,
    totalBase: 500,
    totalBonus: 0,
    tasksCompleted: 0,
    eventCount: 0,
    eventSeq: 0,
    missCount: 0,
    daily: { '2026-12-28': { idle: 500, task: 0, event: 0, base: 500, bonus: 0, xp: 500, tasks: 0 } },
    events: [],
    recentTasks: [],
  }), 'utf8')
  const { apply } = await import(indexUrl)
  const { ctx, routes, cleanups } = makeCtx()
  apply(ctx, { saveFile })
  try {
    const stateRoute = routes.find((r) => r.path.endsWith('/state'))
    const actionRoute = routes.find((r) => r.path.endsWith('/action'))
    const before = (await callRoute(stateRoute)).data.snapshot
    assert.equal(before.running, false)
    assert.equal(before.wallet, 300)
    assert.equal(before.xp, 500)
    assert.equal(before.bonusRate, 0)

    // 升级地点：扣 100 可用修为 → 余额 200，地点 +3%，天赋不变
    const upLoc = await callRoute(actionRoute, { action: 'upgrade', kind: 'location' })
    assert.equal(upLoc.status, 200)
    assert.equal(upLoc.data.ok, true)
    let snap = upLoc.data.snapshot
    assert.equal(snap.wallet, 200)
    assert.equal(snap.xp, 500, '升级不扣境界修为')
    assert.equal(snap.setup.location.level, 2)
    assert.equal(snap.setup.location.bonus, 0.03)
    assert.equal(snap.setup.talent.level, 1)
    assert.equal(snap.bonusRate, 0.03)
    assert.ok(Math.abs(snap.perTickTotal - 1.03) < 1e-9)

    // 升级天赋：扣 150 → 余额 50，天赋 +4%
    const upTal = await callRoute(actionRoute, { action: 'upgrade', kind: 'talent' })
    assert.equal(upTal.status, 200)
    snap = upTal.data.snapshot
    assert.equal(snap.wallet, 50)
    assert.equal(snap.setup.talent.level, 2)
    assert.equal(snap.setup.talent.bonus, 0.04)
    assert.equal(snap.bonusRate, 0.07)

    // 余额不足：400，不扣钱不升级
    const poor = await callRoute(actionRoute, { action: 'upgrade', kind: 'location' })
    assert.equal(poor.status, 400)
    assert.equal(poor.data.ok, false)
    assert.match(poor.data.error, /不足/)
    assert.equal(poor.data.snapshot.setup.location.level, 2)
    assert.equal(poor.data.snapshot.wallet, 50)
    // 非法类型：400
    const badKind = await callRoute(actionRoute, { action: 'upgrade', kind: 'nope' })
    assert.equal(badKind.status, 400)
    assert.equal(badKind.data.ok, false)

    const persisted = JSON.parse(fs.readFileSync(saveFile, 'utf8'))
    assert.equal(persisted.version, 3)
    assert.equal(persisted.wallet, 50)
    assert.equal(persisted.xp, 500)
    assert.equal(persisted.setup.locationLevel, 2)
    assert.equal(persisted.setup.talentLevel, 2)
    // 历史基础修为与日历档位不受升级影响
    assert.equal(persisted.totalBase, 500)
    assert.equal(persisted.daily['2026-12-28'].base, 500)

    // 开始修炼：任务中每跳 = 基础 2 × 1.07 = 2.14，加成逐跳进位
    const started = await callRoute(actionRoute, { action: 'start' })
    assert.equal(started.status, 200)
    assert.equal(started.data.snapshot.running, true)
  } finally {
    for (const c of cleanups) { try { await c() } catch {} }
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
