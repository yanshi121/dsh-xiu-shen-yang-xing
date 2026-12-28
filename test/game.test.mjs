import test from 'node:test'
import assert from 'node:assert/strict'
import {
  REALMS,
  EVENT_POOL,
  TICK_MS,
  OFFLINE_CAP_MS,
  ackEvent,
  buildSnapshot,
  calendarData,
  computeEventRange,
  computeStreaks,
  computeTaskXp,
  createInitialState,
  localDate,
  normalizeState,
  realmOf,
  rollEventReward,
  settleTask,
  tickAccrual,
} from '../lib/game.js'

const t0 = new Date(2026, 11, 28, 10, 0, 0, 0).getTime()

function seq(...values) {
  let i = 0
  return () => (i < values.length ? values[i++] : 0.5)
}

test('realmOf：境界阈值、进度与封顶', () => {
  const r0 = realmOf(0)
  assert.equal(r0.index, 0)
  assert.equal(r0.name, '凡人')
  assert.equal(r0.next.name, '炼气期')
  assert.equal(r0.toNext, 60)
  assert.equal(r0.progress, 0)

  const r1 = realmOf(60)
  assert.equal(r1.index, 1)
  assert.equal(r1.name, '炼气期')
  assert.equal(r1.progress, 0)
  assert.equal(r1.toNext, 120)

  const r2 = realmOf(100)
  assert.equal(r2.index, 1)
  assert.ok(Math.abs(r2.progress - 40 / 120) < 1e-9)
  assert.equal(r2.toNext, 80)

  const top = REALMS[REALMS.length - 1]
  const rTop = realmOf(top.at)
  assert.equal(rTop.index, REALMS.length - 1)
  assert.equal(rTop.name, '逍遥境')
  assert.equal(rTop.next, null)
  assert.equal(rTop.progress, 1)
  assert.equal(realmOf(999999).index, REALMS.length - 1)
  assert.equal(realmOf(-5).index, 0)
})

test('computeEventRange：按文档公式计算，并做夹取', () => {
  const r = computeEventRange({ realmIndex: 1, durationMs: 30000, tools: 4, luck: 1 })
  assert.equal(r.base, 23) // 10 + 5 + 8
  assert.equal(r.realmMul, 1.35)
  assert.equal(r.lo, 22) // round(23*1.35*0.7)=round(21.735)
  assert.equal(r.hi, 47) // round(23*1.35*1.5)=round(46.575)
  assert.ok(r.hi > r.lo)

  const min = computeEventRange({ realmIndex: 0, durationMs: 0, tools: 0, luck: 0.01 })
  assert.equal(min.base, 10) // 秒数夹到 1，floor(1/6)=0
  assert.equal(min.realmMul, 1)
  assert.equal(min.luck, 0.85)
  assert.deepEqual([min.lo, min.hi], [6, 13])

  const max = computeEventRange({ realmIndex: 99, durationMs: 1e9, tools: 5000, luck: 99 })
  assert.equal(max.base, 710) // 10 + 300 + 400
  assert.equal(max.realmMul, 1 + 0.35 * (REALMS.length - 1))
  assert.equal(max.luck, 1.35)
  for (const l of EVENT_POOL) {
    assert.ok(l.luck[0] >= 0.85 && l.luck[1] <= 1.35, `${l.key} 的机缘系数越界`)
  }
})

test('computeEventRange：动态范围随耗时、工具数、境界单调不减', () => {
  const base = computeEventRange({ realmIndex: 2, durationMs: 10000, tools: 2, luck: 1 })
  const slower = computeEventRange({ realmIndex: 2, durationMs: 60000, tools: 2, luck: 1 })
  const moreTools = computeEventRange({ realmIndex: 2, durationMs: 10000, tools: 8, luck: 1 })
  const higherRealm = computeEventRange({ realmIndex: 5, durationMs: 10000, tools: 2, luck: 1 })
  for (const other of [slower, moreTools, higherRealm]) {
    assert.ok(other.lo >= base.lo)
    assert.ok(other.hi >= base.hi)
    assert.ok(other.hi > other.lo)
  }
})

