/**
 * 《修身养性》核心规则（纯函数 + 可注入 RNG，不依赖 DSH / 文件系统）。
 * 宿主 index.js 负责 IO、计时器和会话事件；本文件只做数值与状态推进。
 */

export const TICK_MS = 3000
export const TICK_XP = 1
export const OFFLINE_CAP_MS = 8 * 60 * 60 * 1000

export const EVENT_TRIGGER_CHANCE = 0.7
export const EVENT_PITY = 3
export const EVENT_BASE = 10
export const REALM_FACTOR = 0.35
export const LUCK_MIN = 0.85
export const LUCK_MAX = 1.35
export const EVENT_SPREAD_LO = 0.7
export const EVENT_SPREAD_HI = 1.5
export const TASK_XP_MIN = 5
export const TASK_XP_MAX = 400
export const MAX_EVENTS = 200
export const MAX_RECENT_TASKS = 12

/** 境界表：at 为进入该境界所需的累计修为。 */
export const REALMS = [
  { name: '凡人', at: 0 },
  { name: '炼气期', at: 60 },
  { name: '筑基期', at: 180 },
  { name: '金丹期', at: 420 },
  { name: '元婴期', at: 800 },
  { name: '化神期', at: 1400 },
  { name: '炼虚期', at: 2300 },
  { name: '合体期', at: 3600 },
  { name: '大乘期', at: 5500 },
  { name: '渡劫期', at: 8000 },
  { name: '散仙', at: 11500 },
  { name: '逍遥境', at: 16000 },
]

/** 奇遇模板。luck 是该类奇遇自带的「机缘系数」区间。 */
export const EVENT_POOL = [
  { key: 'koi', glyph: '鱼', title: '灵鱼咬钩', text: '水面忽然咕嘟一声，一尾金鳞灵鱼跃出水面，吐给你一口精纯灵气。', luck: [0.95, 1.25] },
  { key: 'cat', glyph: '猫', title: '狸奴同修', text: '一只橘猫踱到蒲团边，揣起手陪你打坐。心静了，修为自然就来了。', luck: [0.85, 1.05] },
  { key: 'tea', glyph: '茶', title: '偷得半盏茶', text: '茶凉了半截，念头却清明起来——原来摸鱼也讲究火候。', luck: [0.9, 1.15] },
  { key: 'daze', glyph: '眠', title: '一梦顿悟', text: '打了个盹，梦里有人敲了三下木鱼。醒来时，丹田暖融融的。', luck: [1.05, 1.35] },
  { key: 'crane', glyph: '鹤', title: '仙鹤衔书', text: '一只白鹤掠过窗外，丢下一枚玉简。上面只写了四个字：继续摸鱼。', luck: [0.9, 1.2] },
  { key: 'rain', glyph: '雨', title: '听雨入定', text: '雨打芭蕉，噼里啪啦。你数到第七声，忽然物我两忘。', luck: [0.95, 1.2] },
  { key: 'spring', glyph: '泉', title: '灵泉涌动', text: '洞府角落的泉眼咕嘟嘟冒泡，灵气像不要钱似的往外涌。', luck: [1.0, 1.3] },
  { key: 'moon', glyph: '月', title: '对月吐纳', text: '月光正好落在眉心。你深吸一口气，感觉能再多摸三天鱼。', luck: [0.9, 1.15] },
  { key: 'bamboo', glyph: '竹', title: '竹影扫阶', text: '风过竹林，影子在石阶上写了半卷心法。你顺手记下了。', luck: [0.85, 1.1] },
  { key: 'senior', glyph: '遇', title: '前辈路过', text: '一位不知名的前辈飘过，丢下一句「资质尚可」和一包灵气。', luck: [1.05, 1.35] },
  { key: 'lazy', glyph: '闲', title: '闲鱼翻身', text: '你在蒲团上换了个更舒服的姿势。姿势对了，周天就通了。', luck: [0.85, 1.1] },
  { key: 'wind', glyph: '风', title: '清风自来', text: '清风穿堂而过，带走杂念，捎来一缕山间的灵气。', luck: [0.9, 1.15] },
]

