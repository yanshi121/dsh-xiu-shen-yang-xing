import test from 'node:test'
import assert from 'node:assert/strict'
import {
  REALMS,
  EVENT_POOL,
  TICK_MS,
  OFFLINE_CAP_MS,
  LAYERS_PER_REALM,
  MAX_LEVEL,
  MAX_XP,
  LOCATIONS,
  TALENTS,
  ackEvent,
  attemptBreakthrough,
  bonusRateOf,
  breakthroughChance,
  buildSnapshot,
  calendarData,
  completeSetup,
  computeEventRange,
  computeStreaks,
  computeTaskXp,
  createInitialState,
  layerThresholds,
  localDate,
  normalizeState,
  realmOf,
  rollEventReward,
  rollTalentId,
  settleTask,
  tickAccrual,
} from '../lib/game.js'

const t0 = new Date(2026, 11, 28, 10, 0, 0, 0).getTime()

function seq(...values) {
  let i = 0
  return () => (i < values.length ? values[i++] : 0.5)
}

/** 零加成的开局（听雨洞 + 凡骨），方便算整数。 */
function zeroSetup(state, now = t0) {
  const r = completeSetup(state, { name: '测试道友', locationId: 'tingyu', talentId: 'fangu', now })
  assert.equal(r.ok, true)
  return state
}

test('境界体系：12 境 × 9 层 = 108 级，满级修为 8,190,000', () => {
  assert.equal(REALMS.length, 12)
  assert.equal(LAYERS_PER_REALM, 9)
  assert.equal(MAX_LEVEL, 108)
  assert.equal(MAX_XP, 8190000)
  assert.equal(REALMS[0].name, '炼气期')
  assert.equal(REALMS[0].at, 0)
  assert.equal(REALMS[0].total, 2000)
  assert.equal(REALMS[11].at, 4094000)
  assert.equal(REALMS[11].endAt, 8190000)
  for (let i = 0; i < REALMS.length; i++) {
    const r = realmOf(REALMS[i].at + 1)
    assert.equal(r.index, i)
    assert.equal(r.layer, 1)
    assert.equal(r.level, i * 9 + 1)
    const thr = layerThresholds(i)
    assert.equal(thr.length, 10)
    assert.equal(thr[0], 0)
    assert.equal(thr[9], REALMS[i].total)
    for (let k = 1; k < thr.length; k++) assert.ok(thr[k] > thr[k - 1], '层位阈值必须递增')
  }
})

test('realmOf：层内升层、九层圆满停在本境、满级封顶', () => {
  const thr = layerThresholds(0)
  assert.deepEqual(thr, [0, 139, 299, 479, 681, 903, 1146, 1410, 1694, 2000])

  const r0 = realmOf(0)
  assert.equal(r0.index, 0)
  assert.equal(r0.name, '炼气期')
  assert.equal(r0.layer, 1)
  assert.equal(r0.fullName, '炼气期一层')
  assert.equal(r0.level, 1)
  assert.equal(r0.next.kind, 'layer')
  assert.equal(r0.next.name, '炼气期二层')
  assert.equal(r0.toNext, 139)
  assert.equal(r0.progress, 0)
  assert.equal(r0.readyBreakthrough, false)

  const r1 = realmOf(139)
  assert.equal(r1.layer, 2)
  assert.equal(r1.level, 2)
  assert.equal(r1.toNext, 299 - 139)
  assert.equal(r1.maxed, false)

  // 刚好停在 2000：属于炼气期九层圆满，尚未进入筑基期
  const top0 = realmOf(2000)
  assert.equal(top0.index, 0)
  assert.equal(top0.layer, 9)
  assert.equal(top0.level, 9)
  assert.equal(top0.progress, 1)
  assert.equal(top0.readyBreakthrough, true)
  assert.equal(top0.next.kind, 'breakthrough')
  assert.equal(top0.next.name, '筑基期')
  assert.equal(top0.toNext, 0)

  // 跨过 1 点修为后才算筑基期一层
  const b1 = realmOf(2001)
  assert.equal(b1.index, 1)
  assert.equal(b1.name, '筑基期')
  assert.equal(b1.layer, 1)
  assert.equal(b1.level, 10)
  assert.equal(b1.progress, 1 / layerThresholds(1)[1])

  const max = realmOf(MAX_XP)
  assert.equal(max.index, 11)
  assert.equal(max.layer, 9)
  assert.equal(max.level, 108)
  assert.equal(max.maxed, true)
  assert.equal(max.readyBreakthrough, false)
  assert.equal(max.next, null)
  assert.equal(max.progress, 1)
  assert.equal(realmOf(999999999).index, 11)
  assert.equal(realmOf(-5).index, 0)
})