test('rollEventReward：在 [lo, hi] 内取整，边界与异常 RNG 安全', () => {
  const range = { lo: 12, hi: 30 }
  assert.equal(rollEventReward(range, () => 0), 12)
  assert.equal(rollEventReward(range, () => 0.999999999), 30)
  assert.equal(rollEventReward(range, () => 1), 30)
  assert.equal(rollEventReward(range, () => -3), 12)
  assert.equal(rollEventReward(range, () => NaN), 12)

  // 简单 LCG 模拟随机整数序列
  let seed = 123456789
  const rng = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return seed / 2147483648
  }
  for (let i = 0; i < 500; i++) {
    const v = rollEventReward(range, rng)
    assert.ok(Number.isInteger(v))
    assert.ok(v >= 12 && v <= 30)
  }
})

test('computeTaskXp：任务历练基数与双倍', () => {
  assert.deepEqual(computeTaskXp({ durationMs: 0, tools: 0 }), { base: 8, xp: 16 })
  assert.deepEqual(computeTaskXp({ durationMs: 30000, tools: 4 }), { base: 17, xp: 34 }) // round(8+3+6)
  assert.deepEqual(computeTaskXp({ durationMs: 60000, tools: 3 }), { base: 19, xp: 38 }) // round(8+6+4.5)=19
  const max = computeTaskXp({ durationMs: 1e9, tools: 1000 })
  assert.deepEqual(max, { base: 400, xp: 800 })
  const neg = computeTaskXp({ durationMs: -1000, tools: -5 })
  assert.ok(neg.base >= 5 && neg.xp === neg.base * 2)
})

test('tickAccrual：每 3 秒一跳，任务中 ×2，不足一跳保留进度', () => {
  const state = createInitialState(t0)
  assert.equal(tickAccrual(state, t0 + 2999), 0)
  assert.equal(state.xp, 0)
  assert.equal(state.lastTickAt, t0)

  assert.equal(tickAccrual(state, t0 + 3000), 1)
  assert.equal(state.xp, 1)
  assert.equal(state.totalIdle, 1)
  assert.equal(state.lastTickAt, t0 + 3000)
  assert.equal(state.daily[localDate(t0)].idle, 1)
  assert.equal(state.daily[localDate(t0)].xp, 1)

  assert.equal(tickAccrual(state, t0 + 9000), 2) // 到 6000、9000 两跳
  assert.equal(state.xp, 3)

  assert.equal(tickAccrual(state, t0 + 18000, { taskActive: true }), 3) // 12000/15000/18000 各 +2
  assert.equal(state.xp, 9)
  assert.equal(state.totalIdle, 9)
  assert.equal(state.daily[localDate(t0)].idle, 9)

  // 不倒退、不重复发放
  assert.equal(tickAccrual(state, t0 + 18000), 0)
  assert.equal(tickAccrual(state, t0 + 17500), 0)
  assert.equal(state.xp, 9)
})

test('tickAccrual：离线最多补 8 小时，并记到最后有收益的日期', () => {
  const state = createInitialState(t0)
  const later = t0 + 48 * 3600 * 1000
  const ticks = tickAccrual(state, later)
  assert.equal(ticks, OFFLINE_CAP_MS / TICK_MS) // 9600
  assert.equal(state.xp, 9600)
  assert.equal(state.lastTickAt, later)
  assert.equal(state.xp, 9600)
  const sum = Object.values(state.daily).reduce((a, d) => a + d.xp, 0)
  assert.equal(sum, 9600)
})

test('tickAccrual：跨午夜的跳数归到各自日期', () => {
  const base = new Date(2026, 11, 28, 23, 59, 57, 0).getTime()
  const state = createInitialState(base)
  assert.equal(tickAccrual(state, base + 6000), 2) // 00:00:00 与 00:00:03
  assert.equal(state.daily['2026-12-28']?.xp || 0, 0)
  assert.equal(state.daily['2026-12-29'].xp, 2)
  assert.equal(state.lastTickAt, base + 6000)
})

