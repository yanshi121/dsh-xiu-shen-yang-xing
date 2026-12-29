/**
 * 《修身养性》核心规则（纯函数 + 可注入 RNG，不依赖 DSH / 文件系统）。
 * 宿主 index.js 负责 IO、计时器和会话事件；本文件只做数值与状态推进。
 *
 * 0.5.0 规则要点：
 *  - 开局必须先 completeSetup（道号 / 随机地点 / 随机天赋），未完成前不产生任何修为。
 *  - 没有修炼开关：入道设定提交后，只要 Harness 开着就自动修炼（每 3 秒一跳）；关闭 Harness 即停止，
 *    下次打开从此刻续上（不补算关闭期间的收益）。未完成设定前不计收益。
 *  - 12 重大境界 × 9 层 = 108 级；层内自动升层，九层圆满后必须手动「突破」才能进入下一大境界。
 *    突破失败会清空本大境界的进度条（回到本境起点、保留 1 点修为留在本境），下次成功率 +12%。
 *  - 天赋与修炼地点提供加成，升级消耗的是「当前小境界（层）进度条里已积累的修为」：
 *    扣掉后本层进度条回退，但不会掉层、不会掉境；不够则升不了。不再另设可用修为余额。
 *    每级 +3% 地点 / +4% 天赋，最高 10 级。
 *  - 消耗（升级、突破失败）只改当前进度 xp，不改已入账的累计统计 totalBase/totalBonus 与 daily，
 *    所以修仙日历与修为统计不受影响。每次入账仍拆成「基础修为 base」与「加成修为 bonus」；
 *    修仙日历只按 base 着色，升级带来的额外收益只进 bonus。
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

/* ---------------- 境界 / 等级 ---------------- */

export const REALM_XP_BASE = 2000
export const REALM_GROWTH = 2
export const LAYERS_PER_REALM = 9
export const LAYER_NAMES = ['一', '二', '三', '四', '五', '六', '七', '八', '九']

export const BREAKTHROUGH_BASE = 0.9
export const BREAKTHROUGH_STEP = 0.05
export const BREAKTHROUGH_PITY = 0.12
export const BREAKTHROUGH_LOSS = 0.15
export const BREAKTHROUGH_MIN = 0.25
export const BREAKTHROUGH_MAX = 0.95

/* 洞府经营：花「可用修为」升级地点 / 天赋 */
export const UPGRADE_MAX_LEVEL = 10
export const LOCATION_UPGRADE_STEP = 0.03
export const TALENT_UPGRADE_STEP = 0.04
export const LOCATION_UPGRADE_BASE_COST = 100
export const TALENT_UPGRADE_BASE_COST = 150
export const LOCATION_UPGRADE_GROWTH = 1.6
export const TALENT_UPGRADE_GROWTH = 1.7

const REALM_NAMES = ['炼气期', '筑基期', '金丹期', '元婴期', '化神期', '炼虚期', '合体期', '大乘期', '渡劫期', '地仙境', '天仙境', '混元境']

/** 层内 9 步的权重：越往后越慢。 */
const LAYER_WEIGHTS = [1, 1.15, 1.3, 1.45, 1.6, 1.75, 1.9, 2.05, 2.2]
const LAYER_WEIGHT_SUM = LAYER_WEIGHTS.reduce((a, b) => a + b, 0)

/** 境界表：at 为进入该境界所需的累计修为；total 为该境界从一层到九层圆满所需修为。 */
export const REALMS = (() => {
  let acc = 0
  return REALM_NAMES.map((name, index) => {
    const total = REALM_XP_BASE * Math.pow(REALM_GROWTH, index)
    const at = acc
    acc += total
    return { index, name, at, total, endAt: acc }
  })
})()

/** 全服（单机）满级所需累计修为。 */
export const MAX_XP = REALMS[REALMS.length - 1].endAt
export const MAX_LEVEL = REALMS.length * LAYERS_PER_REALM

/** 某境界内 10 个层位阈值（相对该境界起点的累计修为）：[0, 一层→二层, …, 九层圆满]。 */
export function layerThresholds(realmIndex) {
  const realm = REALMS[Math.max(0, Math.min(REALMS.length - 1, Math.floor(Number(realmIndex) || 0)))]
  const out = [0]
  let cum = 0
  for (let l = 1; l <= LAYERS_PER_REALM; l++) {
    if (l === LAYERS_PER_REALM) {
      out.push(realm.total)
    } else {
      cum += LAYER_WEIGHTS[l - 1]
      out.push(Math.round((realm.total * cum) / LAYER_WEIGHT_SUM))
    }
  }
  return out
}