test('computeEventRange：按文档公式计算，并做夹取', () => {
  const r = computeEventRange({ realmIndex: 1, durationMs: 30000, tools: 4, luck: 1 })
  assert.equal(r.base, 23) // 10 + 5 + 8
  assert.equal(r.realmMul, 1.35)
  assert.equal(r.lo, 22) // round(23*1.35*0.7)
  assert.equal(r.hi, 47) // round(23*1.35*1.5)
  assert.ok(r.hi > r.lo)

  const min = computeEventRange({ realmIndex: 0, durationMs: 0, tools: 0, luck: 0.01 })
  assert.equal(min.base, 10)
  assert.equal(min.realmMul, 1)
  assert.equal(min.luck, 0.85)
  assert.deepEqual([min.lo, min.hi], [6, 13])

  const max = computeEventRange({ realmIndex: 99, durationMs: 1e9, tools: 5000, luck: 99 })
  assert.equal(max.base, 710)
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
  assert.deepEqual(computeTaskXp({ durationMs: 30000, tools: 4 }), { base: 17, xp: 34 })
  assert.deepEqual(computeTaskXp({ durationMs: 60000, tools: 3 }), { base: 19, xp: 38 })
  assert.deepEqual(computeTaskXp({ durationMs: 1e9, tools: 1000 }), { base: 400, xp: 800 })
  const neg = computeTaskXp({ durationMs: -1000, tools: -5 })
  assert.ok(neg.base >= 5 && neg.xp === neg.base * 2)
})

test('天赋随机：按权重抽取，地点/天赋加成可叠加', () => {
  assert.equal(rollTalentId(() => 0), 'fangu')
  assert.equal(rollTalentId(() => 0.19), 'fangu')
  assert.equal(rollTalentId(() => 0.2), 'qinneng')
  assert.equal(rollTalentId(() => 0.44), 'qinneng')
  assert.equal(rollTalentId(() => 0.45), 'linggen')
  assert.equal(rollTalentId(() => 0.69), 'linggen')
  assert.equal(rollTalentId(() => 0.7), 'guomu')
  assert.equal(rollTalentId(() => 0.85), 'guomu')
  assert.equal(rollTalentId(() => 0.86), 'bingxin')
  assert.equal(rollTalentId(() => 0.95), 'bingxin')
  assert.equal(rollTalentId(() => 0.96), 'daoti')
  assert.equal(rollTalentId(() => 0.999999), 'daoti')
  assert.equal(rollTalentId(() => NaN), 'fangu')

  assert.equal(TALENTS.reduce((a, t) => a + t.weight, 0), 100)
  assert.ok(LOCATIONS.every((l) => l.bonus >= 0 && l.bonus <= 0.5))
  assert.equal(bonusRateOf(null), 0)
  assert.equal(bonusRateOf({ locationId: 'tingyu', talentId: 'fangu' }), 0)
  assert.equal(bonusRateOf({ locationId: 'lingquan', talentId: 'linggen' }), 0.25)
  assert.equal(bonusRateOf({ locationId: 'yunhai', talentId: 'daoti' }), 0.55)
  assert.equal(bonusRateOf({ locationId: 'nope', talentId: 'nope' }), 0)
})