test('settleTask：任务×2、奇遇触发、动态区间、修为入账与入簿', () => {
  const state = createInitialState(t0)
  state.xp = 100
  state.totalIdle = 100
  state.daily[localDate(t0)] = { idle: 100, task: 0, event: 0, xp: 100, tasks: 0 }

  // rng：触发 0.1(<0.7) → 模板 0(灵鱼咬钩) → 机缘 0.5 → 区间内 0.5
  const result = settleTask(state, { durationMs: 60000, tools: 3, now: t0 + 60000, rng: seq(0.1, 0, 0.5, 0.5), label: '写测试' })

  assert.deepEqual({ base: result.task.base, xp: result.task.xp }, { base: 19, xp: 38 })
  assert.equal(result.task.label, '写测试')
  assert.equal(result.task.tools, 3)
  assert.equal(result.task.durationMs, 60000)

  const ev = result.event
  assert.ok(ev)
  assert.equal(ev.title, '灵鱼咬钩')
  assert.equal(ev.glyph, '鱼')
  assert.equal(ev.source, '写测试')
  assert.equal(ev.seen, false)
  // 结算任务后修为 138（境界序号 1，炼气期）：B=10+10+6=26，M=1.35，K=1.10 → C=38.61
  assert.equal(ev.lo, 27)
  assert.equal(ev.hi, 58)
  assert.equal(ev.reward, 43) // 27 + floor(0.5 * 32)
  assert.equal(ev.luck, 1.1)
  assert.equal(ev.realmIndex, 1)

  assert.equal(state.xp, 100 + 38 + 43)
  assert.equal(state.tasksCompleted, 1)
  assert.equal(state.eventCount, 1)
  assert.equal(state.missCount, 0)
  const day = state.daily[localDate(t0 + 60000)]
  assert.deepEqual(day, { idle: 100, task: 38, event: 43, xp: 181, tasks: 1 })
  assert.equal(state.recentTasks.length, 1)
  assert.equal(state.events.length, 1)
})

test('settleTask：未触发时 missCount 累加；连续 3 次未出后第 4 次必定触发', () => {
  const state = createInitialState(t0)
  for (let i = 1; i <= 3; i++) {
    const r = settleTask(state, { durationMs: 12000, tools: 1, now: t0 + i * 1000, rng: seq(0.99) })
    assert.equal(r.event, null)
    assert.equal(state.missCount, i)
    assert.equal(state.eventCount, 0)
  }
  const forced = settleTask(state, { durationMs: 12000, tools: 1, now: t0 + 4000, rng: seq(0.99, 0.1, 0.5, 0.5) })
  assert.ok(forced.event)
  assert.equal(state.missCount, 0)
  assert.equal(state.eventCount, 1)
  assert.equal(state.events.length, 1)
  assert.equal(forced.event.title, EVENT_POOL[Math.floor(0.1 * EVENT_POOL.length)].title)
  assert.ok(forced.event.reward >= forced.event.lo && forced.event.reward <= forced.event.hi)
})

test('settleTask：区间内不同随机数都落在 [lo, hi]', () => {
  for (const roll of [0, 0.25, 0.5, 0.75, 0.999999]) {
    const state = createInitialState(t0)
    const r = settleTask(state, { durationMs: 45000, tools: 6, now: t0, rng: seq(0, 0.3, 0.7, roll) })
    const ev = r.event
    assert.ok(Number.isInteger(ev.reward))
    assert.ok(ev.reward >= ev.lo && ev.reward <= ev.hi)
    assert.equal(state.xp, r.task.xp + ev.reward)
  }
})

test('ackEvent：标记已读、未知 id 返回 false；快照只把未读计入待收', () => {
  const state = createInitialState(t0)
  const r1 = settleTask(state, { durationMs: 30000, tools: 2, now: t0 + 1, rng: seq(0.1, 0, 0.5, 0.5) })
  const r2 = settleTask(state, { durationMs: 30000, tools: 2, now: t0 + 2, rng: seq(0.1, 1, 0.5, 0.5) })

  let snap = buildSnapshot(state, { now: t0 + 3, activeTasks: 0 })
  assert.equal(snap.totals.pending, 2)
  assert.deepEqual(snap.pendingEvents.map((e) => e.id), [r1.event.id, r2.event.id])
  assert.equal(snap.perTick, 1)

  assert.equal(ackEvent(state, r1.event.id), true)
  assert.equal(ackEvent(state, r1.event.id), true)
  assert.equal(ackEvent(state, 'nope'), false)
  snap = buildSnapshot(state, { now: t0 + 4, activeTasks: 2 })
  assert.equal(snap.totals.pending, 1)
  assert.deepEqual(snap.pendingEvents.map((e) => e.id), [r2.event.id])
  assert.equal(snap.perTick, 2)
  assert.equal(snap.activeTasks, 2)
  assert.equal(snap.events.length, 2)
})

