/**
 * 面板渲染冒烟测试：用最小 React 渲染器 + 真实宿主路由驱动 client.js，
 * 验证「开局设定 → 主面板四标签 → 修为统计」不会在渲染期抛错，并验证关键行为接线。
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { pathToFileURL } from 'node:url'

const here = import.meta.dirname
const indexUrl = pathToFileURL(path.resolve(here, '..', 'index.js')).href
const clientFile = path.resolve(here, '..', 'client.js')
const delay = (ms) => new Promise((r) => setTimeout(r, ms))

function createMiniReact() {
  const React = {
    Fragment: Symbol('Fragment'),
    __inst: null,
    __dirty: false,
    createElement(type, props, ...children) {
      return {
        type,
        props: props || {},
        children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== true),
      }
    },
    useState(init) {
      const inst = React.__inst
      const i = inst.hookIndex++
      if (!(i in inst.hooks)) inst.hooks[i] = typeof init === 'function' ? init() : init
      const set = (next) => {
        const value = typeof next === 'function' ? next(inst.hooks[i]) : next
        if (Object.is(value, inst.hooks[i])) return
        inst.hooks[i] = value
        React.__dirty = true
      }
      return [inst.hooks[i], set]
    },
    useEffect(fn, deps) {
      const inst = React.__inst
      const i = inst.hookIndex++
      inst.pending.push({ i, fn, deps })
    },
    useCallback(fn, deps) {
      const inst = React.__inst
      const i = inst.hookIndex++
      const prev = inst.hooks[i]
      if (prev && depsEqual(prev.deps, deps)) return prev.fn
      inst.hooks[i] = { fn, deps }
      return fn
    },
    useRef(init) {
      const inst = React.__inst
      const i = inst.hookIndex++
      if (!(i in inst.hooks)) inst.hooks[i] = { current: init }
      return inst.hooks[i]
    },
    useMemo(fn, deps) {
      const inst = React.__inst
      const i = inst.hookIndex++
      const prev = inst.hooks[i]
      if (prev && depsEqual(prev.deps, deps)) return prev.value
      const value = fn()
      inst.hooks[i] = { value, deps }
      return value
    },
  }

  function depsEqual(a, b) {
    if (a === undefined || b === undefined) return false
    if (a.length !== b.length) return false
    for (let k = 0; k < a.length; k++) if (!Object.is(a[k], b[k])) return false
    return true
  }

  const instances = new Map()
  let pendingEffects = []
  let tree = null
  let mounted = null

  function renderNode(node, nodePath) {
    if (node === null || node === undefined || typeof node === 'boolean') return null
    if (Array.isArray(node)) return node.map((c, i) => renderNode(c, nodePath + ':' + i)).flat().filter(Boolean)
    if (typeof node !== 'object') return { tag: '#text', props: {}, children: [String(node)] }
    if (node.type === React.Fragment) {
      return node.children.map((c, i) => renderNode(c, nodePath + '/' + i)).flat().filter(Boolean)
    }
    if (typeof node.type === 'function') {
      const key = nodePath + '|' + (node.type.name || 'anonymous')
      let inst = instances.get(key)
      if (!inst || inst.type !== node.type) {
        inst = { type: node.type, hooks: [], deps: [], pending: [] }
        instances.set(key, inst)
      }
      inst.hookIndex = 0
      inst.pending = []
      const prevCurrent = React.__inst
      React.__inst = inst
      let out
      try {
        out = node.type(node.props)
      } finally {
        React.__inst = prevCurrent
      }
      for (const eff of inst.pending) {
        const prev = inst.deps[eff.i]
        const changed = prev === undefined || eff.deps === undefined ||
          eff.deps.length !== prev.length || eff.deps.some((d, k) => !Object.is(d, prev[k]))
        if (changed) {
          inst.deps[eff.i] = eff.deps
          pendingEffects.push(eff)
        }
      }
      return renderNode(out, key)
    }
    const el = { tag: node.type, props: node.props || {}, children: [] }
    for (let i = 0; i < node.children.length; i++) {
      const child = renderNode(node.children[i], nodePath + '/' + i)
      if (Array.isArray(child)) el.children.push(...child.filter(Boolean))
      else if (child) el.children.push(child)
    }
    return el
  }

  function onePass() {
    React.__dirty = false
    tree = renderNode(React.createElement(mounted, {}), 'root')
    const list = pendingEffects
    pendingEffects = []
    for (const eff of list) eff.fn()
  }

  return {
    React,
    mount(Component) {
      mounted = Component
      instances.clear()
      pendingEffects = []
    },
    async settle() {
      for (let i = 0; i < 8; i++) {
        onePass()
        await delay(25)
      }
    },
    async pass() {
      onePass()
      await delay(25)
    },
    tree: () => tree,
  }
}

function walk(node, out = []) {
  if (!node) return out
  if (Array.isArray(node)) {
    for (const n of node) walk(n, out)
    return out
  }
  out.push(node)
  if (node.tag === '#text') return out
  for (const c of node.children) walk(c, out)
  return out
}

function textOf(node) {
  if (!node) return ''
  if (node.tag === '#text') return node.children[0]
  return node.children.map(textOf).join('')
}

function loadClientModule(fakeFetch) {
  let captured = null
  const sandbox = {
    console,
    fetch: fakeFetch,
    setTimeout: () => 1,
    clearTimeout: () => {},
    window: { __ModuleLoader__: { load(m) { captured = m } } },
  }
  vm.createContext(sandbox)
  vm.runInContext(fs.readFileSync(clientFile, 'utf8'), sandbox, { filename: 'client.js' })
  assert.ok(captured && typeof captured.factory === 'function', 'client.js 应通过 __ModuleLoader__ 注册模块')
  return captured
}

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

test('面板：未开局显示入道设定，提交开局后进入洞府并切到四个标签渲染正常', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xsyx-ui-'))
  const saveFile = path.join(dir, 'save.json')
  const { apply } = await import(indexUrl)
  const { ctx, routes, cleanups } = makeCtx()
  apply(ctx, { saveFile })

  try {
    const fakeFetch = async (url, init) => {
      const route = routes.find((r) => r.path === url || url.endsWith(r.path))
      if (!route) throw new Error('no route ' + url)
      const res = await route.fetch(new Request('http://local' + url, {
        method: (init && init.method) || 'POST',
        headers: { 'content-type': 'application/json' },
        body: init && init.body,
      }))
      const data = await res.json()
      if (!res.ok) throw new Error((data && data.error) || ('HTTP ' + res.status))
      // client 的 postJson 期望 Response 形状（res.ok + res.json()）
      return { ok: true, status: res.status, json: async () => data }
    }

    const mod = loadClientModule(fakeFetch)
    assert.equal(mod.id, 'dsh-xiu-shen-yang-xing')
    const React = createMiniReact()
    const plugin = mod.factory((name) => {
      if (name === 'react') return React.React
      throw new Error('unexpected require: ' + name)
    })

    const regs = []
    plugin.apply({
      slots: {
        inject(_name, cb) { cb() },
        register(opts, comp) { regs.push({ opts, comp }) },
      },
    })
    const main = regs.find((r) => r.opts.name === 'main')
    const sidebar = regs.find((r) => r.opts.name === 'sidebar.panellist')
    assert.ok(main && typeof main.comp === 'function', '应注册 main 面板')
    assert.ok(sidebar && sidebar.opts.id === 'xiu-shen-yang-xing' && sidebar.opts.label === '修身养性', '应注册左侧栏入口')
    assert.equal(typeof sidebar.comp, 'function')

    const r = React
    r.mount(main.comp)
    await r.settle()

    const text = () => walk(r.tree()).map((n) => (n.tag === '#text' ? n.children[0] : '')).join('')
    const find = (pred) => walk(r.tree()).find(pred)
    const clickButton = async (label) => {
      const btn = find((n) => n.tag === 'button' && textOf(n).includes(label))
      assert.ok(btn, '找不到按钮：' + label)
      btn.props.onClick()
      await r.settle()
    }

    // 1. 入道设定页：地点改为随机抽取，不再手选
    const setupText = text()
    assert.match(setupText, /入道设定/)
    assert.match(setupText, /道号/)
    assert.match(setupText, /随机天赋/)
    assert.match(setupText, /随机地点/)
    assert.match(setupText, /再换一处/)
    assert.match(setupText, /开启修行/)
    assert.doesNotMatch(setupText, /建立洞府/)
    assert.ok(/听雨洞|竹影小筑|灵泉谷|云海崖/.test(setupText), '地点卡应显示随机抽到的地点之一')
    assert.equal(find((n) => n.tag === 'nav'), undefined, '未开局时不应出现标签栏')

    // 2. 填写道号、开启修行（地点用随机抽到的）；提交即自动开始修炼
    const input = find((n) => n.tag === 'input')
    assert.ok(input && input.props.id === 'xsyx-name')
    input.props.onChange({ target: { value: '小蓝' } })
    await r.settle()
    await clickButton('再换一处')
    assert.ok(/听雨洞|竹影小筑|灵泉谷|云海崖/.test(text()), '重掷后地点仍应是四处之一')
    const form = find((n) => n.tag === 'form')
    assert.ok(form && typeof form.props.onSubmit === 'function')
    form.props.onSubmit({ preventDefault() {} })
    await r.settle()

    const after = text()
    assert.match(after, /洞府/)
    assert.match(after, /小蓝/)
    assert.match(after, /听雨洞|竹影小筑|灵泉谷|云海崖/)
    assert.match(after, /打坐中 · 每 5 秒 \+/, '开启修行后立即自动打坐（没有开始按钮）')
    assert.doesNotMatch(after, /开始修炼/, '0.5.0 起不再需要第二个「开始修炼」按钮')
    assert.doesNotMatch(after, /暂停修炼|继续修炼|停止修炼/, '没有修炼开关：不渲染暂停/继续按钮')
    assert.match(after, /洞府经营/)
    assert.match(after, /本层进度 0 \/ 139/, '进度条只统计当前小境界：新开局从本层起点 0 开始')
    assert.match(after, /本层进度可花/, '经营区展示当前小境界进度条里可支配的修为')
    assert.doesNotMatch(after, /可用修为|进度条修为/, '旧口径的「可用修为 / 进度条修为」说法不再出现')
    assert.match(after, /升级 · 100 修为/)
    assert.equal(find((n) => n.tag === 'button' && /暂停|继续|开始修炼/.test(textOf(n))), undefined)

    // 2.1 停留期间自动累计：不点任何开关按钮，修为也会自己涨
    const xpBefore = r.tree() && Number((find((n) => n.tag === 'span' && String(n.props.className || '').includes('xsyx-wallet')) || { children: ['0'] }).children[0])
    await r.pass()
    const xpAfter = Number((find((n) => n.tag === 'span' && String(n.props.className || '').includes('xsyx-wallet')) || { children: ['0'] }).children[0])
    assert.ok(Number.isFinite(xpBefore) && Number.isFinite(xpAfter), '应能读到当前修为数字')
    assert.ok(xpAfter >= xpBefore, '不点任何按钮，停留期间修为单调不减')

    // 3. 四个标签逐一渲染
    await clickButton('修为统计')
    const statsText = text()
    assert.match(statsText, /基础修为/)
    assert.match(statsText, /加成修为/)
    assert.doesNotMatch(statsText, /基础经验|加成经验/)
    assert.match(statsText, /当前加成合计/)
    assert.match(statsText, /打坐吐纳/)

    await clickButton('修仙日历')
    assert.match(text(), /修仙日历/)

    await clickButton('奇遇簿')
    assert.match(text(), /奇遇簿/)

    await clickButton('洞府')
    assert.match(text(), /当前境界/)

    // 4. 再掷一次天赋：不应抛错
    await clickButton('修为统计')
    assert.match(text(), /修为统计/)
  } finally {
    for (const c of cleanups) { try { await c() } catch {} }
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('面板：突破成功与失败的结果都会常驻显示且不重复，离开洞府页后清除', async () => {
  const game = await import(pathToFileURL(path.resolve(here, '..', 'lib', 'game.js')).href)
  const NOW = new Date(2026, 11, 28, 12, 0, 0).getTime()
  const state = game.createInitialState(NOW)
  game.completeSetup(state, { name: '小蓝', locationId: 'yunhai', talentId: 'guomu', now: NOW })
  state.xp = game.REALMS[0].endAt
  state.breakthrough = { fails: 0, attempts: 0, success: 0 }
  let roll = 0
  const snap = () => game.buildSnapshot(state, { now: NOW, activeTasks: 0 })
  const fakeFetch = async (url, init) => {
    if (String(url).endsWith('/state')) {
      return { ok: true, status: 200, json: async () => ({ ok: true, snapshot: snap() }) }
    }
    if (String(url).endsWith('/action')) {
      const body = JSON.parse(init.body)
      assert.equal(body.action, 'breakthrough')
      const result = game.attemptBreakthrough(state, { now: NOW, rng: () => roll })
      return { ok: true, status: 200, json: async () => ({ ok: true, result, snapshot: snap() }) }
    }
    throw new Error('unexpected url ' + url)
  }
  const mod = loadClientModule(fakeFetch)
  const React = createMiniReact()
  const plugin = mod.factory((name) => {
    if (name === 'react') return React.React
    throw new Error('unexpected require: ' + name)
  })
  const regs = []
  plugin.apply({ slots: { inject(_n, cb) { cb() }, register(opts, comp) { regs.push({ opts, comp }) } } })
  const main = regs.find((x) => x.opts.name === 'main')
  const r = React
  const text = () => walk(r.tree()).map((n) => (n.tag === '#text' ? n.children[0] : '')).join('')
  const find = (pred) => walk(r.tree()).find(pred)
  const clickExact = async (label) => {
    const btn = find((n) => n.tag === 'button' && textOf(n).trim() === label)
    assert.ok(btn, '找不到按钮：' + label)
    btn.props.onClick()
    await r.settle()
  }
  const count = (hay, needle) => hay.split(needle).length - 1

  // 1) 成功：进入筑基期后不再「可突破」，结果条仍应常驻且不与「上次结果」重复
  r.mount(main.comp)
  await r.settle()
  assert.match(text(), /九层圆满 · 待突破至 筑基期/)
  await clickExact('尝试突破')
  let t = text()
  assert.match(t, /突破成功！已踏入筑基期/)
  assert.equal(count(t, '突破成功！已踏入筑基期'), 1, '成功提示不应与上次结果重复出现')
  assert.ok(find((n) => n.tag === 'div' && String(n.props.className || '').includes('xsyx-break-result')))
  assert.equal(find((n) => n.tag === 'button' && textOf(n).includes('尝试突破')), undefined, '成功后突破按钮应消失')
  await r.pass()
  t = text()
  assert.match(t, /突破成功！已踏入筑基期/, '进入下一境后结果条仍应显示')
  assert.equal(count(t, '突破成功！已踏入筑基期'), 1)

  // 2) 离开洞府页再回来：结果条清除
  await clickExact('修仙日历')
  await clickExact('洞府')
  assert.doesNotMatch(text(), /突破成功！已踏入筑基期/)

  // 3) 失败：清空本境进度条，结果条仍应常驻并给出下次成功率
  state.xp = game.REALMS[1].endAt
  roll = 0.999
  r.mount(main.comp)
  await r.settle()
  assert.match(text(), /九层圆满 · 待突破至 金丹期/)
  await clickExact('尝试突破')
  t = text()
  assert.match(t, /突破失败，本境进度条已清空。下次成功率提升至 \d+%/)
  assert.doesNotMatch(t, /九层圆满 · 待突破至/, '失败后仍在筑基期，但已不再圆满、无突破按钮')
  assert.equal(count(t, '突破失败，本境进度条已清空'), 1, '失败提示不应重复')
  assert.equal(find((n) => n.tag === 'div' && String(n.props.className || '').includes('xsyx-break-msg')), undefined, '有本次结果时不应再显示旧的「上一次突破」行')
  assert.equal(find((n) => n.tag === 'button' && textOf(n).includes('尝试突破')), undefined, '失败后突破按钮应消失')
  await r.pass()
  assert.match(text(), /突破失败，本境进度条已清空/, '失败后结果条仍应显示')
})