test('completeSetup：校验道号/地点/天赋，完成后才开始修炼', () => {
  const state = createInitialState(t0)
  // 未设定前：不修炼，tick 只对齐时间
  assert.equal(tickAccrual(state, t0 + 60000), 0)
  assert.equal(state.xp, 0)
  assert.equal(state.lastTickAt, t0 + 60000)
  assert.equal(state.setup, null)

  const badName = completeSetup(state, { name: '   ', locationId: 'tingyu', talentId: 'fangu', now: t0 + 61000 })
  assert.equal(badName.ok, false)
  assert.equal(badName.error, 'name_invalid')
  const tooLong = completeSetup(state, { name: '一二三四五六七八九十甲乙丙', locationId: 'tingyu', talentId: 'fangu', now: t0 + 61000 })
  assert.equal(tooLong.ok, false)
  assert.equal(tooLong.error, 'name_invalid')
  const badLoc = completeSetup(state, { name: '青云子', locationId: 'nope', talentId: 'fangu', now: t0 + 61000 })
  assert.equal(badLoc.ok, false)
  assert.equal(badLoc.error, 'location_invalid')
  const badTal = completeSetup(state, { name: '青云子', locationId: 'tingyu', talentId: 'nope', now: t0 + 61000 })
  assert.equal(badTal.ok, false)
  assert.equal(badTal.error, 'talent_invalid')
  assert.equal(state.setup, null)

  const ok = completeSetup(state, { name: '  青云\t子 ', locationId: 'zhuying', talentId: 'guomu', now: t0 + 62000 })
  assert.equal(ok.ok, true)
  assert.deepEqual(state.setup, { name: '青云子', locationId: 'zhuying', talentId: 'guomu', at: t0 + 62000 })
  assert.equal(state.lastTickAt, t0 + 62000)
  assert.equal(tickAccrual(state, t0 + 62000 + 3000 * 10), 10)
  assert.ok(state.xp > 10, '有天赋/地点加成时 10 跳应多于 10 点修为')

  const again = completeSetup(state, { name: '另一个人', locationId: 'tingyu', talentId: 'fangu', now: t0 + 99000 })
  assert.equal(again.ok, false)
  assert.equal(again.error, 'already_setup')
  assert.equal(state.setup.name, '青云子')

  // 12 个字的道号允许
  const s2 = createInitialState(t0)
  const twelve = completeSetup(s2, { name: '一二三四五六七八九十甲乙', locationId: 'tingyu', talentId: 'fangu', now: t0 })
  assert.equal(twelve.ok, true)
})

test('tickAccrual：无加成每 3 秒 +1；任务中基础 ×2；不足一跳不结算', () => {
  const state = zeroSetup(createInitialState(t0))
  assert.equal(tickAccrual(state, t0 + 2999), 0)
  assert.equal(tickAccrual(state, t0 + 3000), 1)
  assert.equal(state.xp, 1)
  assert.equal(state.totalIdle, 1)
  assert.equal(state.totalBase, 1)
  assert.equal(state.totalBonus, 0)
  assert.equal(state.lastTickAt, t0 + 3000)
  assert.deepEqual(state.daily[localDate(t0)], { idle: 1, task: 0, event: 0, base: 1, bonus: 0, xp: 1, tasks: 0 })

  assert.equal(tickAccrual(state, t0 + 9000), 2)
  assert.equal(state.xp, 3)

  assert.equal(tickAccrual(state, t0 + 18000, { taskActive: true }), 3)
  assert.equal(state.xp, 9)
  assert.equal(state.totalBase, 9)
  assert.equal(state.totalBonus, 0)
  assert.equal(state.daily[localDate(t0)].idle, 9)

  assert.equal(tickAccrual(state, t0 + 18000), 0)
  assert.equal(state.xp, 9)
})

test('tickAccrual：天赋/地点加成拆成加成经验，小数进位移保留', () => {
  const state = createInitialState(t0)
  completeSetup(state, { name: '加成人', locationId: 'lingquan', talentId: 'linggen', now: t0 }) // +10% +15% = 25%
  assert.equal(bonusRateOf(state.setup), 0.25)
  assert.equal(tickAccrual(state, t0 + 3000 * 4), 4)
  assert.equal(state.xp, 5)
  assert.equal(state.totalBase, 4)
  assert.equal(state.totalBonus, 1)
  assert.equal(state.totalIdle, 5)
  assert.equal(state.idleCarry, 0)
  assert.deepEqual(state.daily[localDate(t0)], { idle: 5, task: 0, event: 0, base: 4, bonus: 1, xp: 5, tasks: 0 })

  // 任务中：每跳基础 2，25% 加成 → 2 跳 4 基础 + 1 加成
  const before = state.xp
  assert.equal(tickAccrual(state, t0 + 3000 * 6, { taskActive: true }), 2)
  assert.equal(state.xp - before, 5)
  assert.equal(state.totalBase, 8)
  assert.equal(state.totalBonus, 2)
})