export const CONSTS = {
  tickMs: TICK_MS,
  tickXp: TICK_XP,
  offlineCapMs: OFFLINE_CAP_MS,
  triggerChance: EVENT_TRIGGER_CHANCE,
  pity: EVENT_PITY,
  eventBase: EVENT_BASE,
  realmFactor: REALM_FACTOR,
  luckMin: LUCK_MIN,
  luckMax: LUCK_MAX,
  spreadLo: EVENT_SPREAD_LO,
  spreadHi: EVENT_SPREAD_HI,
  taskXpMin: TASK_XP_MIN,
  taskXpMax: TASK_XP_MAX,
}

const clamp01 = (v) => {
  const n = Number(v)
  if (!Number.isFinite(n)) return 0
  return Math.min(0.999999999, Math.max(0, n))
}

const toNonNeg = (v) => {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : 0
}

const pad2 = (n) => String(n).padStart(2, '0')

/** 本地时区的 YYYY-MM-DD（日历按用户本地日期归档）。 */
export function localDate(ts) {
  const d = new Date(ts)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function parseKey(key) {
  const [y, m, d] = String(key).split('-').map(Number)
  return new Date(y, m - 1, d, 12, 0, 0, 0)
}

/** 日期键加减天数（用本地正午避开 DST 边界）。 */
export function addDays(key, n) {
  const d = parseKey(key)
  d.setDate(d.getDate() + n)
  return localDate(d.getTime())
}

/** 根据累计修为求境界快照。 */
export function realmOf(xp) {
  const total = Math.max(0, Math.floor(Number(xp) || 0))
  let index = 0
  for (let i = 0; i < REALMS.length; i++) {
    if (total >= REALMS[i].at) index = i
    else break
  }
  const cur = REALMS[index]
  const next = REALMS[index + 1] || null
  const span = next ? next.at - cur.at : 1
  const progress = next ? Math.min(1, Math.max(0, (total - cur.at) / span)) : 1
  return {
    index,
    name: cur.name,
    floor: cur.at,
    next: next ? { name: next.name, at: next.at } : null,
    toNext: next ? Math.max(0, next.at - total) : 0,
    progress,
  }
}

/**
 * 奇遇修为区间。
 * 历练基数 B = 10 + floor(秒/6) + 2×工具调用数
 * 境界倍率 M = 1 + 0.35 × 境界序号
 * 中心值 C = B × M × K（K 为机缘系数，0.85~1.35）
 * 区间 = [round(0.7C), round(1.5C)]，reward 在区间内均匀取整。
 */
export function computeEventRange({ realmIndex = 0, durationMs = 0, tools = 0, luck = 1 } = {}) {
  const seconds = Math.min(1800, Math.max(1, toNonNeg(durationMs) / 1000))
  const toolCount = Math.min(200, Math.max(0, Math.floor(toNonNeg(tools))))
  const realm = Math.min(REALMS.length - 1, Math.max(0, Math.floor(toNonNeg(realmIndex))))
  const k = Math.min(LUCK_MAX, Math.max(LUCK_MIN, Number.isFinite(Number(luck)) ? Number(luck) : 1))
  const base = EVENT_BASE + Math.floor(seconds / 6) + 2 * toolCount
  const realmMul = 1 + REALM_FACTOR * realm
  const center = base * realmMul * k
  const lo = Math.max(1, Math.round(center * EVENT_SPREAD_LO))
  const hi = Math.max(lo + 1, Math.round(center * EVENT_SPREAD_HI))
  return {
    base,
    realmIndex: realm,
    realmMul: Number(realmMul.toFixed(3)),
    luck: k,
    center: Number(center.toFixed(3)),
    lo,
    hi,
  }
}

/** 在 [lo, hi] 内均匀取一个整数。 */
export function rollEventReward(range, rng = Math.random) {
  const lo = Math.max(1, Math.floor(Number(range?.lo) || 1))
  const hi = Math.max(lo, Math.max(lo + 1, Math.floor(Number(range?.hi) || lo)))
  return lo + Math.floor(clamp01(rng()) * (hi - lo + 1))
}

/** 任务完成结算：基数由耗时与工具调用数决定，实际发放 ×2（任务双倍）。 */
export function computeTaskXp({ durationMs = 0, tools = 0 } = {}) {
  const seq = toNonNeg(durationMs) / 1000
  const toolCount = Math.max(0, Math.floor(toNonNeg(tools)))
  const raw = Math.round(8 + seq / 10 + toolCount * 1.5)
  const base = Math.min(TASK_XP_MAX, Math.max(TASK_XP_MIN, raw))
  return { base, xp: base * 2 }
}

export function createInitialState(now = Date.now()) {
  return {
    version: 1,
    createdAt: now,
    lastTickAt: now,
    xp: 0,
    totalIdle: 0,
    totalTask: 0,
    totalEvent: 0,
    tasksCompleted: 0,
    eventCount: 0,
    eventSeq: 0,
    missCount: 0,
    daily: {},
    events: [],
    recentTasks: [],
  }
}

function normalizeEvent(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null
  const reward = Math.floor(toNonNeg(raw.reward))
  const lo = Math.floor(toNonNeg(raw.lo))
  const hi = Math.max(lo, Math.floor(toNonNeg(raw.hi)))
  return {
    id: raw.id,
    at: toNonNeg(raw.at),
    glyph: String(raw.glyph ?? '缘').slice(0, 2),
    title: String(raw.title ?? '奇遇'),
    text: String(raw.text ?? ''),
    reward,
    lo,
    hi: hi || lo,
    base: Math.floor(toNonNeg(raw.base)),
    realmMul: Number(raw.realmMul) || 1,
    luck: Number(raw.luck) || 1,
    realmIndex: Math.floor(toNonNeg(raw.realmIndex)),
    source: String(raw.source ?? '一次用心的任务'),
    seen: Boolean(raw.seen),
  }
}

/** 宽容读取存档：字段缺失或损坏时退回安全默认值。 */
export function normalizeState(raw, now = Date.now()) {
  const base = createInitialState(now)
  if (!raw || typeof raw !== 'object') return base
  const s = { ...base }
  s.createdAt = toNonNeg(raw.createdAt) || now
  s.lastTickAt = toNonNeg(raw.lastTickAt) || now
  if (s.lastTickAt > now) s.lastTickAt = now
  s.xp = Math.floor(toNonNeg(raw.xp))
  s.totalIdle = Math.floor(toNonNeg(raw.totalIdle))
  s.totalTask = Math.floor(toNonNeg(raw.totalTask))
  s.totalEvent = Math.floor(toNonNeg(raw.totalEvent))
  s.tasksCompleted = Math.floor(toNonNeg(raw.tasksCompleted))
  s.eventCount = Math.floor(toNonNeg(raw.eventCount))
  s.eventSeq = Math.floor(toNonNeg(raw.eventSeq))
  s.missCount = Math.floor(toNonNeg(raw.missCount))
  if (raw.daily && typeof raw.daily === 'object') {
    for (const [key, rec] of Object.entries(raw.daily)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !rec || typeof rec !== 'object') continue
      const idle = Math.floor(toNonNeg(rec.idle))
      const task = Math.floor(toNonNeg(rec.task))
      const event = Math.floor(toNonNeg(rec.event))
      s.daily[key] = { idle, task, event, xp: idle + task + event, tasks: Math.floor(toNonNeg(rec.tasks)) }
    }
  }
  if (Array.isArray(raw.events)) {
    s.events = raw.events.map(normalizeEvent).filter(Boolean).slice(0, MAX_EVENTS)
  }
  if (Array.isArray(raw.recentTasks)) {
    s.recentTasks = raw.recentTasks
      .filter((t) => t && typeof t === 'object')
      .map((t) => ({
        id: String(t.id ?? ''),
        at: toNonNeg(t.at),
        xp: Math.floor(toNonNeg(t.xp)),
        base: Math.floor(toNonNeg(t.base)),
        durationMs: Math.floor(toNonNeg(t.durationMs)),
        tools: Math.floor(toNonNeg(t.tools)),
        label: String(t.label ?? '一次用心的任务'),
      }))
      .slice(0, MAX_RECENT_TASKS)
  }
  return s
}