/** 根据累计修为求境界 / 层级快照。 */
export function realmOf(xp) {
  const total = Math.min(MAX_XP, Math.max(0, Math.floor(Number(xp) || 0)))
  let index = 0
  for (let i = 0; i < REALMS.length; i++) {
    // 境界起点是「开区间」：修为刚好停在上一境终点时，仍属于上一境的九层圆满，
    // 必须突破成功（多 1 点修为跨过门槛）才会进入下一大境界。
    if (total > REALMS[i].at) index = i
    else break
  }
  const cur = REALMS[index]
  const thr = layerThresholds(index)
  const off = total - cur.at
  let layer = 1
  for (let l = 1; l < LAYERS_PER_REALM; l++) {
    if (off >= thr[l]) layer = l + 1
  }
  const layerStart = cur.at + thr[layer - 1]
  const layerEnd = cur.at + thr[layer]
  const readyBreakthrough = off >= cur.total && index < REALMS.length - 1
  const maxed = index === REALMS.length - 1 && off >= cur.total
  const span = Math.max(1, layerEnd - layerStart)
  const progress = off >= cur.total ? 1 : Math.min(1, Math.max(0, (total - layerStart) / span))
  const nextRealm = REALMS[index + 1] || null
  const next = layer < LAYERS_PER_REALM
    ? { kind: 'layer', name: cur.name + LAYER_NAMES[layer] + '层', at: layerEnd }
    : nextRealm
      ? { kind: 'breakthrough', name: nextRealm.name, at: cur.endAt }
      : null
  return {
    index,
    name: cur.name,
    layer,
    layerLabel: LAYER_NAMES[layer - 1] + '层',
    fullName: cur.name + LAYER_NAMES[layer - 1] + '层',
    level: index * LAYERS_PER_REALM + layer,
    maxLevel: MAX_LEVEL,
    floor: cur.at,
    realmStart: cur.at,
    realmEnd: cur.endAt,
    realmTotal: cur.total,
    layerStart,
    layerEnd,
    layerReq: layerEnd - layerStart,
    layerProgressXp: Math.max(0, Math.min(layerEnd - layerStart, total - layerStart)),
    next,
    nextName: next ? next.name : null,
    toNext: next ? Math.max(0, next.at - total) : 0,
    progress,
    off: Math.max(0, off),
    readyBreakthrough,
    maxed,
    maxXp: MAX_XP,
  }
}

/**
 * 已到达的最高修为（境界保底）：升级只花当前修为，花掉之后 xp 会变低，
 * 但境界 / 层由这个高水位决定，所以不会掉级。旧存档没有该字段时取当前修为。
 */
function peakXpOf(state) {
  const xp = Math.max(0, Math.min(MAX_XP, Math.floor(Number(state?.xp) || 0)))
  const peak = Math.max(0, Math.min(MAX_XP, Math.floor(Number(state?.peakXp) || 0)))
  return Math.max(xp, peak)
}

/** 当前「境界 / 层 / Lv」：按到过的最高修为算，升级消耗不会让它回退。 */
function levelRealmOf(state) {
  return realmOf(peakXpOf(state))
}

/* ---------------- 修炼地点 / 天赋 ---------------- */

export const LOCATIONS = [
  { id: 'tingyu', name: '听雨洞', glyph: '雨', bonus: 0, desc: '雨打芭蕉，最宜静心。不求快，只求稳。' },
  { id: 'zhuying', name: '竹影小筑', glyph: '竹', bonus: 0.05, desc: '竹风穿堂，心旷神怡，吐纳格外顺畅。' },
  { id: 'lingquan', name: '灵泉谷', glyph: '泉', bonus: 0.1, desc: '灵泉汩汩，灵气充沛，是块修行的好地方。' },
  { id: 'yunhai', name: '云海崖', glyph: '云', bonus: 0.15, desc: '云海日出，吐纳如虹，就是风有点大。' },
]

export const TALENTS = [
  { id: 'fangu', name: '凡骨', glyph: '凡', grade: '凡品', bonus: 0, weight: 20, desc: '平平无奇，胜在心态好。' },
  { id: 'qinneng', name: '勤能补拙', glyph: '勤', grade: '良品', bonus: 0.08, weight: 25, desc: '笨鸟先飞，多练一炷香总是没错的。' },
  { id: 'linggen', name: '小有灵根', glyph: '灵', grade: '良品', bonus: 0.15, weight: 25, desc: '灵根初显，一呼一吸都比旁人快半拍。' },
  { id: 'guomu', name: '过目不忘', glyph: '悟', grade: '上品', bonus: 0.22, weight: 16, desc: '心法看一遍就记住，省下不少摸鱼时间。' },
  { id: 'bingxin', name: '冰心玉壶', glyph: '冰', grade: '上品', bonus: 0.3, weight: 10, desc: '心如止水，杂念不侵，修炼如鱼得水。' },
  { id: 'daoti', name: '天生道体', glyph: '道', grade: '仙品', bonus: 0.4, weight: 4, desc: '万中无一的修道胚子，连打盹都在涨修为。' },
]

/** 按权重随机抽一个天赋（返回天赋对象）。 */
export function rollTalent(rng = Math.random) {
  const total = TALENTS.reduce((a, t) => a + t.weight, 0)
  let r = clamp01(rng()) * total
  for (const t of TALENTS) {
    if (r < t.weight) return t
    r -= t.weight
  }
  return TALENTS[TALENTS.length - 1]
}