test('tickAccrual：离线最多补 8 小时，并记到各自日期', () => {
  const state = zeroSetup(createInitialState(t0))
  // 放到天仙境（第 11 境）内，避免 8 小时补到 2000 修为就被炼气期圆满封顶
  state.xp = REALMS[10].at + 1
  state.totalBase = 0
  const later = t0 + 48 * 3600 * 1000
  const ticks = tickAccrual(state, later)
  assert.equal(ticks, OFFLINE_CAP_MS / TICK_MS) // 9600
  assert.equal(state.xp, REALMS[10].at + 1 + 9600)
  assert.equal(state.totalBase, 9600)
  assert.equal(state.totalBonus, 0)
  assert.equal(state.lastTickAt, later)
  const sum = Object.values(state.daily).reduce((a, d) => a + d.xp, 0)
  assert.equal(sum, 9600)
  const sumBase = Object.values(state.daily).reduce((a, d) => a + d.base, 0)
  assert.equal(sumBase, 9600)

  // 有 15% 加成：9600 跳 = 9600 基础 + 1440 加成
  const s2 = createInitialState(t0)
  completeSetup(s2, { name: '加成离线的', locationId: 'yunhai', talentId: 'fangu', now: t0 })
  s2.xp = REALMS[10].at + 1
  tickAccrual(s2, t0 + 48 * 3600 * 1000)
  assert.equal(s2.xp, REALMS[10].at + 1 + 11040)
  assert.equal(s2.totalBase, 9600)
  assert.equal(s2.totalBonus, 1440)
})

test('tickAccrual：跨午夜的跳数归到各自日期', () => {
  const base = new Date(2026, 11, 28, 23, 59, 57, 0).getTime()
  const state = zeroSetup(createInitialState(base), base)
  assert.equal(tickAccrual(state, base + 6000), 2)
  assert.equal(state.daily['2026-12-28']?.xp || 0, 0)
  assert.equal(state.daily['2026-12-29'].xp, 2)
  assert.equal(state.daily['2026-12-29'].base, 2)
  assert.equal(state.lastTickAt, base + 6000)
})

test('九层圆满后修为封顶，必须突破才能继续积累', () => {
  const state = zeroSetup(createInitialState(t0))
  state.xp = 1990
  state.lastTickAt = t0
  assert.equal(tickAccrual(state, t0 + 3000 * 20), 20)
  assert.equal(state.xp, 2000)
  assert.equal(state.totalBase, 10)
  assert.equal(state.lastTickAt, t0 + 3000 * 20)
  assert.equal(tickAccrual(state, t0 + 3000 * 30), 10)
  assert.equal(state.xp, 2000, '未突破前不应越过炼气期终点')
  assert.equal(realmOf(state.xp).readyBreakthrough, true)
  assert.equal(realmOf(state.xp).index, 0)
})

test('attemptBreakthrough：成功进入下一境；未圆满/已满级/未开局均拒绝', () => {
  const fresh = createInitialState(t0)
  assert.equal(attemptBreakthrough(fresh, { rng: () => 0.1 }).ok, false)
  assert.equal(attemptBreakthrough(fresh, { rng: () => 0.1 }).error, 'setup_required')

  const state = zeroSetup(createInitialState(t0))
  state.xp = 1999
  assert.equal(attemptBreakthrough(state, { rng: () => 0.1 }).error, 'not_ready')
  state.xp = 2000
  assert.equal(realmOf(state.xp).readyBreakthrough, true)
  assert.equal(breakthroughChance(state), 0.9)

  const res = attemptBreakthrough(state, { now: t0 + 1234, rng: () => 0.5 })
  assert.equal(res.ok, true)
  assert.equal(res.success, true)
  assert.equal(res.to, '筑基期')
  assert.equal(state.xp, 2001)
  assert.equal(state.breakthrough.attempts, 1)
  assert.equal(state.breakthrough.success, 1)
  assert.equal(state.breakthrough.fails, 0)
  assert.equal(state.lastBreakthrough.success, true)
  const r = realmOf(state.xp)
  assert.equal(r.index, 1)
  assert.equal(r.layer, 1)
  assert.equal(r.level, 10)
  // 进入筑基期后继续修炼
  const before = state.xp
  tickAccrual(state, t0 + 1234 + 3000 * 5)
  assert.equal(state.xp, before + 5)

  // 满级：不可再突破
  state.xp = MAX_XP
  assert.equal(realmOf(state.xp).maxed, true)
  assert.equal(attemptBreakthrough(state, { rng: () => 0.1 }).error, 'maxed')
})