function dayOf(state, key) {
  let d = state.daily[key]
  if (!d) {
    d = { idle: 0, task: 0, event: 0, xp: 0, tasks: 0 }
    state.daily[key] = d
  }
  return d
}

/**
 * 推进打坐收益：把 lastTickAt 到 now 之间每 3 秒记一次修为。
 * 差距超过 8 小时只补最近 8 小时（离线/休眠封顶）。taskActive 时每跳 ×2。
 * 返回本次结算的跳数。
 */
export function tickAccrual(state, now = Date.now(), { taskActive = false } = {}) {
  if (!Number.isFinite(state.lastTickAt)) state.lastTickAt = now
  let anchor = state.lastTickAt
  const elapsed = now - anchor
  if (elapsed < TICK_MS) return 0
  if (elapsed > OFFLINE_CAP_MS) anchor = now - OFFLINE_CAP_MS
  const total = now - anchor
  const ticks = Math.floor(total / TICK_MS)
  if (ticks <= 0) return 0
  const per = TICK_XP * (taskActive ? 2 : 1)
  for (let i = 1; i <= ticks; i++) {
    const key = localDate(anchor + i * TICK_MS)
    const d = dayOf(state, key)
    d.idle += per
    d.xp += per
    state.xp += per
    state.totalIdle += per
  }
  state.lastTickAt = anchor + ticks * TICK_MS
  return ticks
}