test('calendarData：GitHub 式 53 列窗口、四档着色、连续天数与本年统计', () => {
  const now = new Date(2026, 11, 28, 12, 0, 0, 0).getTime() // 2026-12-28 周一
  const daily = {
    '2026-12-28': { idle: 60, task: 30, event: 10, xp: 100, tasks: 1 },
    '2026-12-27': { idle: 50, task: 0, event: 0, xp: 50, tasks: 0 },
    '2026-12-26': { idle: 10, task: 0, event: 0, xp: 10, tasks: 0 },
    '2026-12-24': { idle: 4, task: 0, event: 0, xp: 4, tasks: 0 },
    '2025-12-01': { idle: 200, task: 0, event: 0, xp: 200, tasks: 0 },
  }
  const cal = calendarData(daily, now)
  assert.equal(cal.today, '2026-12-28')
  assert.equal(cal.days.length, 365)
  assert.equal(cal.days[0].date, '2025-12-29')
  assert.equal(cal.weeks, 53)
  assert.equal(cal.maxXp, 100)

  const byDate = Object.fromEntries(cal.days.map((d) => [d.date, d]))
  assert.equal(byDate['2026-12-28'].level, 4)
  assert.equal(byDate['2026-12-27'].level, 2) // 50/100 = 0.5
  assert.equal(byDate['2026-12-26'].level, 1)
  assert.equal(byDate['2026-12-24'].level, 1)
  assert.equal(byDate['2026-12-25'].level, 0)
  assert.equal(byDate['2026-12-28'].idle, 60)
  assert.equal(byDate['2026-12-28'].tasks, 1)

  assert.deepEqual(cal.streak, { current: 3, best: 3 })
  assert.deepEqual(cal.year, { year: 2026, xp: 164, activeDays: 4 })
  assert.ok(cal.monthLabels.length >= 12)
  assert.equal(cal.monthLabels[0].col, 0)
  for (const m of cal.monthLabels) assert.ok(m.col >= 0 && m.col < cal.weeks)
})

test('computeStreaks：今天没修但昨天修过，连续天数仍保留', () => {
  const daily = {
    '2026-12-25': { xp: 1 },
    '2026-12-26': { xp: 1 },
    '2026-12-27': { xp: 1 },
    '2026-12-20': { xp: 5 },
  }
  assert.deepEqual(computeStreaks(daily, '2026-12-28'), { current: 3, best: 3 })
  assert.deepEqual(computeStreaks(daily, '2026-12-29'), { current: 0, best: 3 })
  assert.deepEqual(computeStreaks({}, '2026-12-29'), { current: 0, best: 0 })
})

test('normalizeState：残缺与脏数据宽容读取', () => {
  const now = t0
  const empty = normalizeState(null, now)
  assert.equal(empty.xp, 0)
  assert.equal(empty.lastTickAt, now)

  const s = normalizeState({
    xp: '12.9',
    lastTickAt: t0 + 999999999, // 未来时间 → 夹回 now
    daily: {
      '2026-12-28': { idle: 2, task: 3, event: 1, xp: 999, tasks: 2 },
      bad: { xp: 5 },
    },
    events: [
      { id: 'e1', at: t0, title: '测试', reward: 7.8, lo: 3, hi: 9, seen: 0 },
      { title: '没有 id' },
      null,
    ],
    recentTasks: [{ id: 't1', xp: 10 }, 'junk'],
    missCount: -4,
  }, now)
  assert.equal(s.xp, 12)
  assert.equal(s.lastTickAt, now)
  assert.deepEqual(s.daily['2026-12-28'], { idle: 2, task: 3, event: 1, xp: 6, tasks: 2 })
  assert.equal(s.daily.bad, undefined)
  assert.equal(s.events.length, 1)
  assert.equal(s.events[0].reward, 7)
  assert.equal(s.events[0].seen, false)
  assert.equal(s.recentTasks.length, 1)
  assert.equal(s.missCount, 0)
})

test('buildSnapshot：字段完整，今日明细与常量对面板可见', () => {
  const state = createInitialState(t0)
  state.xp = 70
  const snap = buildSnapshot(state, { now: t0, activeTasks: 0 })
  assert.equal(snap.xp, 70)
  assert.equal(snap.realm.name, '炼气期')
  assert.equal(snap.today.date, '2026-12-28')
  assert.equal(snap.today.xp, 0)
  assert.equal(snap.totals.tasks, 0)
  assert.equal(snap.consts.tickMs, 3000)
  assert.equal(snap.consts.triggerChance, 0.7)
  assert.equal(snap.consts.pity, 3)
  assert.equal(snap.consts.taskXpMax, 400)
  assert.ok(Array.isArray(snap.pendingEvents))
  assert.ok(Array.isArray(snap.events))
  assert.ok(Array.isArray(snap.recentTasks))
  assert.equal(snap.calendar.days[snap.calendar.days.length - 1].date, '2026-12-28')
})