test('attemptBreakthrough：失败损失当前境界 15% 修为，下次成功率 +12%', () => {
  const state = zeroSetup(createInitialState(t0))
  state.xp = 6000 // 筑基期九层圆满（境界 1：2000~6000）
  assert.equal(realmOf(state.xp).index, 1)
  const chance = breakthroughChance(state)
  assert.ok(Math.abs(chance - 0.85) < 1e-9)

  const res = attemptBreakthrough(state, { now: t0, rng: () => 0.999 })
  assert.equal(res.ok, true)
  assert.equal(res.success, false)
  assert.equal(res.to, '金丹期')
  assert.equal(state.xp, 2000 + Math.floor(4000 * 0.85))
  assert.equal(state.breakthrough.fails, 1)
  assert.equal(state.breakthrough.attempts, 1)
  assert.equal(state.breakthrough.success, 0)
  // 下一次 +12% 后被上限 0.95 夹住
  assert.equal(res.nextChance, 0.95)
  assert.equal(realmOf(state.xp).index, 1)
  assert.equal(realmOf(state.xp).readyBreakthrough, false)
  assert.equal(realmOf(state.xp).toNext, 6000 - 5400)

  // 再次修到圆满后，下一次成功率提高
  state.xp = 6000
  const res2 = attemptBreakthrough(state, { now: t0, rng: () => 0.9 })
  // 成功率 0.95 > 0.9 → 成功；失败次数清零
  assert.equal(res2.success, true)
  assert.equal(state.breakthrough.fails, 0)
  assert.equal(realmOf(state.xp).index, 2)

  // 高境界基础成功率下降，且被 0.95 夹住
  const high = zeroSetup(createInitialState(t0))
  high.xp = REALMS[10].endAt
  assert.equal(realmOf(high.xp).index, 10)
  assert.ok(Math.abs(breakthroughChance(high) - 0.4) < 1e-9)
  high.breakthrough.fails = 10
  assert.equal(breakthroughChance(high), 0.95)
})

test('settleTask：任务×2（零加成）、奇遇动态区间、基础与加成入账', () => {
  const state = zeroSetup(createInitialState(t0))
  state.xp = 100
  state.totalIdle = 100
  state.totalBase = 100
  state.daily[localDate(t0)] = { idle: 100, task: 0, event: 0, base: 100, bonus: 0, xp: 100, tasks: 0 }

  // rng：触发 0.1(<0.7) → 模板 0(灵鱼咬钩) → 机缘 0.5 → 区间内 0.5
  const now = t0 + 60000
  const result = settleTask(state, { durationMs: 60000, tools: 3, now, rng: seq(0.1, 0, 0.5, 0.5), label: '写测试' })

  assert.equal(result.task.base, 19)
  assert.equal(result.task.bonus, 19) // 任务双倍的部分计入加成经验
  assert.equal(result.task.xp, 38)
  assert.equal(result.task.label, '写测试')
  assert.equal(result.task.tools, 3)
  assert.equal(result.task.durationMs, 60000)

  const ev = result.event
  assert.ok(ev)
  assert.equal(ev.title, '灵鱼咬钩')
  assert.equal(ev.glyph, '鱼')
  assert.equal(ev.source, '写测试')
  assert.equal(ev.seen, false)
  // 任务结算后修为 138（炼气期，序号 0）：B=10+10+6=26，M=1，K=1.10 → C=28.6
  assert.equal(ev.lo, 20)
  assert.equal(ev.hi, 43)
  assert.equal(ev.reward, 32)
  assert.equal(ev.bonus, 0)
  assert.equal(ev.xp, 32)
  assert.equal(ev.luck, 1.1)
  assert.equal(ev.realmIndex, 0)

  assert.equal(state.xp, 170)
  assert.equal(state.tasksCompleted, 1)
  assert.equal(state.eventCount, 1)
  assert.equal(state.missCount, 0)
  assert.equal(state.totalBase, 151)
  assert.equal(state.totalBonus, 19)
  assert.equal(state.totalTask, 38)
  assert.equal(state.totalEvent, 32)
  const day = state.daily[localDate(now)]
  assert.deepEqual(day, { idle: 100, task: 38, event: 32, base: 151, bonus: 19, xp: 170, tasks: 1 })
  assert.equal(state.recentTasks.length, 1)
  assert.equal(state.events.length, 1)
})