/**
 * 任务完成结算。
 * rng 调用顺序固定：触发判定 → 奇遇模板 → 机缘系数 → 区间内取整。
 */
export function settleTask(state, { durationMs = 0, tools = 0, now = Date.now(), rng = Math.random, label = '' } = {}) {
  const task = computeTaskXp({ durationMs, tools })
  const key = localDate(now)
  const d = dayOf(state, key)
  state.xp += task.xp
  state.totalTask += task.xp
  state.tasksCompleted += 1
  d.task += task.xp
  d.xp += task.xp
  d.tasks += 1
  const recent = {
    id: `task-${now}-${state.tasksCompleted}`,
    at: now,
    xp: task.xp,
    base: task.base,
    durationMs: Math.max(0, Math.floor(toNonNeg(durationMs))),
    tools: Math.max(0, Math.floor(toNonNeg(tools))),
    label: String(label || '').trim() || '一次用心的任务',
  }
  state.recentTasks.unshift(recent)
  if (state.recentTasks.length > MAX_RECENT_TASKS) state.recentTasks.length = MAX_RECENT_TASKS

  const forced = state.missCount >= EVENT_PITY
  const roll = clamp01(rng())
  if (!forced && roll >= EVENT_TRIGGER_CHANCE) {
    state.missCount += 1
    return { task: recent, event: null }
  }

  const slot = Math.floor(clamp01(rng()) * EVENT_POOL.length) % EVENT_POOL.length
  const tpl = EVENT_POOL[slot]
  const luckRoll = clamp01(rng())
  const rawLuck = tpl.luck[0] + luckRoll * (tpl.luck[1] - tpl.luck[0])
  const luck = Math.round(Math.min(LUCK_MAX, Math.max(LUCK_MIN, rawLuck)) * 100) / 100
  const range = computeEventRange({
    realmIndex: realmOf(state.xp).index,
    durationMs: recent.durationMs,
    tools: recent.tools,
    luck,
  })
  const reward = rollEventReward(range, rng)

  const evt = {
    id: `evt-${now}-${state.eventSeq}`,
    at: now,
    glyph: tpl.glyph,
    title: tpl.title,
    text: tpl.text,
    reward,
    lo: range.lo,
    hi: range.hi,
    base: range.base,
    realmMul: range.realmMul,
    luck: range.luck,
    realmIndex: range.realmIndex,
    source: recent.label,
    seen: false,
  }
  state.eventSeq += 1
  state.eventCount += 1
  state.missCount = 0
  state.xp += reward
  state.totalEvent += reward
  d.event += reward
  d.xp += reward
  state.events.unshift(evt)
  if (state.events.length > MAX_EVENTS) state.events.length = MAX_EVENTS
  return { task: recent, event: evt }
}

/** 标记奇遇已读（面板里点「收下这份机缘」）。修为在结算时已入账。 */
export function ackEvent(state, id) {
  const evt = state.events.find((e) => e.id === id)
  if (!evt) return false
  evt.seen = true
  return true
}

