/**
 * 宿主集成测试：用真实的 index.js 路由处理函数驱动存档读写、任务事件与修炼计时。
 * 0.6.0 口径：没有修炼开关，入道设定提交后自动修炼；升级只花当前小境界进度条里的修为，扣多少条退多少、不掉级不掉层；突破失败清空本境修为进度。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { localDate } from '../lib/game.js'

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

test('host：开局前不修炼、入道设定提交后自动修炼；任务双倍与基础/加成入账、奇遇确认、无修炼开关、存档恢复', async () => {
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
    assert.equal(initial.snapshot.running, undefined, '不再有修炼开关')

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

    // 正常开局：听雨洞 + 凡骨（0 加成）。提交即自动修炼，不需要任何「开始」动作。
    const ok = await callAction({ action: 'setup', name: '测试道友', locationId: 'tingyu', talentId: 'fangu' })
    assert.equal(ok.status, 200)
    assert.equal(ok.data.ok, true)
    assert.equal(ok.data.snapshot.setup.done, true)
    assert.equal(ok.data.snapshot.setup.name, '测试道友')
    assert.equal(ok.data.snapshot.setup.location.name, '听雨洞')
    assert.equal(ok.data.snapshot.setup.talent.name, '凡骨')
    assert.equal(ok.data.snapshot.bonusRate, 0)
    assert.equal(ok.data.snapshot.running, undefined)
    assert.equal(ok.data.snapshot.spendable, 0)
    assert.equal(ok.data.snapshot.wallet, undefined, '不再有独立的可用修为余额')
    // 重复设置被拒绝
    const again = await callAction({ action: 'setup', name: '再来', locationId: 'yunhai', talentId: 'daoti' })
    assert.equal(again.status, 400)

    // 开局后任务进行中：打坐每跳基础 ×2，立即开始累计
    onEvent(session, { type: 'turn/start', seq: 5, data: {} })
    onEvent(session, { type: 'tool/call', seq: 6, data: { name: 'read' } })
    onEvent(session, { type: 'todo/write', seq: 7, data: { todos: [{ content: '写一个测试', status: 'in_progress' }] } })
    await new Promise((r) => setTimeout(r, 3900))
    const running = await callState()
    assert.equal(running.snapshot.running, undefined)
    assert.equal(running.snapshot.activeTasks, 1)
    assert.equal(running.snapshot.perTick, 2)
    assert.ok(running.snapshot.totals.idle >= 2, '设定提交后任务中打坐应有收益')
    assert.equal(running.snapshot.totals.idle % 2, 0)
    assert.equal(running.snapshot.totals.base, running.snapshot.totals.idle)
    assert.equal(running.snapshot.totals.bonus, 0)
    assert.equal(running.snapshot.xp, running.snapshot.totals.xp, '任务尚未结算时，当前修为 = 已入账打坐收益')
    assert.equal(running.snapshot.spendable, running.snapshot.xp, '炼气期一层时本层进度条修为 = 当前修为')
    assert.equal(running.snapshot.wallet, undefined)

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
    assert.equal(saved.version, 6)
    assert.equal(saved.setup.name, '测试道友')
    assert.equal(saved.wallet, undefined)
    assert.equal(saved.running, undefined, '不再写入修炼开关')
    assert.equal(saved.peakXp, undefined, '0.6.0 不再写入境界保底 peakXp')
    assert.equal(saved.setup.locationLevel, 1)
    assert.equal(saved.setup.talentLevel, 1)

    // 旧的开始 / 暂停动作已移除：都不再是合法动作，返回 400
    const oldStart = await callAction({ action: 'start' })
    assert.equal(oldStart.status, 400)
    assert.equal(oldStart.data.ok, false)
    const oldPause = await callAction({ action: 'pause' })
    assert.equal(oldPause.status, 400)
    assert.equal(oldPause.data.ok, false)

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

    // 重启后从存档恢复：设定、修为、任务数都在；已开局的存档读档后自动继续修炼
    const totalXp = snap.xp
    const second = makeCtx()
    apply(second.ctx, { saveFile })
    const restored = await callRoute(second.routes.find((r) => r.path.endsWith('/state')))
    assert.equal(restored.data.snapshot.setup.done, true)
    assert.equal(restored.data.snapshot.setup.name, '测试道友')
    assert.equal(restored.data.snapshot.running, undefined)
    assert.equal(restored.data.snapshot.wallet, undefined)
    assert.equal(typeof restored.data.snapshot.spendable, 'number')
    assert.ok(restored.data.snapshot.xp >= totalXp, '重启后应保留原有修为')
    assert.equal(restored.data.snapshot.totals.tasks, 1)
    for (const c of [...second.cleanups, ...cleanups]) { try { await c() } catch {} }
  } finally {
    for (const c of cleanups) { try { await c() } catch {} }
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('host：九层圆满后可通过突破路由尝试晋级；失败清空本境修为进度且不改累计与日历（成功或失败都落盘、规则一致）', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xsyx-host-bt-'))
  const saveFile = path.join(dir, 'save.json')
  const now = Date.now()
  const todayKey = localDate(now)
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
    daily: { [todayKey]: { idle: 2000, task: 0, event: 0, base: 2000, bonus: 0, xp: 2000, tasks: 0 } },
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
    assert.equal(before.running, undefined)
    assert.equal(before.realm.name, '炼气期')
    assert.equal(before.realm.layer, 9)
    assert.equal(before.breakthrough.ready, true)
    assert.equal(before.breakthrough.nextName, '筑基期')
    assert.equal(before.xp, 2000)
    assert.equal(before.spendable, 306, '炼气期九层圆满：本层进度 2000 − 1694')

    const res = await callRoute(actionRoute, { action: 'breakthrough' })
    assert.equal(res.status, 200)
    assert.equal(res.data.ok, true)
    const result = res.data.result
    const snap = res.data.snapshot
    assert.equal(result.ok, true)
    assert.equal(result.to, '筑基期')
    assert.equal(snap.peakXp, undefined, '不再有境界保底字段')
    assert.equal(snap.realm.index, result.success ? 1 : 0, '境界直接由突破后的修为决定')
    if (result.success) {
      assert.equal(result.lost, 0)
      assert.equal(snap.xp, 2001)
      assert.equal(snap.realm.name, '筑基期')
      assert.equal(snap.realm.layer, 1)
      assert.equal(snap.realm.level, 10)
      assert.equal(snap.breakthrough.attempts, 1)
      assert.equal(snap.breakthrough.success, 1)
    } else {
      assert.equal(result.lost, 1999)
      assert.equal(snap.xp, 1, '失败清空本境修为进度：保留 1 点留在炼气期一层')
      assert.equal(snap.realm.name, '炼气期')
      assert.equal(snap.realm.layer, 1)
      assert.equal(snap.breakthrough.fails, 1)
      assert.equal(snap.breakthrough.success, 0)
      assert.equal(snap.breakthrough.ready, false)
      assert.equal(snap.spendable, 1, '保留的 1 点修为可支配')
    }
    // 累计统计与日历基础/加成都不因突破失败回冲
    assert.equal(snap.totals.base, 2000)
    assert.equal(snap.totals.bonus, 0)
    assert.equal(snap.totals.xp, 2000)
    assert.equal(snap.today.base, 2000)
    assert.equal(snap.today.xp, 2000)
    const persisted = JSON.parse(fs.readFileSync(saveFile, 'utf8'))
    assert.equal(persisted.version, 6)
    assert.equal(persisted.breakthrough.attempts, 1)
    assert.equal(persisted.xp, snap.xp)
    assert.equal(persisted.peakXp, undefined, '不再保存 peakXp')
    assert.equal(persisted.totalBase, 2000)
    const dayKey = Object.keys(persisted.daily)[0]
    assert.equal(dayKey, todayKey)
    assert.equal(persisted.daily[dayKey].base, 2000)
    assert.equal(persisted.daily[dayKey].xp, 2000)
  } finally {
    for (const c of cleanups) { try { await c() } catch {} }
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('host：upgrade 路由只花当前小境界进度条里的修为，扣多少进度条退多少、不掉级不掉层，日历基础不变；本层进度不足返回 400', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xsyx-host-up-'))
  const saveFile = path.join(dir, 'save.json')
  const now = Date.now()
  const todayKey = localDate(now)
  // 0.3.x 旧档：带 wallet（应被忽略）、设过开局。
  // 元婴期九层：本层起点 27,556、终点 30,000（本层进度条跨度 2,444），xp 29,320 → 本层进度 1,764。
  fs.writeFileSync(saveFile, JSON.stringify({
    version: 3,
    createdAt: now - 100000,
    lastTickAt: now,
    running: false,
    setup: { name: '经营道友', locationId: 'tingyu', talentId: 'fangu', at: now - 100000, locationLevel: 1, talentLevel: 1 },
    xp: 29320,
    wallet: 300,
    idleCarry: 0,
    breakthrough: { fails: 0, attempts: 0, success: 0 },
    totalIdle: 29320,
    totalTask: 0,
    totalEvent: 0,
    totalBase: 29320,
    totalBonus: 0,
    tasksCompleted: 0,
    eventCount: 0,
    eventSeq: 0,
    missCount: 0,
    daily: { [todayKey]: { idle: 29320, task: 0, event: 0, base: 29320, bonus: 0, xp: 29320, tasks: 0 } },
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
    assert.equal(before.running, undefined)
    assert.equal(before.realm.name, '元婴期')
    assert.equal(before.realm.layer, 9)
    assert.equal(before.realm.level, 36)
    assert.equal(before.xp, 29320)
    assert.equal(before.spendable, 1764, '可支配 = 本层进度条的 1,764；旧 wallet 300 被忽略，总修为 29,320 不全是可支配')
    assert.equal(before.wallet, undefined)
    assert.equal(before.bonusRate, 0)
    assert.equal(before.setup.location.level, 1)
    assert.equal(before.setup.talent.level, 1)

    // 连续升级（都在同一小境界的进度条内）：地点 Lv1→5（花 100 + 160 + 256 + 410）、天赋 Lv1→4（花 150 + 255 + 433）
    // 共花 1,764，本层进度条 1,764 刚好花完：xp 29,320 → 27,556（本层起点）；加成率 地点 Lv5 = 12%，天赋 Lv4 = 12%，合计 24%
    const steps = [
      ['location', 100, 29220, 2, 1],
      ['talent', 150, 29070, 2, 2],
      ['location', 160, 28910, 3, 2],
      ['talent', 255, 28655, 3, 3],
      ['location', 256, 28399, 4, 3],
      ['talent', 433, 27966, 4, 4],
      ['location', 410, 27556, 5, 4],
    ]
    for (const [kind, cost, expectedXp, locLevel, talLevel] of steps) {
      const res = await callRoute(actionRoute, { action: 'upgrade', kind })
      assert.equal(res.status, 200)
      assert.equal(res.data.ok, true)
      assert.equal(res.data.result.cost, cost)
      const snap = res.data.snapshot
      assert.equal(snap.xp, expectedXp, `升级 ${kind} 花 ${cost} 后扣本层进度条修为`)
      assert.equal(snap.setup.location.level, locLevel)
      assert.equal(snap.setup.talent.level, talLevel)
      assert.equal(snap.realm.name, '元婴期', '花的是本层进度条，不会掉境')
      assert.equal(snap.realm.layer, 9, '也不掉层')
      assert.equal(snap.realm.level, 36)
      // 累计统计与日历不动
      assert.equal(snap.totals.base, 29320)
      assert.equal(snap.totals.bonus, 0)
      assert.equal(snap.today.base, 29320)
      assert.equal(snap.today.xp, 29320)
    }

    let snap = (await callRoute(stateRoute)).data.snapshot
    assert.equal(snap.spendable, 0)
    assert.equal(snap.realm.progress, 0, '本层进度条刚好花完，停在本层起点，进度条归零')
    assert.equal(snap.realm.toNext, 30000 - 27556, '距化神期还差 2,444，要重新攒回来')
    assert.ok(Math.abs(snap.bonusRate - 0.24) < 1e-9)
    assert.ok(Math.abs(snap.setup.location.bonus - 0.12) < 1e-9)
    assert.ok(Math.abs(snap.setup.talent.bonus - 0.12) < 1e-9)
    assert.ok(Math.abs(snap.perTickTotal - 1.24) < 1e-9)

    // 本层进度不足：下一级天赋要 737，本层进度条只剩 0 → 400，不扣修为不升级
    const poor = await callRoute(actionRoute, { action: 'upgrade', kind: 'talent' })
    assert.equal(poor.status, 400)
    assert.equal(poor.data.ok, false)
    assert.match(poor.data.error, /不足/)
    const afterPoor = (await callRoute(stateRoute)).data.snapshot
    assert.equal(afterPoor.xp, 27556)
    assert.equal(afterPoor.setup.talent.level, 4)
    // 非法类型：400
    const badKind = await callRoute(actionRoute, { action: 'upgrade', kind: 'nope' })
    assert.equal(badKind.status, 400)
    assert.equal(badKind.data.ok, false)
    // 旧的开始 / 暂停动作已移除
    assert.equal((await callRoute(actionRoute, { action: 'pause' })).status, 400)
    assert.equal((await callRoute(actionRoute, { action: 'start' })).status, 400)

    const persisted = JSON.parse(fs.readFileSync(saveFile, 'utf8'))
    assert.equal(persisted.version, 6)
    assert.equal(persisted.wallet, undefined)
    assert.equal(persisted.running, undefined)
    assert.equal(persisted.xp, 27556)
    assert.equal(persisted.peakXp, undefined, '不再保存境界保底')
    assert.equal(persisted.setup.locationLevel, 5)
    assert.equal(persisted.setup.talentLevel, 4)
    // 历史基础修为与日历档位不受升级消耗影响
    assert.equal(persisted.totalBase, 29320)
    assert.equal(persisted.daily[todayKey].base, 29320)
    assert.equal(persisted.daily[todayKey].xp, 29320)
  } finally {
    for (const c of cleanups) { try { await c() } catch {} }
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