export function rollTalentId(rng = Math.random) {
  return rollTalent(rng).id
}

/** 均匀随机抽一处修炼地点（返回地点对象）。 */
export function rollLocation(rng = Math.random) {
  const index = Math.min(LOCATIONS.length - 1, Math.floor(clamp01(rng()) * LOCATIONS.length))
  return LOCATIONS[index]
}

export function rollLocationId(rng = Math.random) {
  return rollLocation(rng).id
}

export function findLocation(id) {
  return LOCATIONS.find((l) => l.id === id) || null
}
export function findTalent(id) {
  return TALENTS.find((t) => t.id === id) || null
}

const roundRate = (v) => Math.round(v * 10000) / 10000

/** 把等级夹到 [1, UPGRADE_MAX_LEVEL]；非法值退回 1 级。 */
export function clampLevel(level) {
  const n = Math.floor(Number(level))
  if (!Number.isFinite(n)) return 1
  return Math.min(UPGRADE_MAX_LEVEL, Math.max(1, n))
}

/** 地点在指定等级下的实际加成：基础加成 + (等级 − 1) × 每级加成。 */
export function locationBonusAt(id, level = 1) {
  const loc = findLocation(id)
  if (!loc) return 0
  return roundRate(loc.bonus + (clampLevel(level) - 1) * LOCATION_UPGRADE_STEP)
}

/** 天赋在指定等级下的实际加成。 */
export function talentBonusAt(id, level = 1) {
  const tal = findTalent(id)
  if (!tal) return 0
  return roundRate(tal.bonus + (clampLevel(level) - 1) * TALENT_UPGRADE_STEP)
}

/** 升级到下一级所需修为；level 为当前等级，已满级返回 null。 */
export function upgradeCost(kind, level) {
  const lv = clampLevel(level)
  if (lv >= UPGRADE_MAX_LEVEL) return null
  if (kind === 'location') return Math.round(LOCATION_UPGRADE_BASE_COST * Math.pow(LOCATION_UPGRADE_GROWTH, lv - 1))
  if (kind === 'talent') return Math.round(TALENT_UPGRADE_BASE_COST * Math.pow(TALENT_UPGRADE_GROWTH, lv - 1))
  return null
}

/** 当前存档的修为加成比例（升级后的地点 + 升级后的天赋）。 */
export function bonusRateOf(setup) {
  if (!setup) return 0
  const loc = findLocation(setup.locationId)
  const tal = findTalent(setup.talentId)
  const locRate = loc ? locationBonusAt(loc.id, setup.locationLevel || 1) : 0
  const talRate = tal ? talentBonusAt(tal.id, setup.talentLevel || 1) : 0
  return roundRate(locRate + talRate)
}

function cleanName(raw) {
  return String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim()
}

/** 完成开局设定：校验道号 / 地点 / 天赋。提交成功（点「开启修行」）后，Harness 开着即自动修炼。 */
export function completeSetup(state, { name = '', locationId = '', talentId = '', now = Date.now() } = {}) {
  if (state.setup) return { ok: false, error: 'already_setup', message: '洞府已经开过了' }
  const clean = cleanName(name)
  const chars = Array.from(clean)
  if (chars.length < 1 || chars.length > 12) return { ok: false, error: 'name_invalid', message: '道号需为 1–12 个字' }
  const loc = findLocation(locationId)
  if (!loc) return { ok: false, error: 'location_invalid', message: '修炼地点无效，请重新抽取' }
  const tal = findTalent(talentId)
  if (!tal) return { ok: false, error: 'talent_invalid', message: '天赋无效，请重新抽取' }
  state.setup = { name: clean, locationId: loc.id, talentId: tal.id, at: now, locationLevel: 1, talentLevel: 1 }
  state.lastTickAt = now
  state.idleCarry = 0
  return { ok: true, setup: state.setup }
}

/* ---------------- 奇遇 ---------------- */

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
  realmBase: REALM_XP_BASE,
  realmGrowth: REALM_GROWTH,
  layers: LAYERS_PER_REALM,
  realms: REALMS.length,
  maxLevel: MAX_LEVEL,
  maxXp: MAX_XP,
  breakthroughBase: BREAKTHROUGH_BASE,
  breakthroughStep: BREAKTHROUGH_STEP,
  breakthroughPity: BREAKTHROUGH_PITY,
  breakthroughLoss: BREAKTHROUGH_LOSS,
  breakthroughMin: BREAKTHROUGH_MIN,
  breakthroughMax: BREAKTHROUGH_MAX,
  upgradeMaxLevel: UPGRADE_MAX_LEVEL,
  locationUpgradeStep: LOCATION_UPGRADE_STEP,
  talentUpgradeStep: TALENT_UPGRADE_STEP,
  locationUpgradeBaseCost: LOCATION_UPGRADE_BASE_COST,
  talentUpgradeBaseCost: TALENT_UPGRADE_BASE_COST,
  locationUpgradeGrowth: LOCATION_UPGRADE_GROWTH,
  talentUpgradeGrowth: TALENT_UPGRADE_GROWTH,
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