test('settleTask：天赋/地点加成同时作用于任务与奇遇，且与双倍分离', () => {
  // 云海崖 +15% + 天生道体 +40% = 55%
  const state = createInitialState(t0)
  completeSetup(state, { name: '天选', locationId: 'yunhai', talentId: 'daoti', now: t0 })
  state.xp = 100
  state.totalIdle = 100
  state.totalBase = 100
  state.daily[localDate(t0)] = { idle: 100, task: 0, event: 0, base: 100, bonus: 0, xp: 100, tasks: 0 }

  const now = t0 + 60000
  const r = settleTask(state, { durationMs: 60000, tools: 3, now, rng: seq(0.1, 0, 0.5, 0.5) })
  // 任务：19 × 2 × 1.55 = 58.9 → 59；基础 19，加成 40
  assert.equal(r.task.base, 19)
  assert.equal(r.task.bonus, 40)
  assert.equal(r.task.xp, 59)
  // 奇遇基础取值仍为 32；32 × 1.55 = 49.6 → 50；基础 32，加成 18
  assert.equal(r.event.reward, 32)
  assert.equal(r.event.bonus, 18)
  assert.equal(r.event.xp, 50)
  assert.equal(r.event.lo, 20)
  assert.equal(r.event.hi, 43)

  assert.equal(state.xp, 209)
  assert.equal(state.totalBase, 151)
  assert.equal(state.totalBonus, 58)
  assert.equal(state.totalTask, 59)
  assert.equal(state.totalEvent, 50)
  assert.deepEqual(state.daily[localDate(now)], { idle: 100, task: 59, event: 50, base: 151, bonus: 58, xp: 209, tasks: 1 })
  assert.deepEqual(state.recentTasks[0].bonus, 40)
})

