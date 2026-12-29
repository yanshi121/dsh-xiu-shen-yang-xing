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
  UPGRADE_MAX_LEVEL,
  LOCATION_UPGRADE_STEP,
  TALENT_UPGRADE_STEP,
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
  locationBonusAt,
  normalizeState,
  rollLocationId,
  realmOf,
  rollEventReward,
  rollTalentId,
  settleTask,
  spendableOf,
  talentBonusAt,
  tickAccrual,
  upgrade,
  upgradeCost,
} from '../lib/game.js'

const t0 = new Date(2026, 11, 28, 10, 0, 0, 0).getTime()

function seq(...values) {
  let i = 0
  return () => (i < values.length ? values[i++] : 0.5)
}

/** 零加成的开局（听雨洞 + 凡骨）；提交设定即自动开始修炼，方便算整数。 */
function zeroSetup(state, now = t0) {
  const r = completeSetup(state, { name: '测试道友', locationId: 'tingyu', talentId: 'fangu', now })
  assert.equal(r.ok, true)
  assert.equal(state.running, undefined)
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

test('completeSetup：校验道号/地点/天赋，提交成功即自动开始修炼', () => {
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
  assert.deepEqual(state.setup, { name: '青云子', locationId: 'zhuying', talentId: 'guomu', at: t0 + 62000, locationLevel: 1, talentLevel: 1 })
  assert.equal(state.lastTickAt, t0 + 62000)
  // 提交成功（点「开启修行」）即自动开始：没有开关，从设定的这一刻起一直计时，每 5 秒一跳
  assert.equal(state.running, undefined, '没有修炼开关')
  assert.equal(tickAccrual(state, t0 + 62000 + 4999), 0)
  assert.equal(tickAccrual(state, t0 + 62000 + 5000 * 10), 10)
  assert.ok(state.xp > 10, '有天赋/地点加成时 10 跳应多于 10 点修为')
  const xpAfterTen = state.xp
  // 不再有暂停 / 继续按钮：隔一段时间再来结算，照样持续累计
  assert.equal(tickAccrual(state, t0 + 62000 + 5000 * 30), 20)
  assert.ok(state.xp - xpAfterTen >= 20, '开着 Harness 就一直修炼')

  const again = completeSetup(state, { name: '另一个人', locationId: 'tingyu', talentId: 'fangu', now: t0 + 99000 })
  assert.equal(again.ok, false)
  assert.equal(again.error, 'already_setup')
  assert.equal(state.setup.name, '青云子')

  // 12 个字的道号允许
  const s2 = createInitialState(t0)
  const twelve = completeSetup(s2, { name: '一二三四五六七八九十甲乙', locationId: 'tingyu', talentId: 'fangu', now: t0 })
  assert.equal(twelve.ok, true)
})

test('tickAccrual：无加成每 5 秒 +1；任务中基础 ×2；不足一跳不结算', () => {
  const state = zeroSetup(createInitialState(t0))
  assert.equal(tickAccrual(state, t0 + 4999), 0)
  assert.equal(tickAccrual(state, t0 + 5000), 1)
  assert.equal(state.xp, 1)
  assert.equal(state.totalIdle, 1)
  assert.equal(state.totalBase, 1)
  assert.equal(state.totalBonus, 0)
  assert.equal(state.lastTickAt, t0 + 5000)
  assert.deepEqual(state.daily[localDate(t0)], { idle: 1, task: 0, event: 0, base: 1, bonus: 0, xp: 1, tasks: 0 })

  assert.equal(tickAccrual(state, t0 + 15000), 2)
  assert.equal(state.xp, 3)

  assert.equal(tickAccrual(state, t0 + 30000, { taskActive: true }), 3)
  assert.equal(state.xp, 9)
  assert.equal(state.totalBase, 9)
  assert.equal(state.totalBonus, 0)
  assert.equal(state.daily[localDate(t0)].idle, 9)

  assert.equal(tickAccrual(state, t0 + 30000), 0)
  assert.equal(state.xp, 9)
})

test('tickAccrual：天赋/地点加成拆成加成经验，小数进位移保留', () => {
  const state = createInitialState(t0)
  completeSetup(state, { name: '加成人', locationId: 'lingquan', talentId: 'linggen', now: t0 }) // +10% +15% = 25%
  assert.equal(bonusRateOf(state.setup), 0.25)
  assert.equal(tickAccrual(state, t0 + 5000 * 4), 4)
  assert.equal(state.xp, 5)
  assert.equal(state.totalBase, 4)
  assert.equal(state.totalBonus, 1)
  assert.equal(state.totalIdle, 5)
  assert.equal(state.idleCarry, 0)
  assert.deepEqual(state.daily[localDate(t0)], { idle: 5, task: 0, event: 0, base: 4, bonus: 1, xp: 5, tasks: 0 })

  // 任务中：每跳基础 2，25% 加成 → 2 跳 4 基础 + 1 加成
  const before = state.xp
  assert.equal(tickAccrual(state, t0 + 5000 * 6, { taskActive: true }), 2)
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
  assert.equal(ticks, OFFLINE_CAP_MS / TICK_MS) // 5760
  assert.equal(state.xp, REALMS[10].at + 1 + 5760)
  assert.equal(state.totalBase, 5760)
  assert.equal(state.totalBonus, 0)
  assert.equal(state.lastTickAt, later)
  const sum = Object.values(state.daily).reduce((a, d) => a + d.xp, 0)
  assert.equal(sum, 5760)
  const sumBase = Object.values(state.daily).reduce((a, d) => a + d.base, 0)
  assert.equal(sumBase, 5760)

  // 有 15% 加成：5760 跳 = 5760 基础 + 864 加成
  const s2 = createInitialState(t0)
  completeSetup(s2, { name: '加成离线的', locationId: 'yunhai', talentId: 'fangu', now: t0 })
  s2.xp = REALMS[10].at + 1
  tickAccrual(s2, t0 + 48 * 3600 * 1000)
  assert.equal(s2.xp, REALMS[10].at + 1 + 6624)
  assert.equal(s2.totalBase, 5760)
  assert.equal(s2.totalBonus, 864)
})

test('tickAccrual：跨午夜的跳数归到各自日期', () => {
  const base = new Date(2026, 11, 28, 23, 59, 57, 0).getTime()
  const state = zeroSetup(createInitialState(base), base)
  assert.equal(tickAccrual(state, base + 10000), 2)
  assert.equal(state.daily['2026-12-28']?.xp || 0, 0)
  assert.equal(state.daily['2026-12-29'].xp, 2)
  assert.equal(state.daily['2026-12-29'].base, 2)
  assert.equal(state.lastTickAt, base + 10000)
})

test('九层圆满后修为封顶，必须突破才能继续积累', () => {
  const state = zeroSetup(createInitialState(t0))
  state.xp = 1990
  state.lastTickAt = t0
  assert.equal(tickAccrual(state, t0 + 5000 * 20), 20)
  assert.equal(state.xp, 2000)
  assert.equal(state.totalBase, 10)
  assert.equal(state.lastTickAt, t0 + 5000 * 20)
  assert.equal(tickAccrual(state, t0 + 5000 * 30), 10)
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
  assert.equal(realmOf(state.xp).index, 1, '突破成功后境界直接由新修为决定')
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
  tickAccrual(state, t0 + 1234 + 5000 * 5)
  assert.equal(state.xp, before + 5)

  // 满级：不可再突破
  state.xp = MAX_XP
  assert.equal(realmOf(state.xp).maxed, true)
  assert.equal(attemptBreakthrough(state, { rng: () => 0.1 }).error, 'maxed')
})

test('attemptBreakthrough：失败清空本境进度条（回到本境一层、留在本境），下次成功率 +12%，不回冲累计与日历', () => {
  const state = zeroSetup(createInitialState(t0))
  state.xp = 6000 // 筑基期九层圆满（境界 1：2000~6000）
  state.totalBase = 6000
  state.totalBonus = 0
  state.daily[localDate(t0)] = { idle: 6000, task: 0, event: 0, base: 6000, bonus: 0, xp: 6000, tasks: 0 }
  assert.equal(realmOf(state.xp).index, 1)
  const chance = breakthroughChance(state)
  assert.ok(Math.abs(chance - 0.85) < 1e-9)

  const res = attemptBreakthrough(state, { now: t0, rng: () => 0.999 })
  assert.equal(res.ok, true)
  assert.equal(res.success, false)
  assert.equal(res.to, '金丹期')
  assert.equal(res.lost, 3999, '损失的是本境进度条里的全部进度（6000 → 2001）')
  assert.equal(state.xp, 2001, '本境进度清零：起点是开区间，保留 1 点留在筑基期')
  assert.equal(state.peakXp, undefined, '0.6.0 不再保存境界保底')
  assert.equal(state.breakthrough.fails, 1)
  assert.equal(state.breakthrough.attempts, 1)
  assert.equal(state.breakthrough.success, 0)
  // 下一次 +12% 后被上限 0.95 夹住
  assert.equal(res.nextChance, 0.95)
  assert.equal(realmOf(state.xp).index, 1)
  assert.equal(realmOf(state.xp).layer, 1, '回到本境一层')
  assert.equal(realmOf(state.xp).readyBreakthrough, false)
  assert.equal(realmOf(state.xp).toNext, layerThresholds(1)[1] - 1)
  // 失败只清当前进度：累计统计与日历记录不回冲
  assert.equal(state.totalBase, 6000)
  assert.equal(state.totalBonus, 0)
  assert.deepEqual(state.daily[localDate(t0)], { idle: 6000, task: 0, event: 0, base: 6000, bonus: 0, xp: 6000, tasks: 0 })

  // 炼气期失败：进度直接清零（xp 1，仍为炼气期一层）
  const qi = zeroSetup(createInitialState(t0))
  qi.xp = 2000
  const qiFail = attemptBreakthrough(qi, { now: t0, rng: () => 0.999 })
  assert.equal(qiFail.success, false)
  assert.equal(qi.xp, 1)
  assert.equal(realmOf(qi.xp).index, 0)
  assert.equal(realmOf(qi.xp).layer, 1)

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

test('normalizeState：旧存档迁移（重新开局、旧经验记为基础、旧档不再有可用修为余额）与脏数据宽容读取', () => {
  const now = t0
  const empty = normalizeState(null, now)
  assert.equal(empty.version, 6)
  assert.equal(empty.xp, 0)
  assert.equal(empty.peakXp, undefined)
  assert.equal(empty.wallet, undefined)
  assert.equal(empty.running, undefined)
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
  assert.equal(s.version, 6)
  assert.equal(s.setup, null, '旧版没有开局设定 → 需要重新设置')
  assert.equal(s.running, undefined)
  assert.equal(s.xp, 12)
  assert.equal(s.peakXp, undefined, '0.6.0 存档不再带境界保底字段')
  assert.equal(s.wallet, undefined, '不再有独立余额')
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
  assert.equal(badSetup.running, undefined)
  assert.equal(badSetup.peakXp, undefined)
  assert.deepEqual(badSetup.daily['2026-12-28'], { idle: 7, task: 0, event: 0, base: 3, bonus: 4, xp: 7, tasks: 0 })

  // v2 存档完整往返
  const live = zeroSetup(createInitialState(t0))
  tickAccrual(live, t0 + 5000 * 4)
  settleTask(live, { durationMs: 30000, tools: 2, now: t0 + 30000, rng: seq(0.1, 0, 0.5, 0.5), label: '往返' })
  live.idleCarry = 0.4
  const round = normalizeState(JSON.parse(JSON.stringify(live)), t0 + 36000)
  assert.deepEqual(round.setup, live.setup)
  assert.equal(round.running, undefined, '没有修炼开关，读档后照常自动修炼')
  assert.equal(live.running, undefined)
  assert.equal(round.peakXp, undefined, '不再保存境界保底')
  assert.equal(round.wallet, undefined)
  assert.equal(round.setup.locationLevel, 1)
  assert.equal(round.setup.talentLevel, 1)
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

  // 升级只花本层进度条里的修为：花完停在本层起点，层 / 级不变，进度条归零；读档往返不丢
  const spent = zeroSetup(createInitialState(t0))
  spent.xp = 4216 // 筑基期六层：本层起点 3806，本层进度 410
  spent.setup.locationLevel = 4
  assert.equal(upgrade(spent, 'location').ok, true)
  assert.equal(spent.xp, 3806)
  const round2 = normalizeState(JSON.parse(JSON.stringify(spent)), t0 + 1000)
  assert.equal(round2.xp, 3806)
  assert.equal(round2.peakXp, undefined)
  const snap2 = buildSnapshot(round2, { now: t0 + 2000 })
  assert.equal(snap2.realm.index, 1)
  assert.equal(snap2.realm.layer, 6)
  assert.equal(snap2.realm.level, 15)
  assert.equal(snap2.realm.progress, 0)

  // 0.5.0 的 v5 存档带 peakXp：读档时把误花到本层起点以下的那段进度补回 peakXp，进度条与当前层重新对齐
  const legacy = normalizeState({ version: 5, xp: 3214, peakXp: 3867, daily: {} }, now)
  assert.equal(legacy.xp, 3867, 'v5 存档按 peakXp 退回多花的修为')
  assert.equal(legacy.peakXp, undefined, '迁移后不再保留 peakXp')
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
  assert.equal(snap.running, undefined)
  assert.equal(snap.wallet, undefined)
  assert.equal(snap.spendable, 0)

  completeSetup(state, { name: '面板测试', locationId: 'lingquan', talentId: 'linggen', now: t0 })
  assert.equal(buildSnapshot(state, { now: t0 }).running, undefined, '没有修炼开关')
  state.xp = 2000
  state.totalBase = 2000
  state.daily[localDate(t0)] = { idle: 2000, task: 0, event: 0, base: 2000, bonus: 0, xp: 2000, tasks: 0 }
  snap = buildSnapshot(state, { now: t0, activeTasks: 0 })
  assert.equal(snap.setup.done, true)
  assert.equal(snap.running, undefined)
  assert.equal(snap.setup.name, '面板测试')
  assert.equal(snap.setup.location.name, '灵泉谷')
  assert.equal(snap.setup.talent.name, '小有灵根')
  assert.equal(snap.setup.bonusRate, 0.25)
  assert.deepEqual(snap.setup.breakdown, { location: 0.1, talent: 0.15 })
  assert.equal(snap.setup.location.level, 1)
  assert.equal(snap.setup.location.baseBonus, 0.1)
  assert.equal(snap.setup.location.nextBonus, 0.13)
  assert.equal(snap.setup.location.upgradeCost, 100)
  assert.equal(snap.setup.location.maxLevel, UPGRADE_MAX_LEVEL)
  assert.equal(snap.setup.talent.level, 1)
  assert.equal(snap.setup.talent.nextBonus, 0.19)
  assert.equal(snap.setup.talent.upgradeCost, 150)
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
  assert.equal(snap.spendable, 306, '九层圆满时本层进度 = 2000 − 本层起点 1694 = 306，可支配只算本层进度')
  assert.equal(snap.setup.location.canUpgrade, true)
  assert.equal(snap.setup.talent.canUpgrade, true)
  assert.equal(snap.today.base, 2000)
  assert.equal(snap.today.xp, 2000)
  assert.equal(snap.consts.tickMs, 5000)
  assert.equal(snap.consts.triggerChance, 0.7)
  assert.equal(snap.consts.pity, 3)
  assert.equal(snap.consts.taskXpMax, 400)
  assert.equal(snap.consts.layers, 9)
  assert.equal(snap.consts.realms, 12)
  assert.equal(snap.consts.maxLevel, 108)
  assert.equal(snap.consts.realmBase, 2000)
  assert.equal(snap.consts.breakthroughBase, 0.9)
  assert.equal(snap.consts.upgradeMaxLevel, UPGRADE_MAX_LEVEL)
  assert.equal(snap.consts.locationUpgradeStep, LOCATION_UPGRADE_STEP)
  assert.equal(snap.consts.talentUpgradeStep, TALENT_UPGRADE_STEP)
  assert.ok(Array.isArray(snap.pendingEvents))
  assert.ok(Array.isArray(snap.events))
  assert.ok(Array.isArray(snap.recentTasks))
  assert.equal(snap.calendar.days[snap.calendar.days.length - 1].date, '2026-12-28')

  const active = buildSnapshot(state, { now: t0, activeTasks: 3 })
  assert.equal(active.perTick, 2)
  assert.equal(active.perTickTotal, 2.5)
  assert.equal(active.activeTasks, 3)
})

test('地点随机抽取：均匀覆盖 4 个地点，异常随机数不越界', () => {
  assert.equal(rollLocationId(() => 0), 'tingyu')
  assert.equal(rollLocationId(() => 0.249), 'tingyu')
  assert.equal(rollLocationId(() => 0.25), 'zhuying')
  assert.equal(rollLocationId(() => 0.5), 'lingquan')
  assert.equal(rollLocationId(() => 0.75), 'yunhai')
  assert.equal(rollLocationId(() => 0.999999), 'yunhai')
  assert.equal(rollLocationId(() => 1), 'yunhai')
  assert.equal(rollLocationId(() => -3), 'tingyu')
  assert.equal(rollLocationId(() => NaN), 'tingyu')
  assert.deepEqual(LOCATIONS.map((l) => l.id), ['tingyu', 'zhuying', 'lingquan', 'yunhai'])
})

test('没有修炼开关：设定提交即自动修炼，任务照常结算历练与奇遇', () => {
  const fresh = createInitialState(t0)
  assert.equal(tickAccrual(fresh, t0 + 5000 * 50), 0, '没设定好之前不修炼')
  assert.equal(fresh.xp, 0)
  assert.equal(settleTask(fresh, { durationMs: 60000, tools: 3, now: t0 + 1000, rng: seq(0.1, 0, 0.5, 0.5) }).skipped, 'setup_required')

  const state = zeroSetup(createInitialState(t0))
  // 设定后不用点任何按钮：过 100 秒、1 小时都照样累计（不再有暂停 / 继续）
  assert.equal(tickAccrual(state, t0 + 5000 * 100), 100)
  assert.equal(state.xp, 100)
  assert.equal(tickAccrual(state, t0 + 5000 * 200), 100)
  assert.equal(state.xp, 200)
  assert.equal(state.running, undefined)

  const settled = settleTask(state, { durationMs: 60000, tools: 3, now: t0 + 5000 * 200 + 5000, rng: seq(0.1, 0, 0.5, 0.5) })
  assert.equal(settled.skipped, undefined)
  assert.equal(settled.task.xp, 38)
  assert.ok(settled.event, '任务完成照常触发奇遇')
  assert.equal(state.tasksCompleted, 1)
  assert.equal(state.wallet, undefined, '不再有独立钱包')
})

test('upgrade：只花当前小境界进度条里的修为；扣多少进度条退多少，花完停在本层起点，不掉层不掉级；累计与日历不变；不足、满级、未知类型、未开局均拒绝', () => {
  const fresh = createInitialState(t0)
  assert.equal(upgrade(fresh, 'location').error, 'setup_required')
  const state = zeroSetup(createInitialState(t0))
  tickAccrual(state, t0 + 5000 * 100) // 100 跳 → xp 100
  assert.equal(state.xp, 100)
  assert.equal(spendableOf(state.xp), 100, '炼气期一层，本层进度 100 都可花')
  assert.equal(upgrade(state, 'nope').error, 'kind_invalid')

  // 地点 Lv1→Lv2 花 100：本层进度 100 刚好够 → xp 回到本层起点 0；层 / 级不变；累计与日历不变；加成 +3%
  const up = upgrade(state, 'location')
  assert.deepEqual(up, { ok: true, kind: 'location', level: 2, cost: 100 })
  assert.equal(state.xp, 0, '升级扣本层进度条修为')
  assert.equal(realmOf(state.xp).level, 1, '花光本层进度也还在 Lv.1')
  assert.equal(realmOf(state.xp).layer, 1)
  assert.equal(buildSnapshot(state, { now: t0 }).realm.progress, 0, '进度条回到本层起点')
  assert.equal(state.totalBase, 100, '累计基础修为是已入账统计，不因消耗回退')
  assert.equal(state.daily[localDate(t0)].base, 100, '日历记录不因消耗回退')
  assert.equal(state.setup.locationLevel, 2)
  assert.equal(bonusRateOf(state.setup), 0.03)
  assert.equal(locationBonusAt('tingyu', 2), 0.03)
  assert.equal(talentBonusAt('fangu', 2), 0.04)

  // 本层进度不够
  const poor = upgrade(state, 'location')
  assert.equal(poor.ok, false)
  assert.equal(poor.error, 'insufficient')
  assert.equal(poor.cost, 160)
  assert.equal(poor.spendable, 0)
  assert.match(poor.message, /本层进度修为不足，还差 160/)
  assert.equal(state.setup.locationLevel, 2)
  // 天赋 Lv1→Lv2 花 150：炼气期四层（起点 479）攒到 629 → 本层进度 150 → 够升；花完回到 479，仍在四层
  state.xp = 629
  assert.equal(spendableOf(state.xp), 150)
  assert.deepEqual(upgrade(state, 'talent'), { ok: true, kind: 'talent', level: 2, cost: 150 })
  assert.equal(state.xp, 479)
  assert.equal(realmOf(state.xp).layer, 4)
  assert.equal(bonusRateOf(state.setup), 0.03 + 0.04)
  // 满级
  state.setup.locationLevel = UPGRADE_MAX_LEVEL
  state.xp = 999999
  const maxed = upgrade(state, 'location')
  assert.equal(maxed.error, 'max_level')
  assert.equal(state.setup.locationLevel, UPGRADE_MAX_LEVEL)
  assert.equal(state.xp, 999999, '满级失败不扣修为')
  assert.equal(locationBonusAt('yunhai', UPGRADE_MAX_LEVEL), Number((0.15 + 9 * LOCATION_UPGRADE_STEP).toFixed(4)))

  // 口径：修为 2,591（筑基期二层，本层起点 2,278）→ 本层进度条只有 313。地点 Lv.5→6 要 655：
  // 本层进度不够 655 → 按钮置灰、不能升，也不会扣修为。可支配的只是本层进度条的 313，不是总修为 2,591。
  const high = zeroSetup(createInitialState(t0))
  high.xp = 2591
  high.setup.locationLevel = 5
  const beforeUp = buildSnapshot(high, { now: t0 })
  assert.equal(beforeUp.realm.name, '筑基期')
  assert.equal(beforeUp.realm.layer, 2)
  assert.equal(beforeUp.realm.level, 11)
  assert.equal(beforeUp.realm.layerProgressXp, 313)
  assert.equal(beforeUp.spendable, 313, '可支配 = 本层进度条的 313')
  assert.equal(beforeUp.setup.location.upgradeCost, 655)
  assert.equal(beforeUp.setup.location.canUpgrade, false, '本层进度 313 不够 655，按钮置灰')
  const refused = upgrade(high, 'location')
  assert.equal(refused.ok, false)
  assert.equal(refused.error, 'insufficient')
  assert.equal(refused.spendable, 313)
  assert.match(refused.message, /本层进度修为不足，还差 342/)
  assert.equal(high.xp, 2591, '不够不能升，不扣修为')
  assert.equal(high.setup.locationLevel, 5)

  // 攒到筑基期六层（起点 3,806）本层进度 410 ≥ 410 → 地点 Lv4→5 可升；
  // 花完回到本层起点 3,806，仍在筑基期六层 Lv.15，进度条归零但不掉级、不掉层。
  high.xp = 4216
  high.setup.locationLevel = 4
  const mid = buildSnapshot(high, { now: t0 })
  assert.equal(mid.realm.layer, 6)
  assert.equal(mid.realm.level, 15)
  assert.equal(mid.spendable, 410)
  assert.equal(mid.setup.location.upgradeCost, 410)
  assert.equal(mid.setup.location.canUpgrade, true)
  assert.equal(upgrade(high, 'location').ok, true)
  assert.equal(high.xp, 3806, '扣 410，回到本层起点')
  const afterUp = buildSnapshot(high, { now: t0 })
  assert.equal(afterUp.realm.index, 1, '花掉修为不会掉境')
  assert.equal(afterUp.realm.layer, 6, '也不会掉层')
  assert.equal(afterUp.realm.level, 15, 'Lv. 不变')
  assert.equal(afterUp.realm.progress, 0, '进度条在本层起点归零，与层对齐')
  assert.equal(afterUp.realm.layerProgressXp, 0)
  assert.equal(afterUp.spendable, 0)
  assert.equal(afterUp.setup.location.canUpgrade, false)
  // 继续涨修为：数字与进度条同步上涨，不会出现「数字在涨、条一直是空」
  high.xp = 3906
  const growing = buildSnapshot(high, { now: t0 })
  assert.equal(growing.realm.layer, 6, '仍在六层')
  assert.equal(growing.realm.layerProgressXp, 100)
  assert.ok(growing.realm.progress > 0, '本层进度条随修为回涨')
  assert.equal(growing.spendable, 100)
  // 跨到下一层：到 4,292 进七层，从该层起点重新计进度
  high.xp = 4292
  const refilled = buildSnapshot(high, { now: t0 })
  assert.equal(refilled.realm.layer, 7)
  assert.equal(refilled.realm.progress, 0, '刚跨进七层，从该层起点开始')
  // 可支配额度 = 当前小境界进度条里的修为（xp − 本层起点）
  assert.equal(spendableOf(0), 0)
  assert.equal(spendableOf(138), 138)
  assert.equal(spendableOf(139), 0, '升到二层，本层进度从 0 起算')
  assert.equal(spendableOf(500), 21, '炼气期四层：500 − 479')
  assert.equal(spendableOf(1999), 305, '炼气期九层：1999 − 1694')
  assert.equal(spendableOf(2000), 306, '九层圆满仍属炼气期，本层起点 1694')
  assert.equal(spendableOf(2001), 1, '突破后筑基期一层，从 2001 起算')
  assert.equal(spendableOf(2278), 0, '筑基期二层起点')
  assert.equal(spendableOf(2591), 313, '筑基期二层：2591 − 2278')
  assert.equal(spendableOf(2597), 0, '筑基期三层起点')
  assert.equal(spendableOf(MAX_XP), MAX_XP - REALMS[11].at - layerThresholds(11)[8], '满级时本层进度条里剩下的修为')
})

test('瓶颈期把修为花掉：境界保底不掉，但突破要等修为补满圆满线', () => {
  const state = zeroSetup(createInitialState(t0))
  state.xp = 2000 // 炼气期九层圆满
  assert.equal(upgrade(state, 'location').ok, true)
  assert.equal(state.xp, 1900)
  let snap = buildSnapshot(state, { now: t0 })
  assert.equal(snap.realm.name, '炼气期')
  assert.equal(snap.realm.layer, 9, '仍在九层，不掉级')
  assert.equal(snap.realm.readyBreakthrough, false, '修为未补满，暂时不能突破')
  assert.equal(snap.breakthrough.ready, false)
  assert.equal(snap.realm.toNext, 100)
  assert.equal(attemptBreakthrough(state, { now: t0, rng: () => 0.1 }).error, 'not_ready')
  // 补满到 2000 后瓶颈重新打开，可正常突破
  tickAccrual(state, t0 + 5000 * 100)
  assert.equal(state.xp, 2000)
  snap = buildSnapshot(state, { now: t0 })
  assert.equal(snap.breakthrough.ready, true)
  assert.equal(attemptBreakthrough(state, { now: t0, rng: () => 0.1 }).ok, true)
})

test('升级带来的收益全部进入加成修为：日历颜色仍只按基础修为计算', () => {
  const state = zeroSetup(createInitialState(t0))
  state.xp = 579 // 炼气期四层（起点 479），本层进度刚好 100
  assert.equal(upgrade(state, 'location').ok, true)
  assert.equal(state.xp, 479, '升级扣 100 本层进度修为，回到本层起点')
  state.setup.talentLevel = 2 // +4% 天赋
  // 现在加成 3% + 4% = 7%：10 跳 → 基础 10，加成 0.7 → 0（进位保留）
  state.xp = 0
  state.totalBase = 0
  state.totalBonus = 0
  state.daily[localDate(t0)] = { idle: 0, task: 0, event: 0, base: 0, bonus: 0, xp: 0, tasks: 0 }
  tickAccrual(state, t0 + 5000 * 10)
  assert.equal(state.totalBase, 10)
  assert.equal(state.totalBonus, 0)
  assert.ok(Math.abs(state.idleCarry - 0.7) < 1e-9, '10 跳 × 0.07 的加成进位约 0.7')
  tickAccrual(state, t0 + 5000 * 20) // 再 10 跳：+1 加成
  assert.equal(state.totalBase, 20)
  assert.equal(state.totalBonus, 1)
  // 只靠加成不可能让日历变色：某天只有加成时 base 为 0
  const cal = calendarData({ '2026-12-28': { idle: 5, base: 0, bonus: 50, xp: 50, tasks: 0 } }, t0)
  const day = cal.days.find((d) => d.date === '2026-12-28')
  assert.equal(day.base, 0)
  assert.equal(day.bonus, 50)
  assert.equal(day.level, 0)
})