const int = (v) => Math.floor(toNonNeg(v))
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

/**
 * 奇遇修为区间（不含天赋/地点加成）。
 * 历练基数 B = 10 + floor(秒/6) + 2×工具调用数
 * 境界倍率 M = 1 + 0.35 × 境界序号（炼气期=0）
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

/** 任务基础历练：基数由耗时与工具调用数决定；xp 是未计天赋/地点加成的双倍值。 */
export function computeTaskXp({ durationMs = 0, tools = 0 } = {}) {
  const seq = toNonNeg(durationMs) / 1000
  const toolCount = Math.max(0, Math.floor(toNonNeg(tools)))
  const raw = Math.round(8 + seq / 10 + toolCount * 1.5)
  const base = Math.min(TASK_XP_MAX, Math.max(TASK_XP_MIN, raw))
  return { base, xp: base * 2 }
}

/* ---------------- 状态 ---------------- */

export function createInitialState(now = Date.now()) {
  return {
    version: 5,
    createdAt: now,
    lastTickAt: now,
    setup: null,
    xp: 0,
    peakXp: 0,
    idleCarry: 0,
    breakthrough: { fails: 0, attempts: 0, success: 0 },
    lastBreakthrough: null,
    totalIdle: 0,
    totalTask: 0,
    totalEvent: 0,
    totalBase: 0,
    totalBonus: 0,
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
  const hasXp = raw.xp != null && Number.isFinite(Number(raw.xp))
  const reward = Math.floor(toNonNeg(raw.reward != null ? raw.reward : raw.xp))
  const xp = hasXp ? Math.floor(toNonNeg(raw.xp)) : Math.max(reward, Math.floor(toNonNeg(raw.reward)))
  const bonus = raw.bonus != null && Number.isFinite(Number(raw.bonus)) ? Math.floor(toNonNeg(raw.bonus)) : Math.max(0, xp - reward)
  const lo = Math.floor(toNonNeg(raw.lo))
  const hi = Math.max(lo, Math.floor(toNonNeg(raw.hi)))
  return {
    id: raw.id,
    at: toNonNeg(raw.at),
    glyph: String(raw.glyph ?? '缘').slice(0, 2),
    title: String(raw.title ?? '奇遇'),
    text: String(raw.text ?? ''),
    reward,
    bonus,
    xp: raw.bonus != null || hasXp ? reward + bonus : reward,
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

/** 宽容读取存档：字段缺失或损坏时退回安全默认值；0.1.0 存档按 v2 迁移。 */
export function normalizeState(raw, now = Date.now()) {
  const base = createInitialState(now)
  if (!raw || typeof raw !== 'object') return base
  const s = { ...base }
  s.createdAt = toNonNeg(raw.createdAt) || now
  s.lastTickAt = toNonNeg(raw.lastTickAt) || now
  if (s.lastTickAt > now) s.lastTickAt = now
  s.xp = Math.min(MAX_XP, int(raw.xp))
  // 境界保底：记录到过的最高修为；旧档没有该字段时取当前修为。
  s.peakXp = Math.min(MAX_XP, Math.max(s.xp, int(raw.peakXp)))

  // 开局设定（0.1.0 没有 setup → 视为未开局，需要重新设置）
  if (raw.setup && typeof raw.setup === 'object') {
    const name = cleanName(raw.setup.name)
    const loc = findLocation(raw.setup.locationId)
    const tal = findTalent(raw.setup.talentId)
    const nameLen = Array.from(name).length
    if (nameLen >= 1 && nameLen <= 12 && loc && tal) {
      s.setup = {
        name, locationId: loc.id, talentId: tal.id, at: toNonNeg(raw.setup.at) || now,
        locationLevel: clampLevel(raw.setup.locationLevel),
        talentLevel: clampLevel(raw.setup.talentLevel),
      }
    }
  }
  s.idleCarry = Number.isFinite(Number(raw.idleCarry)) ? Math.min(0.999999, Math.max(0, Number(raw.idleCarry))) : 0
  s.totalIdle = int(raw.totalIdle)
  s.totalTask = int(raw.totalTask)
  s.totalEvent = int(raw.totalEvent)
  s.totalBase = raw.totalBase != null && Number.isFinite(Number(raw.totalBase))
    ? int(raw.totalBase)
    : s.totalIdle + s.totalTask + s.totalEvent
  s.totalBonus = raw.totalBonus != null && Number.isFinite(Number(raw.totalBonus)) ? int(raw.totalBonus) : 0
  s.tasksCompleted = int(raw.tasksCompleted)
  s.eventCount = int(raw.eventCount)
  s.eventSeq = int(raw.eventSeq)
  s.missCount = int(raw.missCount)

  const bt = raw.breakthrough && typeof raw.breakthrough === 'object' ? raw.breakthrough : {}
  s.breakthrough = { fails: int(bt.fails), attempts: int(bt.attempts), success: int(bt.success) }
  if (raw.lastBreakthrough && typeof raw.lastBreakthrough === 'object') {
    const lb = raw.lastBreakthrough
    s.lastBreakthrough = {
      at: toNonNeg(lb.at),
      success: Boolean(lb.success),
      from: String(lb.from ?? ''),
      to: String(lb.to ?? ''),
      chance: Number(lb.chance) || 0,
      roll: Number(lb.roll) || 0,
      lost: int(lb.lost),
    }
  }

  if (raw.daily && typeof raw.daily === 'object') {
    for (const [key, rec] of Object.entries(raw.daily)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !rec || typeof rec !== 'object') continue
      const idle = int(rec.idle)
      const task = int(rec.task)
      const event = int(rec.event)
      const legacyTotal = idle + task + event
      let baseXp
      let bonusXp
      if (rec.base == null && rec.bonus == null) {
        // 0.1.0：只有总经验。整笔记为基础经验，不参与加成。
        baseXp = legacyTotal
        bonusXp = 0
      } else {
        baseXp = int(rec.base)
        bonusXp = int(rec.bonus)
      }
      s.daily[key] = { idle, task, event, base: baseXp, bonus: bonusXp, xp: baseXp + bonusXp, tasks: int(rec.tasks) }
    }
  }
  if (Array.isArray(raw.events)) {
    s.events = raw.events.map(normalizeEvent).filter(Boolean).slice(0, MAX_EVENTS)
  }
  if (Array.isArray(raw.recentTasks)) {
    s.recentTasks = raw.recentTasks
      .filter((t) => t && typeof t === 'object')
      .map((t) => {
        const baseVal = int(t.base)
        const xp = t.xp != null ? int(t.xp) : baseVal
        const bonusVal = t.bonus != null && Number.isFinite(Number(t.bonus)) ? int(t.bonus) : Math.max(0, xp - baseVal)
        return {
          id: String(t.id ?? ''),
          at: toNonNeg(t.at),
          xp: t.bonus != null && t.xp == null ? baseVal + bonusVal : xp,
          base: baseVal,
          bonus: bonusVal,
          durationMs: Math.floor(toNonNeg(t.durationMs)),
          tools: Math.floor(toNonNeg(t.tools)),
          label: String(t.label ?? '一次用心的任务'),
        }
      })
      .slice(0, MAX_RECENT_TASKS)
  }
  return s
}

function dayOf(state, key) {
  let d = state.daily[key]
  if (!d) {
    d = { idle: 0, task: 0, event: 0, xp: 0, base: 0, bonus: 0, tasks: 0 }
    state.daily[key] = d
  }
  return d
}

/**
 * 入账一笔修为：拆成 base / bonus 分别统计，并受大境界封顶限制（九层圆满后不再增长）。
 * 返回本次实际入账的 { base, bonus, total }。
 */
function addGain(state, { source, base, bonus, key }) {
  const wantBase = Math.max(0, Math.floor(base))
  const wantBonus = Math.max(0, Math.floor(bonus))
  const cur = levelRealmOf(state)
  const cap = cur.index === REALMS.length - 1 ? MAX_XP : cur.realmEnd
  const room = Math.max(0, cap - state.xp)
  const gb = Math.min(wantBase, room)
  const gBonus = Math.min(wantBonus, room - gb)
  const total = gb + gBonus
  if (total <= 0) return { base: 0, bonus: 0, total: 0 }
  state.xp += total
  state.peakXp = peakXpOf(state)
  if (source === 'idle') state.totalIdle += total
  else if (source === 'task') state.totalTask += total
  else if (source === 'event') state.totalEvent += total
  state.totalBase = (state.totalBase || 0) + gb
  state.totalBonus = (state.totalBonus || 0) + gBonus
  const d = dayOf(state, key)
  d[source] = (d[source] || 0) + total
  d.base = (d.base || 0) + gb
  d.bonus = (d.bonus || 0) + gBonus
  d.xp = d.base + d.bonus
  return { base: gb, bonus: gBonus, total }
}

/**
 * 花「经验条里的当前修为」升级地点或天赋：直接从 xp 里扣，修为进度随之回退。
 * 境界 / 层由到过的最高修为（peakXp）决定，不跟着 xp 回退，所以升级不会掉级、不掉境。
 * 消耗不改 totalBase/totalBonus/daily（累计统计与日历颜色不变）；升级只提高之后的加成比例。
 * 返回 { ok, kind, level, cost } 或 { ok:false, error, message, cost, spendable }。
 */
export function upgrade(state, kind) {
  if (!state.setup) return { ok: false, error: 'setup_required', message: '请先完成入道设定' }
  if (kind !== 'location' && kind !== 'talent') return { ok: false, error: 'kind_invalid', message: '只能升级地点或天赋' }
  const levelKey = kind === 'location' ? 'locationLevel' : 'talentLevel'
  const level = clampLevel(state.setup[levelKey])
  const cost = upgradeCost(kind, level)
  if (cost == null) return { ok: false, error: 'max_level', message: '已经满级了' }
  const spendable = spendableOf(state.xp)
  if (spendable < cost) return { ok: false, error: 'insufficient', message: `当前修为不足，还差 ${cost - spendable}`, cost, spendable }
  state.xp = Math.max(0, int(state.xp) - cost)
  state.setup[levelKey] = level + 1
  return { ok: true, kind, level: level + 1, cost }
}

/**
 * 可用于升级的修为：经验条上的当前修为（xp）本身，全部可花。
 * 花掉后 xp 变低、进度回退，但境界与层由 peakXp（到过的最高修为）决定，不会掉级。
 */
export function spendableOf(xp) {
  return Math.max(0, Math.min(MAX_XP, Math.floor(Number(xp) || 0)))
}

/**
 * 推进打坐收益：把 lastTickAt 到 now 之间每 3 秒记一次修为。
 * 差距超过 8 小时只补最近 8 小时（离线/休眠封顶）。taskActive 时每跳基础 ×2。
 * 未完成开局设定时不修炼（每次把 lastTickAt 对齐到当前时间）；开局后只要宿主在跑就持续累计。
 * 返回本次结算的跳数。
 */
export function tickAccrual(state, now = Date.now(), { taskActive = false } = {}) {
  if (!Number.isFinite(state.lastTickAt)) state.lastTickAt = now
  if (!state.setup) {
    state.lastTickAt = Math.max(state.lastTickAt, now)
    return 0
  }
  let anchor = state.lastTickAt
  const elapsed = now - anchor
  if (elapsed < TICK_MS) return 0
  if (elapsed > OFFLINE_CAP_MS) anchor = now - OFFLINE_CAP_MS
  const total = now - anchor
  const ticks = Math.floor(total / TICK_MS)
  if (ticks <= 0) return 0
  const rate = bonusRateOf(state.setup)
  let carry = Number.isFinite(Number(state.idleCarry)) ? Math.min(0.999999, Math.max(0, Number(state.idleCarry))) : 0
  const per = TICK_XP * (taskActive ? 2 : 1)
  for (let i = 1; i <= ticks; i++) {
    const ts = anchor + i * TICK_MS
    const key = localDate(ts)
    const raw = per * rate + carry
    let bonus = Math.floor(raw)
    carry = raw - bonus
    if (carry >= 1) {
      const extra = Math.floor(carry)
      bonus += extra
      carry -= extra
    }
    addGain(state, { source: 'idle', base: per, bonus, key })
  }
  state.idleCarry = carry
  state.lastTickAt = anchor + ticks * TICK_MS
  return ticks
}

/**
 * 任务完成结算。
 * rng 调用顺序固定：触发判定 → 奇遇模板 → 机缘系数 → 区间内取整。
 * 任务基础 = 任务基数，实际入账 = round(基数 × 2 × (1 + 加成比例))，差值记为加成经验。
 * 奇遇 = 在 [lo, hi] 取整后，再按 (1 + 加成比例) 结算，差值记为加成经验。
 * 未完成开局设定时跳过结算，也不触发奇遇。
 */
export function settleTask(state, { durationMs = 0, tools = 0, now = Date.now(), rng = Math.random, label = '' } = {}) {
  if (!state.setup) return { task: null, event: null, skipped: 'setup_required' }
  const calc = computeTaskXp({ durationMs, tools })
  const rate = bonusRateOf(state.setup)
  const key = localDate(now)
  const d = dayOf(state, key)
  const totalRaw = Math.round(calc.base * 2 * (1 + rate))
  const bonusRaw = Math.max(calc.base, totalRaw - calc.base)
  const granted = addGain(state, { source: 'task', base: calc.base, bonus: bonusRaw, key })
  state.tasksCompleted += 1
  d.tasks += 1
  const recent = {
    id: `task-${now}-${state.tasksCompleted}`,
    at: now,
    xp: granted.total,
    base: granted.base,
    bonus: granted.bonus,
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
    realmIndex: levelRealmOf(state).index,
    durationMs: recent.durationMs,
    tools: recent.tools,
    luck,
  })
  const reward = rollEventReward(range, rng)
  const xp = Math.round(reward * (1 + rate))
  const bonus = Math.max(0, xp - reward)
  addGain(state, { source: 'event', base: reward, bonus, key })

  const evt = {
    id: `evt-${now}-${state.eventSeq}`,
    at: now,
    glyph: tpl.glyph,
    title: tpl.title,
    text: tpl.text,
    reward,
    bonus,
    xp,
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

/** 当前大境界突破成功率：基础 90% 起，每重境 −5%，每次失败下次 +12%。 */
export function breakthroughChance(state) {
  const r = levelRealmOf(state)
  const fails = Math.max(0, Math.floor(Number(state?.breakthrough?.fails) || 0))
  const raw = BREAKTHROUGH_BASE - BREAKTHROUGH_STEP * r.index + fails * BREAKTHROUGH_PITY
  return Math.min(BREAKTHROUGH_MAX, Math.max(BREAKTHROUGH_MIN, raw))
}

/**
 * 尝试突破到下一大境界。仅在九层圆满时可用。
 * 失败：清空本大境界的进度条（回到本境起点、保留 1 点修为留在本境），下次成功率 +12%。
 * 清空只改当前进度 xp，不改累计统计与日历记录。
 */
export function attemptBreakthrough(state, { now = Date.now(), rng = Math.random } = {}) {
  if (!state.setup) return { ok: false, error: 'setup_required', message: '请先完成开局设定' }
  const r = levelRealmOf(state)
  if (r.index >= REALMS.length - 1) return { ok: false, error: 'maxed', message: '已臻混元，再无可破之境' }
  // 境界不会因升级消耗而回退；但突破仍要求当前修为补满本境圆满线。
  if (!r.readyBreakthrough || state.xp < r.realmEnd) return { ok: false, error: 'not_ready', message: '修为尚未圆满，无法突破' }
  if (!state.breakthrough) state.breakthrough = { fails: 0, attempts: 0, success: 0 }
  const chance = breakthroughChance(state)
  state.breakthrough.attempts += 1
  const roll = clamp01(rng())
  const success = roll < chance
  const to = REALMS[r.index + 1].name
  if (success) {
    state.breakthrough.fails = 0
    state.breakthrough.success += 1
    // 多跨出 1 点修为，越过本境界的终点（境界起点是开区间，见 realmOf）。
    state.xp = Math.min(MAX_XP, r.realmEnd + 1)
    state.peakXp = state.xp
    state.lastBreakthrough = { at: now, success: true, from: r.name, to, chance, roll, lost: 0 }
    return { ok: true, success: true, chance, roll, from: r.name, to, lost: 0, breakthrough: 1, realm: realmOf(state.xp) }
  }
  const before = state.xp
  state.breakthrough.fails += 1
  // 突破失败是唯一会掉回本境一层的情况：清空本境进度条，境界保底一起重置到本境起点。
  state.xp = Math.min(MAX_XP, r.realmStart + 1)
  state.peakXp = state.xp
  const lost = Math.max(0, before - state.xp)
  state.lastBreakthrough = { at: now, success: false, from: r.name, to, chance, roll, lost }
  return { ok: true, success: false, chance, roll, from: r.name, to, lost, nextChance: breakthroughChance(state), realm: realmOf(state.xp) }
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
 * 颜色分 4 档，阈值相对窗口内「单日最高基础修为 base」；加成经验 bonus 不参与着色。
 */
export function calendarData(daily, now = Date.now()) {
  const today = localDate(now)
  const weekdayMon0 = (parseKey(today).getDay() + 6) % 7
  const count = 52 * 7 + weekdayMon0 + 1
  const startKey = addDays(today, -(count - 1))
  const raw = []
  let maxBase = 0
  for (let i = 0; i < count; i++) {
    const key = addDays(startKey, i)
    const rec = daily[key]
    const base = rec ? Math.max(0, Math.floor(rec.base != null ? rec.base : rec.xp || 0)) : 0
    const bonus = rec ? Math.max(0, Math.floor(rec.bonus || 0)) : 0
    const xp = base + bonus
    if (base > maxBase) maxBase = base
    raw.push({
      date: key,
      base,
      bonus,
      xp,
      idle: Math.max(0, Math.floor(rec?.idle || 0)),
      task: Math.max(0, Math.floor(rec?.task || 0)),
      event: Math.max(0, Math.floor(rec?.event || 0)),
      tasks: Math.max(0, Math.floor(rec?.tasks || 0)),
    })
  }
  const days = raw.map((d) => {
    let level = 0
    if (d.base > 0 && maxBase > 0) {
      const ratio = d.base / maxBase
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
  let yearBase = 0
  let yearBonus = 0
  let activeDays = 0
  for (const [k, rec] of Object.entries(daily)) {
    if (!k.startsWith(`${year}-`)) continue
    const base = Math.max(0, Math.floor(rec?.base != null ? rec.base : rec?.xp || 0))
    const bonus = Math.max(0, Math.floor(rec?.bonus || 0))
    if (base + bonus > 0) {
      yearBase += base
      yearBonus += bonus
      activeDays += 1
    }
  }
  const streak = computeStreaks(daily, today)
  return {
    start: startKey,
    today,
    weeks,
    maxBase,
    days,
    monthLabels,
    rowLabels: ['一', '', '三', '', '五', '', '日'],
    year: { year: Number(year), base: yearBase, bonus: yearBonus, xp: yearBase + yearBonus, activeDays },
    streak,
  }
}

/** 给面板轮询的快照。 */
export function buildSnapshot(state, { now = Date.now(), activeTasks = 0 } = {}) {
  const lv = levelRealmOf(state)
  // 境界 / 层 / Lv 由 peakXp 决定（不会掉级）；进度与「还差多少」按当前 xp 算（升级消耗会让进度回退）。
  const nextAt = lv.next ? lv.next.at : MAX_XP
  const span = Math.max(1, nextAt - lv.layerStart)
  // 突破瓶颈只在「当前修为」补满本境圆满线时打开（修为被升级花掉后需要重新攒回）。
  const readyBreakthrough = lv.readyBreakthrough && state.xp >= lv.realmEnd
  const realm = {
    ...lv,
    readyBreakthrough,
    layerProgressXp: Math.max(0, Math.min(span, state.xp - lv.layerStart)),
    progress: lv.maxed ? 1 : Math.min(1, Math.max(0, (state.xp - lv.layerStart) / span)),
    toNext: lv.next ? Math.max(0, nextAt - state.xp) : 0,
  }
  const spendable = spendableOf(state.xp)
  const todayKey = localDate(now)
  const todayRaw = state.daily[todayKey]
  const today = todayRaw
    ? { date: todayKey, idle: todayRaw.idle || 0, task: todayRaw.task || 0, event: todayRaw.event || 0, xp: todayRaw.xp || 0, base: todayRaw.base || 0, bonus: todayRaw.bonus || 0, tasks: todayRaw.tasks || 0 }
    : { date: todayKey, idle: 0, task: 0, event: 0, xp: 0, base: 0, bonus: 0, tasks: 0 }
  const cal = calendarData(state.daily, now)
  const pending = state.events.filter((e) => !e.seen).sort((a, b) => a.at - b.at)
  const loc = state.setup ? findLocation(state.setup.locationId) : null
  const tal = state.setup ? findTalent(state.setup.talentId) : null
  const locLevel = state.setup ? clampLevel(state.setup.locationLevel) : 1
  const talLevel = state.setup ? clampLevel(state.setup.talentLevel) : 1
  const locBonus = loc ? locationBonusAt(loc.id, locLevel) : 0
  const talBonus = tal ? talentBonusAt(tal.id, talLevel) : 0
  const bonusRate = roundRate(locBonus + talBonus)
  const upgradeInfo = (kind, level, actual, baseBonus, step) => {
    const nextBonus = level < UPGRADE_MAX_LEVEL ? roundRate(actual + step) : null
    const cost = upgradeCost(kind, level)
    return {
      level,
      maxLevel: UPGRADE_MAX_LEVEL,
      bonus: actual,
      baseBonus,
      nextBonus,
      upgradeCost: cost,
      canUpgrade: cost != null && spendable >= cost,
    }
  }
  const locUp = loc ? upgradeInfo('location', locLevel, locBonus, loc.bonus, LOCATION_UPGRADE_STEP) : null
  const talUp = tal ? upgradeInfo('talent', talLevel, talBonus, tal.bonus, TALENT_UPGRADE_STEP) : null
  const setup = state.setup && loc && tal
    ? {
        done: true,
        name: state.setup.name,
        at: state.setup.at,
        location: { id: loc.id, name: loc.name, glyph: loc.glyph, desc: loc.desc, ...locUp },
        talent: { id: tal.id, name: tal.name, glyph: tal.glyph, grade: tal.grade, desc: tal.desc, ...talUp },
        bonusRate,
        breakdown: { location: locBonus, talent: talBonus },
      }
    : { done: false, name: '', at: 0, location: null, talent: null, bonusRate: 0, breakdown: { location: 0, talent: 0 } }
  const perTickBase = TICK_XP * (activeTasks > 0 ? 2 : 1)
  const bt = state.breakthrough || { fails: 0, attempts: 0, success: 0 }
  const nextRealm = realm.index < REALMS.length - 1 ? REALMS[realm.index + 1] : null
  const totalsBase = state.totalBase || 0
  const totalsBonus = state.totalBonus || 0
  return {
    now,
    spendable,
    xp: state.xp,
    realm,
    tickMs: TICK_MS,
    perTick: perTickBase,
    perTickTotal: Number((perTickBase * (1 + bonusRate)).toFixed(2)),
    bonusRate,
    activeTasks,
    setup,
    options: {
      locations: LOCATIONS.map((l) => ({ id: l.id, name: l.name, glyph: l.glyph, bonus: l.bonus, desc: l.desc })),
      talents: TALENTS.map((t) => ({ id: t.id, name: t.name, glyph: t.glyph, grade: t.grade, bonus: t.bonus, weight: t.weight, desc: t.desc })),
    },
    breakthrough: {
      ready: Boolean(realm.readyBreakthrough),
      chance: nextRealm ? breakthroughChance(state) : 0,
      fails: bt.fails,
      attempts: bt.attempts,
      success: bt.success,
      maxed: Boolean(realm.maxed),
      nextName: nextRealm ? nextRealm.name : null,
      last: state.lastBreakthrough || null,
    },
    today,
    totals: {
      idle: state.totalIdle,
      task: state.totalTask,
      event: state.totalEvent,
      base: totalsBase,
      bonus: totalsBonus,
      xp: totalsBase + totalsBonus,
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