test('settleTask：未完成开局不结算；未触发时 missCount 累加、连续 3 次后第 4 次必出', () => {
  const fresh = createInitialState(t0)
  const skipped = settleTask(fresh, { durationMs: 12000, tools: 1, now: t0, rng: seq(0.1, 0, 0.5, 0.5) })
  assert.equal(skipped.skipped, 'setup_required')
  assert.equal(skipped.task, null)
  assert.equal(skipped.event, null)
  assert.equal(fresh.tasksCompleted, 0)
  assert.equal(fresh.xp, 0)

  const state = zeroSetup(createInitialState(t0))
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

test('settleTask：区间内不同随机数都落在 [lo, hi]；瓶颈期修为浪费但记录仍完整', () => {
  for (const roll of [0, 0.25, 0.5, 0.75, 0.999999]) {
    const state = zeroSetup(createInitialState(t0))
    const r = settleTask(state, { durationMs: 45000, tools: 6, now: t0, rng: seq(0, 0.3, 0.7, roll) })
    const ev = r.event
    assert.ok(Number.isInteger(ev.reward))
    assert.ok(ev.reward >= ev.lo && ev.reward <= ev.hi)
    assert.equal(state.xp, r.task.xp + ev.xp)
  }

  const capped = zeroSetup(createInitialState(t0))
  capped.xp = 2000
  const r = settleTask(capped, { durationMs: 60000, tools: 3, now: t0 + 60000, rng: seq(0.99) })
  assert.equal(capped.xp, 2000)
  assert.equal(r.task.xp, 0)
  assert.equal(r.task.base, 0)
  assert.equal(r.task.bonus, 0)
  assert.equal(capped.tasksCompleted, 1)
  assert.equal(capped.daily[localDate(t0 + 60000)].tasks, 1)
})

test('ackEvent：标记已读、未知 id 返回 false；快照只把未读计入待收', () => {
  const state = zeroSetup(createInitialState(t0))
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
  assert.equal(snap.perTickTotal, 2)
  assert.equal(snap.activeTasks, 2)
  assert.equal(snap.events.length, 2)
})

test('calendarData：只按基础修为着色，加成再高也不改变颜色档位', () => {
  const now = new Date(2026, 11, 28, 12, 0, 0, 0).getTime() // 2026-12-28 周一
  const daily = {
    '2026-12-28': { idle: 900, task: 100, event: 0, base: 100, bonus: 900, xp: 1000, tasks: 1 },
    '2026-12-27': { idle: 50, task: 0, event: 0, base: 50, bonus: 0, xp: 50, tasks: 0 },
    '2026-12-26': { idle: 10, task: 0, event: 0, base: 10, bonus: 1000, xp: 1010, tasks: 0 },
    '2026-12-24': { idle: 4, task: 0, event: 0, base: 4, bonus: 0, xp: 4, tasks: 0 },
    '2026-12-20': { idle: 0, task: 0, event: 0, base: 0, bonus: 500, xp: 500, tasks: 0 },
    '2025-12-01': { idle: 200, task: 0, event: 0, base: 200, bonus: 0, xp: 200, tasks: 0 },
  }
  const cal = calendarData(daily, now)
  assert.equal(cal.today, '2026-12-28')
  assert.equal(cal.days.length, 365)
  assert.equal(cal.days[0].date, '2025-12-29')
  assert.equal(cal.weeks, 53)
  assert.equal(cal.maxBase, 100)

  const byDate = Object.fromEntries(cal.days.map((d) => [d.date, d]))
  assert.equal(byDate['2026-12-28'].level, 4)
  assert.equal(byDate['2026-12-27'].level, 2) // 50/100 = 0.5
  assert.equal(byDate['2026-12-26'].level, 1, '加成 1000 不应把它抬成深色')
  assert.equal(byDate['2026-12-24'].level, 1)
  assert.equal(byDate['2026-12-20'].level, 0, '只有加成、没有基础经验 → 不著色')
  assert.equal(byDate['2026-12-25'].level, 0)
  assert.equal(byDate['2026-12-28'].idle, 900)
  assert.equal(byDate['2026-12-28'].tasks, 1)
  assert.equal(byDate['2026-12-26'].xp, 1010)
  assert.equal(byDate['2026-12-26'].bonus, 1000)

  assert.deepEqual(cal.streak, { current: 3, best: 3 })
  assert.deepEqual(cal.year, { year: 2026, base: 164, bonus: 2400, xp: 2564, activeDays: 5 })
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

test('normalizeState：0.1.0 旧存档迁移（重新开局、旧经验记为基础）与脏数据宽容读取', () => {
  const now = t0
  const empty = normalizeState(null, now)
  assert.equal(empty.version, 2)
  assert.equal(empty.xp, 0)
  assert.equal(empty.setup, null)
  assert.equal(empty.lastTickAt, now)
  assert.deepEqual(empty.breakthrough, { fails: 0, attempts: 0, success: 0 })

  const s = normalizeState({
    version: 1,
    xp: '12.9',
    lastTickAt: t0 + 999999999,
    daily: {
      '2026-12-28': { idle: 2, task: 3, event: 1, xp: 999, tasks: 2 },
      bad: { xp: 5 },
    },
    events: [
      { id: 'e1', at: t0, title: '测试', reward: 7.8, lo: 3, hi: 9, seen: 0 },
      { title: '没有 id' },
      null,
    ],
    recentTasks: [{ id: 't1', xp: 10, base: 5 }, 'junk'],
    missCount: -4,
  }, now)
  assert.equal(s.version, 2)
  assert.equal(s.setup, null, '旧版没有开局设定 → 需要重新设置')
  assert.equal(s.xp, 12)
  assert.equal(s.lastTickAt, now)
  assert.deepEqual(s.daily['2026-12-28'], { idle: 2, task: 3, event: 1, base: 6, bonus: 0, xp: 6, tasks: 2 })
  assert.equal(s.daily.bad, undefined)
  assert.equal(s.events.length, 1)
  assert.equal(s.events[0].reward, 7)
  assert.equal(s.events[0].bonus, 0)
  assert.equal(s.events[0].xp, 7)
  assert.equal(s.events[0].seen, false)
  assert.equal(s.recentTasks.length, 1)
  assert.deepEqual({ base: s.recentTasks[0].base, bonus: s.recentTasks[0].bonus, xp: s.recentTasks[0].xp }, { base: 5, bonus: 5, xp: 10 })
  assert.equal(s.missCount, 0)
  assert.equal(s.totalBase, 0)
  assert.equal(s.totalBonus, 0)

  // 不完整的 setup / 越界数字
  const badSetup = normalizeState({ setup: { name: '', locationId: 'tingyu', talentId: 'fangu' }, xp: 999999999, daily: { '2026-12-28': { base: 3, bonus: 4, idle: 7 } } }, now)
  assert.equal(badSetup.setup, null)
  assert.equal(badSetup.xp, MAX_XP)
  assert.deepEqual(badSetup.daily['2026-12-28'], { idle: 7, task: 0, event: 0, base: 3, bonus: 4, xp: 7, tasks: 0 })

  // v2 存档完整往返
  const live = zeroSetup(createInitialState(t0))
  tickAccrual(live, t0 + 3000 * 8)
  settleTask(live, { durationMs: 30000, tools: 2, now: t0 + 30000, rng: seq(0.1, 0, 0.5, 0.5), label: '往返' })
  live.idleCarry = 0.4
  const round = normalizeState(JSON.parse(JSON.stringify(live)), t0 + 36000)
  assert.deepEqual(round.setup, live.setup)
  assert.equal(round.xp, live.xp)
  assert.equal(round.totalBase, live.totalBase)
  assert.equal(round.totalBonus, live.totalBonus)
  assert.equal(round.idleCarry, 0.4)
  assert.equal(round.daily[localDate(t0)].xp, live.daily[localDate(t0)].xp)
  assert.equal(round.daily[localDate(t0)].base, live.daily[localDate(t0)].base)
  assert.equal(round.daily[localDate(t0)].bonus, live.daily[localDate(t0)].bonus)
  assert.equal(round.events.length, 1)
  assert.equal(round.events[0].xp, live.events[0].xp)
  assert.equal(round.events[0].bonus, live.events[0].bonus)
  assert.equal(round.recentTasks[0].bonus, live.recentTasks[0].bonus)
})

test('buildSnapshot：开局信息、等级/突破信息、统计字段与常量完整', () => {
  const state = createInitialState(t0)
  let snap = buildSnapshot(state, { now: t0, activeTasks: 0 })
  assert.equal(snap.setup.done, false)
  assert.equal(snap.setup.bonusRate, 0)
  assert.equal(snap.options.locations.length, LOCATIONS.length)
  assert.equal(snap.options.talents.length, TALENTS.length)
  assert.equal(snap.totals.xp, 0)
  assert.equal(snap.breakthrough.ready, false)

  completeSetup(state, { name: '面板测试', locationId: 'lingquan', talentId: 'linggen', now: t0 })
  state.xp = 2000
  state.totalBase = 2000
  state.daily[localDate(t0)] = { idle: 2000, task: 0, event: 0, base: 2000, bonus: 0, xp: 2000, tasks: 0 }
  snap = buildSnapshot(state, { now: t0, activeTasks: 0 })
  assert.equal(snap.setup.done, true)
  assert.equal(snap.setup.name, '面板测试')
  assert.equal(snap.setup.location.name, '灵泉谷')
  assert.equal(snap.setup.talent.name, '小有灵根')
  assert.equal(snap.setup.bonusRate, 0.25)
  assert.deepEqual(snap.setup.breakdown, { location: 0.1, talent: 0.15 })
  assert.equal(snap.realm.name, '炼气期')
  assert.equal(snap.realm.layer, 9)
  assert.equal(snap.realm.level, 9)
  assert.equal(snap.realm.readyBreakthrough, true)
  assert.equal(snap.breakthrough.ready, true)
  assert.equal(snap.breakthrough.nextName, '筑基期')
  assert.ok(Math.abs(snap.breakthrough.chance - 0.9) < 1e-9)
  assert.equal(snap.perTick, 1)
  assert.equal(snap.perTickTotal, 1.25)
  assert.equal(snap.bonusRate, 0.25)
  assert.equal(snap.totals.base, 2000)
  assert.equal(snap.totals.bonus, 0)
  assert.equal(snap.today.base, 2000)
  assert.equal(snap.today.xp, 2000)
  assert.equal(snap.consts.tickMs, 3000)
  assert.equal(snap.consts.triggerChance, 0.7)
  assert.equal(snap.consts.pity, 3)
  assert.equal(snap.consts.taskXpMax, 400)
  assert.equal(snap.consts.layers, 9)
  assert.equal(snap.consts.realms, 12)
  assert.equal(snap.consts.maxLevel, 108)
  assert.equal(snap.consts.realmBase, 2000)
  assert.equal(snap.consts.breakthroughBase, 0.9)
  assert.ok(Array.isArray(snap.pendingEvents))
  assert.ok(Array.isArray(snap.events))
  assert.ok(Array.isArray(snap.recentTasks))
  assert.equal(snap.calendar.days[snap.calendar.days.length - 1].date, '2026-12-28')

  const active = buildSnapshot(state, { now: t0, activeTasks: 3 })
  assert.equal(active.perTick, 2)
  assert.equal(active.perTickTotal, 2.5)
  assert.equal(active.activeTasks, 3)
})