/** 当前连续修炼天数（今天没修则从昨天回溯）与历史最长连续天数。 */
export function computeStreaks(daily, todayKey) {
  const keys = Object.keys(daily).filter((k) => (daily[k]?.xp || 0) > 0).sort()
  let best = 0
  let run = 0
  let prev = null
  for (const k of keys) {
    run = prev && addDays(prev, 1) === k ? run + 1 : 1
    if (run > best) best = run
    prev = k
  }
  let cursor = null
  if ((daily[todayKey]?.xp || 0) > 0) cursor = todayKey
  else if ((daily[addDays(todayKey, -1)]?.xp || 0) > 0) cursor = addDays(todayKey, -1)
  let current = 0
  while (cursor && (daily[cursor]?.xp || 0) > 0) {
    current += 1
    cursor = addDays(cursor, -1)
  }
  return { current, best }
}

/**
 * 修仙日历：GitHub 贡献图同款（周一开头，53 列 × 7 行，最后一列到本周）。
 * 颜色分 4 档，阈值相对窗口内单日最高修为。
 */
export function calendarData(daily, now = Date.now()) {
  const today = localDate(now)
  const weekdayMon0 = (parseKey(today).getDay() + 6) % 7
  const count = 52 * 7 + weekdayMon0 + 1
  const startKey = addDays(today, -(count - 1))
  const raw = []
  let maxXp = 0
  for (let i = 0; i < count; i++) {
    const key = addDays(startKey, i)
    const rec = daily[key]
    const xp = Math.max(0, Math.floor(rec?.xp || 0))
    if (xp > maxXp) maxXp = xp
    raw.push({
      date: key,
      xp,
      idle: Math.max(0, Math.floor(rec?.idle || 0)),
      task: Math.max(0, Math.floor(rec?.task || 0)),
      event: Math.max(0, Math.floor(rec?.event || 0)),
      tasks: Math.max(0, Math.floor(rec?.tasks || 0)),
    })
  }
  const days = raw.map((d) => {
    let level = 0
    if (d.xp > 0 && maxXp > 0) {
      const ratio = d.xp / maxXp
      level = ratio <= 0.25 ? 1 : ratio <= 0.5 ? 2 : ratio <= 0.75 ? 3 : 4
    }
    return { ...d, level }
  })
  const weeks = Math.ceil(days.length / 7)

  const monthLabels = []
  let lastMonth = null
  for (let col = 0; col < weeks; col++) {
    const slice = days.slice(col * 7, col * 7 + 7)
    const firstOfMonth = slice.find((d) => d.date.endsWith('-01'))
    const month = Number((firstOfMonth || slice[0]).date.slice(5, 7))
    if (month !== lastMonth) {
      monthLabels.push({ col, label: `${month}月` })
      lastMonth = month
    }
  }

  const year = today.slice(0, 4)
  let yearXp = 0
  let activeDays = 0
  for (const [k, rec] of Object.entries(daily)) {
    if (!k.startsWith(`${year}-`)) continue
    const xp = Math.max(0, Math.floor(rec?.xp || 0))
    if (xp > 0) {
      yearXp += xp
      activeDays += 1
    }
  }
  const streak = computeStreaks(daily, today)
  return {
    start: startKey,
    today,
    weeks,
    maxXp,
    days,
    monthLabels,
    rowLabels: ['一', '', '三', '', '五', '', '日'],
    year: { year: Number(year), xp: yearXp, activeDays },
    streak,
  }
}

/** 给面板轮询的快照。 */
export function buildSnapshot(state, { now = Date.now(), activeTasks = 0 } = {}) {
  const realm = realmOf(state.xp)
  const todayKey = localDate(now)
  const todayRaw = state.daily[todayKey]
  const today = todayRaw
    ? { date: todayKey, ...todayRaw }
    : { date: todayKey, idle: 0, task: 0, event: 0, xp: 0, tasks: 0 }
  const cal = calendarData(state.daily, now)
  const pending = state.events.filter((e) => !e.seen).sort((a, b) => a.at - b.at)
  return {
    now,
    xp: state.xp,
    realm,
    tickMs: TICK_MS,
    perTick: TICK_XP * (activeTasks > 0 ? 2 : 1),
    activeTasks,
    today,
    totals: {
      idle: state.totalIdle,
      task: state.totalTask,
      event: state.totalEvent,
      tasks: state.tasksCompleted,
      events: state.eventCount,
      pending: pending.length,
    },
    streak: cal.streak,
    calendar: cal,
    pendingEvents: pending.slice(0, 20),
    events: state.events.slice(0, 40),
    recentTasks: state.recentTasks.slice(0, 8),
    consts: CONSTS,
  }
}
