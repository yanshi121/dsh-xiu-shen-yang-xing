/**
 * 《修身养性》客户端面板（Client half）。
 * 左侧栏「修身养性」入口 + 主面板（洞府 / 修仙日历 / 奇遇簿）。
 */
window.__ModuleLoader__.load({
  id: 'dsh-xiu-shen-yang-xing',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useCallback } = React

    const PLUGIN_ID = 'xiu-shen-yang-xing'
    const API_STATE = '/api/xiu-shen-yang-xing/state'
    const API_ACTION = '/api/xiu-shen-yang-xing/action'
    const POLL_MS = 1000

    const CSS = `
.xsyx-root {
  --x-bg: var(--dsw-alias-bg-base, #f6f4ef);
  --x-card: var(--dsw-alias-bg-layer-1, #ffffff);
  --x-text: var(--dsw-alias-label-primary, #1f2328);
  --x-text-2: var(--dsw-alias-label-secondary, #6b7280);
  --x-hairline: color-mix(in srgb, var(--x-text) 11%, transparent);
  --x-sunken: color-mix(in srgb, var(--x-text) 5%, var(--x-bg));
  --x-jade: #2f8f6b;
  --x-jade-ink: color-mix(in srgb, #2f8f6b 68%, var(--x-text));
  --x-jade-soft: color-mix(in srgb, #2f8f6b 13%, transparent);
  --x-gold: #c08a2e;
  --x-gold-ink: color-mix(in srgb, #b9812f 66%, var(--x-text));
  --x-cinnabar: #b4453a;
  --x-cinnabar-ink: color-mix(in srgb, #b4453a 72%, var(--x-text));
  --x-ink: #2a2620;
  --x-display: "LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", "楷体", "Songti SC", "SimSun", serif;
  --x-body: "Segoe UI Variable Text", "Segoe UI", "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif;
  position: relative;
  height: 100%;
  overflow-y: auto;
  overflow-x: hidden;
  background: var(--x-bg);
  color: var(--x-text);
  font-family: var(--x-body);
  font-size: 14px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
.xsyx-root *, .xsyx-root *::before, .xsyx-root *::after { box-sizing: border-box; }
.xsyx-page { max-width: 1060px; margin: 0 auto; padding: 26px 30px 44px; }
.xsyx-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 18px; flex-wrap: wrap; }
.xsyx-brand { display: flex; align-items: center; gap: 14px; min-width: 0; }
.xsyx-seal { width: 46px; height: 46px; flex: none; border-radius: 10px; display: grid; place-items: center; background: #b4453a; color: #f9efe0; font-family: var(--x-display); font-size: 26px; font-weight: 700; line-height: 1; box-shadow: inset 0 0 0 2px rgba(255,238,214,.32), 0 6px 14px -8px rgba(180,69,58,.7); transform: rotate(-3deg); }
.xsyx-title { margin: 0; font-family: var(--x-display); font-size: 28px; font-weight: 700; letter-spacing: 3px; line-height: 1.2; color: var(--x-text); }
.xsyx-sub { margin: 4px 0 0; font-size: 12.5px; color: var(--x-text-2); letter-spacing: .4px; }
.xsyx-head-side { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
.xsyx-status { display: inline-flex; align-items: center; gap: 8px; padding: 7px 14px; border-radius: 999px; border: 1px solid var(--x-hairline); background: var(--x-card); font-size: 13px; color: var(--x-text); white-space: nowrap; }
.xsyx-status-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--x-jade); box-shadow: 0 0 0 4px color-mix(in srgb, #2f8f6b 18%, transparent); animation: xsyx-pulse 2.4s ease-in-out infinite; flex: none; }
.xsyx-status.is-active { color: var(--x-gold-ink); border-color: color-mix(in srgb, #c08a2e 35%, transparent); }
.xsyx-status.is-active .xsyx-status-dot { background: var(--x-gold); box-shadow: 0 0 0 4px color-mix(in srgb, #c08a2e 20%, transparent); }
.xsyx-head-error { font-size: 12px; color: var(--dsw-alias-state-error-primary, #c0392b); }
.xsyx-tabs { display: inline-flex; align-items: center; gap: 4px; padding: 4px; border-radius: 14px; background: var(--x-sunken); border: 1px solid var(--x-hairline); margin-bottom: 18px; max-width: 100%; }
.xsyx-tab { appearance: none; border: none; background: transparent; color: var(--x-text-2); font-family: var(--x-body); font-size: 13.5px; font-weight: 600; letter-spacing: .6px; padding: 8px 18px; border-radius: 10px; cursor: pointer; display: inline-flex; align-items: center; gap: 7px; transition: background .18s ease, color .18s ease, box-shadow .18s ease; white-space: nowrap; }
.xsyx-tab:hover { color: var(--x-text); }
.xsyx-tab[aria-selected="true"] { background: var(--x-card); color: var(--x-jade-ink); box-shadow: 0 1px 3px rgba(0,0,0,.10), 0 0 0 1px var(--x-hairline); }
.xsyx-tab:focus-visible { outline: 2px solid var(--x-jade); outline-offset: 2px; }
.xsyx-tab-badge { min-width: 17px; height: 17px; padding: 0 5px; border-radius: 999px; background: #b4453a; color: #fff8ee; font-size: 11px; font-weight: 700; line-height: 17px; text-align: center; }
.xsyx-card { background: var(--x-card); border: 1px solid var(--x-hairline); border-radius: 18px; box-shadow: 0 1px 2px rgba(0,0,0,.03); }
.xsyx-h2 { margin: 0; font-family: var(--x-display); font-size: 19px; font-weight: 700; letter-spacing: 1.5px; color: var(--x-text); }
.xsyx-hint { font-size: 11.5px; color: var(--x-text-2); }
.xsyx-eyebrow { font-size: 11.5px; letter-spacing: 2px; color: var(--x-text-2); margin-bottom: 2px; }

/* ---- 洞府画卷 ---- */
.xsyx-hero { position: relative; height: clamp(232px, 26vw, 330px); border-radius: 22px; overflow: hidden; background: #efe3cc; border: 1px solid rgba(42,38,32,.14); box-shadow: 0 22px 44px -28px rgba(24,40,34,.5), 0 2px 6px rgba(24,40,34,.06); isolation: isolate; }
.xsyx-scene { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.xsyx-hero-top { position: absolute; top: 16px; left: 18px; right: 18px; display: flex; justify-content: space-between; align-items: center; gap: 10px; z-index: 2; flex-wrap: wrap; }
.xsyx-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border-radius: 999px; background: rgba(250,243,229,.82); border: 1px solid rgba(58,50,38,.14); color: #3a3226; font-size: 12.5px; font-weight: 600; letter-spacing: .5px; -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); white-space: nowrap; }
.xsyx-chip-dot { width: 7px; height: 7px; border-radius: 50%; background: #2f8f6b; box-shadow: 0 0 0 3px rgba(47,143,107,.2); }
.xsyx-chip-hot { color: #7a4d0c; border-color: rgba(160,110,30,.35); background: rgba(255,238,205,.9); }
.xsyx-chip-hot::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: #c08a2e; box-shadow: 0 0 0 3px rgba(192,138,46,.22); animation: xsyx-pulse 1.6s ease-in-out infinite; }
.xsyx-hero-caption { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); z-index: 2; color: rgba(250,243,229,.94); font-family: var(--x-display); font-size: 15px; letter-spacing: 6px; text-shadow: 0 1px 8px rgba(10,20,16,.55); white-space: nowrap; padding-left: 6px; }
.xsyx-particles { position: absolute; inset: 0; z-index: 1; pointer-events: none; }
.xsyx-particles span { position: absolute; bottom: 22%; border-radius: 50%; background: #ffe9a8; box-shadow: 0 0 10px 2px rgba(255,224,150,.65); opacity: 0; animation: xsyx-rise 5.6s ease-in-out infinite; }
.xsyx-halo, .xsyx-aura { transform-origin: 480px 190px; animation: xsyx-breathe 4.6s ease-in-out infinite; }
.xsyx-aura { animation-delay: .2s; }
.xsyx-koi { animation: xsyx-swim 8s ease-in-out infinite alternate; }
.xsyx-cloud-1 { animation: xsyx-drift 30s ease-in-out infinite alternate; }
.xsyx-reed { transform-origin: bottom center; animation: xsyx-sway 6.5s ease-in-out infinite alternate; }
@keyframes xsyx-pulse { 0%,100% { transform: scale(1); opacity: 1 } 50% { transform: scale(.78); opacity: .65 } }
@keyframes xsyx-rise { 0% { transform: translateY(26px) translateX(0) scale(.5); opacity: 0 } 18% { opacity: .85 } 60% { opacity: .55 } 100% { transform: translateY(-150px) translateX(14px) scale(1); opacity: 0 } }
@keyframes xsyx-breathe { 0%,100% { transform: scale(.94); opacity: .55 } 50% { transform: scale(1.06); opacity: .95 } }
@keyframes xsyx-swim { from { transform: translateX(-16px) } to { transform: translateX(26px) } }
@keyframes xsyx-drift { from { transform: translateX(-10px) } to { transform: translateX(18px) } }
@keyframes xsyx-sway { from { transform: rotate(-2.2deg) } to { transform: rotate(2.2deg) } }

/* ---- 境界条 ---- */
.xsyx-realm { margin-top: 14px; padding: 16px 20px; display: flex; align-items: center; gap: 22px; flex-wrap: wrap; }
.xsyx-realm-name { font-family: var(--x-display); font-size: 26px; font-weight: 700; letter-spacing: 1px; line-height: 1.25; display: flex; align-items: center; gap: 10px; white-space: nowrap; }
.xsyx-realm-idx { font-family: var(--x-body); font-size: 11.5px; font-weight: 600; letter-spacing: .5px; color: var(--x-jade-ink); background: var(--x-jade-soft); padding: 3px 9px; border-radius: 999px; }
.xsyx-realm-bar-wrap { flex: 1; min-width: 220px; display: flex; flex-direction: column; gap: 7px; }
.xsyx-bar-row { display: flex; justify-content: space-between; gap: 12px; font-size: 12.5px; color: var(--x-text-2); font-variant-numeric: tabular-nums; flex-wrap: wrap; }
.xsyx-bar-row strong { color: var(--x-text); font-weight: 700; font-size: 13.5px; }
.xsyx-bar { height: 10px; border-radius: 999px; background: var(--x-sunken); overflow: hidden; box-shadow: inset 0 0 0 1px var(--x-hairline); }
.xsyx-bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #2f8f6b, #62b08d 70%, #d9b25e); transition: width .6s cubic-bezier(.22,.61,.36,1); }
.xsyx-bar-foot { font-size: 11.5px; color: var(--x-text-2); }

/* ---- 数据卡 ---- */
.xsyx-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
.xsyx-stat { padding: 14px 16px 13px; min-width: 0; }
.xsyx-stat-label { display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--x-text-2); letter-spacing: .5px; }
.xsyx-stat-glyph { width: 20px; height: 20px; flex: none; border-radius: 6px; display: grid; place-items: center; font-family: var(--x-display); font-size: 12px; line-height: 1; color: var(--x-cinnabar-ink); background: color-mix(in srgb, #b4453a 11%, transparent); }
.xsyx-stat-value { margin-top: 7px; font-family: var(--x-display); font-size: 27px; font-weight: 700; line-height: 1.15; color: var(--x-text); font-variant-numeric: tabular-nums; display: flex; align-items: baseline; gap: 4px; }
.xsyx-stat-unit { font-family: var(--x-body); font-size: 12px; font-weight: 500; color: var(--x-text-2); letter-spacing: .5px; }
.xsyx-stat-sub { margin-top: 5px; font-size: 11.5px; color: var(--x-text-2); line-height: 1.45; }

/* ---- 洞府两栏 ---- */
.xsyx-cols { display: grid; grid-template-columns: 1.12fr .88fr; gap: 12px; margin-top: 12px; align-items: start; }
.xsyx-list-card, .xsyx-tips-card { padding: 18px 20px 16px; min-width: 0; }
.xsyx-card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.xsyx-task-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.xsyx-task { display: flex; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px dashed var(--x-hairline); }
.xsyx-task:last-child { border-bottom: none; padding-bottom: 2px; }
.xsyx-task-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--x-jade); flex: none; }
.xsyx-task-main { flex: 1; min-width: 0; }
.xsyx-task-label { font-size: 13px; font-weight: 600; color: var(--x-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.xsyx-task-meta { font-size: 11.5px; color: var(--x-text-2); margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.xsyx-task-xp { display: flex; flex-direction: column; align-items: flex-end; flex: none; }
.xsyx-task-xp-main { font-size: 14px; font-weight: 700; color: var(--x-gold-ink); font-variant-numeric: tabular-nums; }
.xsyx-task-xp-tag { font-size: 10.5px; font-weight: 700; color: var(--x-gold-ink); opacity: .85; letter-spacing: .5px; line-height: 1.1; }
.xsyx-tips { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
.xsyx-tips li { display: flex; gap: 10px; align-items: flex-start; }
.xsyx-tip-no { width: 20px; height: 20px; flex: none; margin-top: 1px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 700; color: var(--x-jade-ink); background: var(--x-jade-soft); border: 1px solid color-mix(in srgb, #2f8f6b 25%, transparent); }
.xsyx-tip-title { font-size: 13px; font-weight: 700; color: var(--x-text); letter-spacing: .4px; }
.xsyx-tip-text { font-size: 12px; color: var(--x-text-2); line-height: 1.6; margin-top: 1px; }
.xsyx-save-note { margin-top: 14px; padding-top: 10px; border-top: 1px dashed var(--x-hairline); font-size: 11.5px; color: var(--x-text-2); letter-spacing: .3px; }
.xsyx-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 22px 10px 16px; gap: 4px; }
.xsyx-empty-glyph { width: 42px; height: 42px; border-radius: 12px; display: grid; place-items: center; font-family: var(--x-display); font-size: 22px; color: var(--x-text-2); background: var(--x-sunken); border: 1px dashed var(--x-hairline); margin-bottom: 6px; }
.xsyx-empty-title { font-family: var(--x-display); font-size: 16px; font-weight: 700; color: var(--x-text); letter-spacing: .8px; }
.xsyx-empty-text { font-size: 12.5px; color: var(--x-text-2); line-height: 1.65; max-width: 320px; }

/* ---- 修仙日历 ---- */
.xsyx-cal-card { padding: 18px 20px 16px; margin-top: 12px; }
.xsyx-cal { --cell: 13px; --gap: 3px; }
.xsyx-cal-scroll { overflow-x: auto; padding-bottom: 6px; scrollbar-width: thin; }
.xsyx-cal-inner { display: inline-block; }
.xsyx-cal-months-row { display: flex; height: 18px; margin-bottom: 4px; }
.xsyx-cal-spacer { width: 26px; flex: none; }
.xsyx-cal-months { display: grid; column-gap: var(--gap); align-items: center; font-size: 11px; color: var(--x-text-2); }
.xsyx-cal-month { white-space: nowrap; }
.xsyx-cal-body { display: flex; }
.xsyx-cal-weekdays { width: 26px; flex: none; display: grid; grid-template-rows: repeat(7, var(--cell)); row-gap: var(--gap); font-size: 10.5px; color: var(--x-text-2); }
.xsyx-cal-weekdays span { display: flex; align-items: center; line-height: 1; }
.xsyx-cal-grid { display: grid; grid-template-rows: repeat(7, var(--cell)); grid-auto-flow: column; grid-auto-columns: var(--cell); gap: var(--gap); }
.xsyx-cal-cell { width: var(--cell); height: var(--cell); padding: 0; border: none; border-radius: 3px; cursor: pointer; display: block; background: var(--x-sunken); transition: transform .12s ease; }
.xsyx-cal-cell:hover { transform: scale(1.25); position: relative; z-index: 2; }
.xsyx-cal-cell:focus-visible { outline: 2px solid var(--x-jade); outline-offset: 1px; }
.xsyx-cal-cell.lv1 { background: color-mix(in srgb, #2f8f6b 24%, var(--x-sunken)); }
.xsyx-cal-cell.lv2 { background: color-mix(in srgb, #2f8f6b 48%, var(--x-sunken)); }
.xsyx-cal-cell.lv3 { background: color-mix(in srgb, #2f8f6b 72%, var(--x-sunken)); }
.xsyx-cal-cell.lv4 { background: #26775a; }
.xsyx-cal-cell.is-today { outline: 2px solid var(--x-jade); outline-offset: 1px; }
.xsyx-cal-cell.is-sel { outline: 2px solid var(--x-text); outline-offset: 1px; }
.xsyx-cal-legend { display: flex; align-items: center; gap: 5px; font-size: 11px; color: var(--x-text-2); }
.xsyx-cal-legend .xsyx-cal-cell { cursor: default; width: 11px; height: 11px; }
.xsyx-cal-legend .xsyx-cal-cell:hover { transform: none; }
.xsyx-cal-foot { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-top: 12px; }
.xsyx-day-detail { margin-top: 12px; padding: 14px 16px; border-radius: 14px; background: var(--x-sunken); border: 1px solid var(--x-hairline); display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
.xsyx-day-date { display: flex; flex-direction: column; gap: 1px; }
.xsyx-day-dnum { font-family: var(--x-display); font-size: 18px; font-weight: 700; letter-spacing: 1px; display: flex; align-items: center; gap: 8px; }
.xsyx-today-tag { font-family: var(--x-body); font-size: 10.5px; font-weight: 700; letter-spacing: .5px; color: var(--x-jade-ink); background: var(--x-jade-soft); border-radius: 999px; padding: 1px 7px; }
.xsyx-day-week { font-size: 11.5px; color: var(--x-text-2); }
.xsyx-day-xp { display: flex; flex-direction: column; gap: 1px; }
.xsyx-day-xp-label { font-size: 11.5px; color: var(--x-text-2); letter-spacing: .5px; }
.xsyx-day-xp strong { font-family: var(--x-display); font-size: 24px; font-weight: 700; color: var(--x-gold-ink); line-height: 1.15; font-variant-numeric: tabular-nums; }
.xsyx-day-chips { display: flex; flex-wrap: wrap; gap: 6px; flex: 1; min-width: 180px; justify-content: flex-end; }
.xsyx-day-chip { font-size: 11.5px; color: var(--x-text-2); background: var(--x-card); border: 1px solid var(--x-hairline); border-radius: 999px; padding: 3px 10px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.xsyx-day-chip b { color: var(--x-text); font-weight: 600; }
.xsyx-day-note { flex-basis: 100%; font-size: 12px; color: var(--x-text-2); }

/* ---- 奇遇簿 ---- */
.xsyx-events-layout { display: grid; grid-template-columns: 1.2fr .8fr; gap: 12px; align-items: start; margin-top: 12px; }
.xsyx-events-card { padding: 18px 20px 8px; min-width: 0; }
.xsyx-event { display: flex; gap: 12px; padding: 12px 0; border-bottom: 1px dashed var(--x-hairline); align-items: flex-start; }
.xsyx-event:last-child { border-bottom: none; }
.xsyx-event-seal { width: 40px; height: 40px; flex: none; border-radius: 10px; display: grid; place-items: center; font-family: var(--x-display); font-size: 21px; font-weight: 700; color: #fbf3e4; background: #b4453a; box-shadow: inset 0 0 0 1.5px rgba(255,238,214,.35); transform: rotate(-2deg); }
.xsyx-event-body { flex: 1; min-width: 0; }
.xsyx-event-head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.xsyx-event-title { font-family: var(--x-display); font-size: 17px; font-weight: 700; letter-spacing: .8px; color: var(--x-text); }
.xsyx-event-when { font-size: 11.5px; color: var(--x-text-2); }
.xsyx-event-text { margin: 4px 0 0; font-size: 13px; line-height: 1.7; color: var(--x-text); }
.xsyx-event-src { margin-top: 5px; font-size: 11.5px; color: var(--x-text-2); }
.xsyx-event-reward { flex: none; text-align: right; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
.xsyx-event-amount { font-family: var(--x-display); font-size: 20px; font-weight: 700; color: var(--x-gold-ink); line-height: 1.1; font-variant-numeric: tabular-nums; }
.xsyx-event-range { font-size: 11px; color: var(--x-text-2); white-space: nowrap; font-variant-numeric: tabular-nums; }
.xsyx-algo { padding: 18px 20px 16px; min-width: 0; }
.xsyx-algo-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; font-size: 12.5px; line-height: 1.7; color: var(--x-text-2); }
.xsyx-algo-list li { padding-left: 10px; border-left: 2px solid color-mix(in srgb, #2f8f6b 35%, transparent); }
.xsyx-algo-list b { color: var(--x-text); font-weight: 600; }
.xsyx-formula { display: block; margin-top: 3px; font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; font-size: 12px; color: var(--x-jade-ink); background: var(--x-sunken); border-radius: 8px; padding: 6px 9px; overflow-x: auto; white-space: nowrap; }
.xsyx-algo-note { margin-top: 12px; font-size: 11.5px; color: var(--x-text-2); line-height: 1.65; }

/* ---- 奇遇弹窗 ---- */
.xsyx-overlay { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 22px; background: rgba(12,18,16,.5); -webkit-backdrop-filter: blur(4px); backdrop-filter: blur(4px); animation: xsyx-fade .22s ease both; }
.xsyx-modal { position: relative; width: min(440px, 100%); max-height: 92vh; overflow-y: auto; border-radius: 22px; padding: 26px 26px 24px; background: var(--x-card); border: 1px solid var(--x-hairline); box-shadow: 0 34px 80px -30px rgba(0,0,0,.55), 0 4px 14px rgba(0,0,0,.12); text-align: center; animation: xsyx-pop .32s cubic-bezier(.2,.9,.3,1.15) both; }
.xsyx-modal-glow { position: absolute; left: 50%; top: -90px; width: 320px; height: 280px; transform: translateX(-50%); background: radial-gradient(closest-side, rgba(240,201,117,.42), transparent 72%); pointer-events: none; }
.xsyx-modal-ribbon { position: relative; font-size: 11.5px; letter-spacing: 4px; color: var(--x-cinnabar-ink); font-weight: 700; padding-left: 4px; }
.xsyx-modal-seal { position: relative; width: 62px; height: 62px; margin: 14px auto 12px; border-radius: 14px; display: grid; place-items: center; background: #b4453a; color: #fbf1df; font-family: var(--x-display); font-size: 34px; font-weight: 700; line-height: 1; box-shadow: inset 0 0 0 2px rgba(255,238,214,.35), 0 14px 26px -14px rgba(180,69,58,.85); transform: rotate(-3deg); }
.xsyx-modal-title { position: relative; margin: 0; font-family: var(--x-display); font-size: 27px; font-weight: 700; letter-spacing: 2px; color: var(--x-text); }
.xsyx-modal-text { position: relative; margin: 10px auto 0; max-width: 340px; font-size: 14px; line-height: 1.8; color: var(--x-text-2); }
.xsyx-modal-reward { position: relative; margin-top: 16px; display: flex; align-items: baseline; justify-content: center; gap: 4px; color: var(--x-gold-ink); }
.xsyx-modal-plus { font-family: var(--x-display); font-size: 26px; font-weight: 700; }
.xsyx-modal-num { font-family: var(--x-display); font-size: 46px; font-weight: 700; line-height: 1; font-variant-numeric: tabular-nums; letter-spacing: 1px; }
.xsyx-modal-unit { font-size: 14px; font-weight: 600; margin-left: 4px; letter-spacing: 1px; }
.xsyx-modal-range { position: relative; margin-top: 6px; display: inline-flex; align-items: center; padding: 4px 11px; border-radius: 999px; background: var(--x-sunken); border: 1px solid var(--x-hairline); font-size: 11.5px; color: var(--x-text-2); font-variant-numeric: tabular-nums; letter-spacing: .3px; }
.xsyx-modal-source { position: relative; margin-top: 10px; font-size: 12px; color: var(--x-text-2); line-height: 1.6; }
.xsyx-modal-source span { color: var(--x-text); font-weight: 600; }
.xsyx-modal-error { position: relative; margin-top: 10px; font-size: 12.5px; color: var(--dsw-alias-state-error-primary, #c0392b); }
.xsyx-btn { position: relative; margin-top: 18px; width: 100%; appearance: none; border: none; border-radius: 13px; padding: 12px 16px; background: #23785a; color: #fbfaf5; font-family: var(--x-body); font-size: 15px; font-weight: 700; letter-spacing: 2px; cursor: pointer; box-shadow: 0 12px 22px -14px rgba(35,120,90,.8), inset 0 1px 0 rgba(255,255,255,.18); transition: transform .12s ease, filter .15s ease; }
.xsyx-btn:hover { filter: brightness(1.06); }
.xsyx-btn:active { transform: translateY(1px) scale(.995); }
.xsyx-btn:focus-visible { outline: 2px solid var(--x-text); outline-offset: 3px; }
.xsyx-btn:disabled { opacity: .7; cursor: progress; }
.xsyx-modal-queue { margin-top: 10px; font-size: 11.5px; color: var(--x-text-2); }
@keyframes xsyx-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes xsyx-pop { from { opacity: 0; transform: translateY(14px) scale(.94) } to { opacity: 1; transform: translateY(0) scale(1) } }

/* ---- 加载 / 页脚 ---- */
.xsyx-boot { height: 100%; min-height: 320px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; }
.xsyx-boot-seal { width: 58px; height: 58px; border-radius: 14px; display: grid; place-items: center; background: #b4453a; color: #fbf1df; font-family: var(--x-display); font-size: 32px; font-weight: 700; animation: xsyx-breathe2 2.4s ease-in-out infinite; box-shadow: 0 14px 24px -14px rgba(180,69,58,.8); }
@keyframes xsyx-breathe2 { 0%,100% { transform: rotate(-3deg) scale(.96); opacity: .85 } 50% { transform: rotate(-3deg) scale(1.04); opacity: 1 } }
.xsyx-boot-text { font-size: 13px; color: var(--x-text-2); letter-spacing: .6px; }
.xsyx-foot { margin-top: 18px; text-align: center; font-size: 11.5px; color: var(--x-text-2); letter-spacing: .6px; }

@media (max-width: 900px) {
  .xsyx-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .xsyx-cols, .xsyx-events-layout { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .xsyx-page { padding: 18px 14px 34px; }
  .xsyx-title { font-size: 23px; letter-spacing: 2px; }
  .xsyx-seal { width: 40px; height: 40px; font-size: 22px; }
  .xsyx-hero { height: 232px; border-radius: 18px; }
  .xsyx-hero-top { top: 12px; left: 12px; right: 12px; }
  .xsyx-hero-caption { font-size: 13px; letter-spacing: 4px; bottom: 12px; }
  .xsyx-chip { font-size: 11.5px; padding: 4px 9px; }
  .xsyx-tabs { display: flex; width: 100%; }
  .xsyx-tab { flex: 1; justify-content: center; padding: 8px 6px; font-size: 13px; letter-spacing: .2px; }
  .xsyx-realm { padding: 14px 16px; gap: 10px 18px; }
  .xsyx-realm-name { font-size: 23px; }
  .xsyx-stat { padding: 12px 13px; }
  .xsyx-stat-value { font-size: 24px; }
  .xsyx-list-card, .xsyx-tips-card, .xsyx-events-card, .xsyx-algo, .xsyx-cal-card { padding-left: 15px; padding-right: 15px; }
  .xsyx-cal { --cell: 11px; --gap: 2px; }
  .xsyx-modal { padding: 22px 18px 20px; }
  .xsyx-modal-num { font-size: 40px; }
  .xsyx-day-chips { justify-content: flex-start; }
}
@media (max-width: 460px) {
  .xsyx-stats { gap: 8px; }
  .xsyx-status { font-size: 12px; padding: 5px 11px; }
}
@media (prefers-reduced-motion: reduce) {
  .xsyx-root *, .xsyx-root *::before, .xsyx-root *::after { animation-duration: .001ms !important; animation-iteration-count: 1 !important; transition-duration: .001ms !important; }
}

/* ---- 开局设定 v0.2.0 ---- */
.xsyx-setup-banner { position: relative; height: clamp(150px, 17vw, 200px); border-radius: 22px; overflow: hidden; background: #efe3cc; border: 1px solid rgba(42,38,32,.14); box-shadow: 0 22px 44px -28px rgba(24,40,34,.5), 0 2px 6px rgba(24,40,34,.06); isolation: isolate; margin-bottom: 14px; }
.xsyx-setup-banner .xsyx-scene { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.xsyx-setup-banner .xsyx-hero-top { top: 14px; }
.xsyx-setup-banner .xsyx-hero-caption { bottom: 12px; }
.xsyx-setup { padding: 22px 24px 22px; }
.xsyx-setup-grid { display: grid; grid-template-columns: 1.05fr .95fr; gap: 26px; align-items: start; }
.xsyx-setup-col { min-width: 0; }
.xsyx-field { display: flex; flex-direction: column; gap: 8px; margin-bottom: 18px; }
.xsyx-field-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.xsyx-field-title { font-size: 13.5px; font-weight: 700; letter-spacing: .5px; color: var(--x-text); margin: 0; }
.xsyx-field-note { font-size: 11.5px; color: var(--x-text-2); line-height: 1.6; }
.xsyx-input { width: 100%; font-family: var(--x-display); font-size: 19px; letter-spacing: 1px; color: var(--x-text); background: var(--x-bg); border: 1px solid var(--x-hairline); border-radius: 12px; padding: 10px 14px; outline: none; transition: border-color .15s ease, box-shadow .15s ease; }
.xsyx-input::placeholder { color: var(--x-text-2); opacity: .75; font-family: var(--x-body); font-size: 13.5px; letter-spacing: 0; }
.xsyx-input:focus { border-color: var(--x-jade); box-shadow: 0 0 0 3px color-mix(in srgb, #2f8f6b 18%, transparent); }
.xsyx-locs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.xsyx-opt { appearance: none; text-align: left; font-family: var(--x-body); cursor: pointer; width: 100%; display: flex; flex-direction: column; gap: 6px; padding: 12px 12px 11px; border-radius: 14px; border: 1px solid var(--x-hairline); background: var(--x-card); color: var(--x-text); transition: border-color .15s ease, background .15s ease, box-shadow .15s ease, transform .12s ease; }
.xsyx-opt:hover { border-color: color-mix(in srgb, #2f8f6b 45%, var(--x-hairline)); transform: translateY(-1px); }
.xsyx-opt:focus-visible { outline: 2px solid var(--x-jade); outline-offset: 2px; }
.xsyx-opt[aria-pressed="true"] { border-color: var(--x-jade); background: color-mix(in srgb, #2f8f6b 7%, var(--x-card)); box-shadow: 0 0 0 1px var(--x-jade), 0 10px 20px -16px rgba(47,143,107,.7); }
.xsyx-opt:disabled, .xsyx-ghost:disabled, .xsyx-cta:disabled { opacity: .65; cursor: progress; }
.xsyx-opt-top { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; }
.xsyx-opt-glyph { width: 30px; height: 30px; flex: none; border-radius: 8px; display: grid; place-items: center; font-family: var(--x-display); font-size: 17px; font-weight: 700; color: #f9efe0; background: #2f8f6b; box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.22); transform: rotate(-2deg); }
.xsyx-opt-name { font-size: 14px; font-weight: 700; letter-spacing: .5px; flex: 1; min-width: 0; }
.xsyx-opt-bonus { font-size: 12px; font-weight: 700; color: var(--x-gold-ink); white-space: nowrap; font-variant-numeric: tabular-nums; }
.xsyx-opt-desc { font-size: 12px; color: var(--x-text-2); line-height: 1.55; }
.xsyx-talent { display: flex; gap: 14px; align-items: flex-start; padding: 14px 15px; border-radius: 16px; border: 1px dashed color-mix(in srgb, #b4453a 40%, var(--x-hairline)); background: linear-gradient(180deg, color-mix(in srgb, #c08a2e 7%, var(--x-card)), var(--x-card)); }
.xsyx-talent-glyph { width: 52px; height: 52px; flex: none; border-radius: 12px; display: grid; place-items: center; font-family: var(--x-display); font-size: 28px; font-weight: 700; color: #fbf1df; background: #b4453a; box-shadow: inset 0 0 0 2px rgba(255,238,214,.35), 0 10px 18px -12px rgba(180,69,58,.8); transform: rotate(-3deg); }
.xsyx-talent-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.xsyx-talent-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.xsyx-talent-name { font-family: var(--x-display); font-size: 19px; font-weight: 700; letter-spacing: 1px; }
.xsyx-grade { font-size: 10.5px; font-weight: 700; letter-spacing: .5px; padding: 2px 8px; border-radius: 999px; border: 1px solid var(--x-hairline); color: var(--x-text-2); background: var(--x-sunken); white-space: nowrap; }
.xsyx-grade.g1 { color: var(--x-jade-ink); border-color: color-mix(in srgb, #2f8f6b 30%, transparent); background: var(--x-jade-soft); }
.xsyx-grade.g2 { color: var(--x-gold-ink); border-color: color-mix(in srgb, #c08a2e 35%, transparent); background: color-mix(in srgb, #c08a2e 12%, transparent); }
.xsyx-grade.g3 { color: var(--x-cinnabar-ink); border-color: color-mix(in srgb, #b4453a 35%, transparent); background: color-mix(in srgb, #b4453a 11%, transparent); }
.xsyx-talent-bonus { font-size: 12.5px; font-weight: 700; color: var(--x-gold-ink); }
.xsyx-talent-desc { font-size: 12.5px; color: var(--x-text-2); line-height: 1.65; }
.xsyx-ghost { appearance: none; align-self: flex-start; margin-top: 6px; font-family: var(--x-body); font-size: 12px; font-weight: 700; letter-spacing: 1px; color: var(--x-jade-ink); background: var(--x-jade-soft); border: 1px solid color-mix(in srgb, #2f8f6b 30%, transparent); border-radius: 999px; padding: 6px 14px; cursor: pointer; transition: filter .15s ease, transform .12s ease; }
.xsyx-ghost:hover { filter: brightness(1.05); transform: translateY(-1px); }
.xsyx-ghost:focus-visible { outline: 2px solid var(--x-jade); outline-offset: 2px; }
.xsyx-setup-summary { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
.xsyx-sum-chip { font-size: 11.5px; color: var(--x-text-2); background: var(--x-sunken); border: 1px solid var(--x-hairline); border-radius: 999px; padding: 3px 10px; font-variant-numeric: tabular-nums; }
.xsyx-sum-chip b { color: var(--x-text); font-weight: 700; }
.xsyx-cta { width: 100%; margin-top: 16px; appearance: none; border: none; border-radius: 13px; padding: 12px 16px; background: #b4453a; color: #fbf5e9; font-family: var(--x-body); font-size: 15px; font-weight: 700; letter-spacing: 3px; cursor: pointer; box-shadow: 0 12px 22px -14px rgba(180,69,58,.9), inset 0 1px 0 rgba(255,255,255,.18); transition: transform .12s ease, filter .15s ease; }
.xsyx-cta:hover { filter: brightness(1.06); }
.xsyx-cta:active { transform: translateY(1px) scale(.995); }
.xsyx-cta:focus-visible { outline: 2px solid var(--x-text); outline-offset: 3px; }
.xsyx-setup-error { margin-top: 10px; font-size: 12.5px; color: var(--dsw-alias-state-error-primary, #c0392b); min-height: 18px; line-height: 1.5; }
.xsyx-setup-foot { margin-top: 10px; font-size: 11.5px; color: var(--x-text-2); line-height: 1.7; }

/* ---- 境界等级与突破 v0.2.0 ---- */
.xsyx-realm-id { display: flex; flex-direction: column; gap: 4px; }
.xsyx-realm-level { font-size: 12px; color: var(--x-text-2); display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.xsyx-level-badge { font-size: 11px; font-weight: 700; letter-spacing: .5px; padding: 2px 8px; border-radius: 999px; color: var(--x-gold-ink); background: color-mix(in srgb, #c08a2e 13%, transparent); font-variant-numeric: tabular-nums; white-space: nowrap; }
.xsyx-break { margin-top: 12px; padding: 16px 20px; display: flex; align-items: center; justify-content: space-between; gap: 16px 22px; flex-wrap: wrap; border-color: color-mix(in srgb, #c08a2e 45%, var(--x-hairline)); background: linear-gradient(135deg, color-mix(in srgb, #c08a2e 10%, var(--x-card)), var(--x-card) 60%); }
.xsyx-break-main { flex: 1; min-width: 240px; }
.xsyx-break-title { font-family: var(--x-display); font-size: 19px; font-weight: 700; letter-spacing: 1px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.xsyx-break-tag { font-family: var(--x-body); font-size: 11px; font-weight: 700; color: #fff7e8; background: #b4453a; border-radius: 999px; padding: 2px 9px; letter-spacing: 1.5px; }
.xsyx-break-text { margin-top: 6px; font-size: 12.5px; line-height: 1.7; color: var(--x-text-2); }
.xsyx-break-text b { color: var(--x-text); font-weight: 600; }
.xsyx-break-side { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
.xsyx-break-chance { font-family: var(--x-display); font-size: 26px; font-weight: 700; color: var(--x-gold-ink); line-height: 1; text-align: right; font-variant-numeric: tabular-nums; }
.xsyx-break-chance small { font-family: var(--x-body); font-size: 11px; color: var(--x-text-2); font-weight: 500; display: block; text-align: right; margin-top: 3px; letter-spacing: .5px; }
.xsyx-btn.xsyx-btn-inline { width: auto; margin-top: 0; padding: 10px 22px; font-size: 13.5px; letter-spacing: 2px; background: #b4453a; box-shadow: 0 12px 22px -14px rgba(180,69,58,.85), inset 0 1px 0 rgba(255,255,255,.18); }
.xsyx-break-msg { margin-top: 8px; font-size: 12.5px; line-height: 1.6; }
.xsyx-break-msg.ok { color: var(--x-jade-ink); font-weight: 600; }
.xsyx-break-msg.bad { color: var(--x-cinnabar-ink); font-weight: 600; }
.xsyx-break-result { margin-top: 12px; display: flex; align-items: flex-start; gap: 9px; padding: 11px 16px; border-radius: 13px; border: 1px solid; font-size: 13px; line-height: 1.6; font-weight: 600; }
.xsyx-break-result.ok { color: var(--x-jade-ink); border-color: color-mix(in srgb, #2f8f6b 40%, var(--x-hairline)); background: color-mix(in srgb, #2f8f6b 8%, var(--x-card)); }
.xsyx-break-result.bad { color: var(--x-cinnabar-ink); border-color: color-mix(in srgb, #b4453a 40%, var(--x-hairline)); background: color-mix(in srgb, #b4453a 8%, var(--x-card)); }
.xsyx-break-result-dot { flex: none; width: 7px; height: 7px; margin-top: .52em; border-radius: 50%; background: currentColor; }

/* ---- 修为统计 v0.2.0 ---- */
.xsyx-stats-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.xsyx-big { padding: 18px 20px 16px; display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.xsyx-big-value { font-family: var(--x-display); font-size: 34px; font-weight: 700; line-height: 1.15; font-variant-numeric: tabular-nums; color: var(--x-text); display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
.xsyx-big-value small { font-family: var(--x-body); font-size: 12px; font-weight: 500; color: var(--x-text-2); letter-spacing: .4px; }
.xsyx-big-value.is-bonus { color: var(--x-gold-ink); }
.xsyx-big-sub { font-size: 12px; color: var(--x-text-2); line-height: 1.65; }
.xsyx-stats-card { padding: 18px 20px 14px; margin-top: 12px; }
.xsyx-split { display: flex; height: 10px; border-radius: 999px; overflow: hidden; background: var(--x-sunken); box-shadow: inset 0 0 0 1px var(--x-hairline); }
.xsyx-split-base { height: 100%; background: #2f8f6b; }
.xsyx-split-bonus { height: 100%; background: #c08a2e; }
.xsyx-legend-row { display: flex; gap: 16px; flex-wrap: wrap; margin: 8px 0 6px; font-size: 11.5px; color: var(--x-text-2); }
.xsyx-legend-row span { display: inline-flex; align-items: center; gap: 6px; }
.xsyx-dot { width: 9px; height: 9px; border-radius: 3px; display: inline-block; }
.xsyx-dot.is-base { background: #2f8f6b; }
.xsyx-dot.is-bonus { background: #c08a2e; }
.xsyx-table { width: 100%; border-collapse: collapse; font-size: 12.5px; font-variant-numeric: tabular-nums; }
.xsyx-table th, .xsyx-table td { padding: 8px 0; text-align: right; border-bottom: 1px dashed var(--x-hairline); }
.xsyx-table th:first-child, .xsyx-table td:first-child { text-align: left; }
.xsyx-table td { font-weight: 600; color: var(--x-text); }
.xsyx-table thead th { color: var(--x-text-2); font-weight: 600; font-size: 11.5px; letter-spacing: .5px; }
.xsyx-table tbody th { color: var(--x-text-2); font-weight: 500; }
.xsyx-table tr:last-child td, .xsyx-table tr:last-child th { border-bottom: none; }
.xsyx-table .is-bonus { color: var(--x-gold-ink); }
.xsyx-bonus-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.xsyx-bonus-list li { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px dashed var(--x-hairline); font-size: 13px; color: var(--x-text-2); }
.xsyx-bonus-list li b { color: var(--x-gold-ink); font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
.xsyx-bonus-list li.is-total { border-bottom: none; padding-bottom: 2px; color: var(--x-text); font-weight: 600; }
.xsyx-rule-list { margin-top: 14px; }
.xsyx-rule-list ul { list-style: none; margin: 8px 0 0; padding: 0; display: flex; flex-direction: column; gap: 9px; }
.xsyx-rule-list ul li { position: relative; padding-left: 13px; font-size: 12.5px; line-height: 1.65; color: var(--x-text-2); }
.xsyx-rule-list ul li::before { content: ""; position: absolute; left: 0; top: .62em; width: 5px; height: 5px; border-radius: 50%; background: var(--x-jade); }

@media (max-width: 860px) {
  .xsyx-setup-grid { grid-template-columns: 1fr; gap: 6px; }
}
@media (max-width: 640px) {
  .xsyx-setup { padding: 16px 15px 18px; }
  .xsyx-setup-banner { height: 150px; border-radius: 18px; }
  .xsyx-stats-grid { grid-template-columns: 1fr; }
  .xsyx-big-value { font-size: 28px; }
  .xsyx-break { padding: 14px 15px; }
  .xsyx-break-side { flex-direction: row; align-items: center; flex-wrap: wrap; align-self: stretch; justify-content: space-between; }
  .xsyx-break-chance { text-align: left; font-size: 22px; }
  .xsyx-break-chance small { text-align: left; }
}
@media (max-width: 400px) {
  .xsyx-locs { grid-template-columns: 1fr; }
}
.xsyx-table tr.xsyx-table-total th, .xsyx-table tr.xsyx-table-total td { color: var(--x-text); font-weight: 700; border-bottom: none; padding-top: 12px; }
.xsyx-split-note { margin-top: 12px; font-size: 12px; color: var(--x-text-2); line-height: 1.7; }
.xsyx-stats-card .xsyx-rule-list { margin-top: 14px; }
.xsyx-field-head .xsyx-ghost { margin-top: 0; align-self: center; }

/* ---- 开始/暂停开关与洞府经营 v0.3.0 ---- */
.xsyx-run { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: flex-end; }
.xsyx-run-btn { appearance: none; font-family: var(--x-body); font-size: 13px; font-weight: 700; letter-spacing: 1px; border-radius: 999px; padding: 8px 18px; cursor: pointer; border: 1px solid transparent; color: #fbf5e9; background: #2f8f6b; box-shadow: 0 10px 18px -12px rgba(47,143,107,.9), inset 0 1px 0 rgba(255,255,255,.18); transition: transform .12s ease, filter .15s ease; white-space: nowrap; }
.xsyx-run-btn:hover { filter: brightness(1.06); }
.xsyx-run-btn:active { transform: translateY(1px); }
.xsyx-run-btn:focus-visible { outline: 2px solid var(--x-text); outline-offset: 3px; }
.xsyx-run-btn.is-pause { background: var(--x-card); color: var(--x-text); border-color: var(--x-hairline); box-shadow: none; }
.xsyx-run-btn:disabled { opacity: .65; cursor: progress; }
.xsyx-status.is-idle { color: var(--x-text-2); }
.xsyx-status.is-idle .xsyx-status-dot { background: #9aa3a0; box-shadow: 0 0 0 4px color-mix(in srgb, #9aa3a0 18%, transparent); animation: none; }
.xsyx-talent-loc { border-color: color-mix(in srgb, #2f8f6b 40%, var(--x-hairline)); background: linear-gradient(180deg, color-mix(in srgb, #2f8f6b 7%, var(--x-card)), var(--x-card)); }
.xsyx-talent-loc .xsyx-talent-glyph { background: #2f8f6b; box-shadow: inset 0 0 0 2px rgba(255,255,255,.22), 0 10px 18px -12px rgba(47,143,107,.85); }
.xsyx-up { margin-top: 12px; padding: 16px 20px 14px; }
.xsyx-up-wallet { font-size: 12px; color: var(--x-text-2); white-space: nowrap; }
.xsyx-up-wallet b { color: var(--x-gold-ink); font-weight: 700; font-size: 15px; font-variant-numeric: tabular-nums; margin-left: 4px; }
.xsyx-up-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.xsyx-up-row { display: flex; align-items: center; gap: 12px; padding: 12px 13px; border-radius: 14px; border: 1px solid var(--x-hairline); background: var(--x-bg); min-width: 0; flex-wrap: wrap; }
.xsyx-talent-glyph.xsyx-up-glyph { width: 38px; height: 38px; font-size: 20px; border-radius: 9px; background: #b4453a; }
.xsyx-talent-glyph.xsyx-up-glyph.is-loc { background: #2f8f6b; box-shadow: inset 0 0 0 1.5px rgba(255,255,255,.22); }
.xsyx-up-main { flex: 1; min-width: 150px; display: flex; flex-direction: column; gap: 3px; }
.xsyx-up-title { font-size: 13.5px; font-weight: 700; color: var(--x-text); display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.xsyx-up-lv { font-size: 10.5px; font-weight: 700; letter-spacing: .5px; color: var(--x-jade-ink); background: var(--x-jade-soft); padding: 1px 8px; border-radius: 999px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.xsyx-up-line { font-size: 12.5px; color: var(--x-text-2); font-variant-numeric: tabular-nums; }
.xsyx-up-line b { color: var(--x-gold-ink); font-weight: 700; }
.xsyx-up-note { font-size: 11px; color: var(--x-text-2); line-height: 1.5; }
.xsyx-up-btn { appearance: none; font-family: var(--x-body); font-size: 12.5px; font-weight: 700; letter-spacing: .5px; color: #fbf5e9; background: #2f8f6b; border: none; border-radius: 10px; padding: 8px 13px; cursor: pointer; white-space: nowrap; box-shadow: 0 8px 14px -10px rgba(47,143,107,.9); transition: filter .15s ease, transform .12s ease; }
.xsyx-up-btn:hover { filter: brightness(1.06); }
.xsyx-up-btn:active { transform: translateY(1px); }
.xsyx-up-btn:focus-visible { outline: 2px solid var(--x-text); outline-offset: 2px; }
.xsyx-up-btn:disabled { opacity: .5; cursor: not-allowed; box-shadow: none; filter: saturate(.5); }
.xsyx-up-note-wrap { margin-top: 10px; font-size: 11.5px; color: var(--x-text-2); line-height: 1.65; }
.xsyx-up-error { margin-top: 8px; font-size: 12px; color: var(--dsw-alias-state-error-primary, #c0392b); }
@media (max-width: 860px) { .xsyx-up-grid { grid-template-columns: 1fr; } }
@media (max-width: 640px) { .xsyx-up { padding: 14px 15px 12px; } .xsyx-head-side { width: 100%; align-items: flex-start; } .xsyx-run { justify-content: flex-start; } }
`

    /* ---------------- 工具函数 ---------------- */
    function fmtNum(n) {
      const v = Number(n) || 0
      try { return v.toLocaleString('zh-CN') } catch { return String(v) }
    }
    function pad2(n) { return String(n).padStart(2, '0') }
    function seconds(ms) { return Math.max(1, Math.round((Number(ms) || 0) / 1000)) }
    function hours(ms) { return Math.max(1, Math.round((Number(ms) || 0) / 3600000)) }
    function percent(v) { return Math.round(Math.max(0, Math.min(1, Number(v) || 0)) * 100) }
    function plainRate(rate) {
      const v = Math.round((Number(rate) || 0) * 1000) / 10
      return v + '%'
    }
    function pctRate(rate) {
      const v = Math.round((Number(rate) || 0) * 1000) / 10
      return (v > 0 ? '+' : '') + v + '%'
    }
    function fmtTick(v) {
      const n = Number(v) || 0
      return Number.isInteger(n) ? String(n) : (Math.round(n * 100) / 100).toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
    }
    function gradeClass(grade) {
      if (grade === '仙品') return 'g3'
      if (grade === '上品') return 'g2'
      if (grade === '良品') return 'g1'
      return 'g0'
    }
    const SCENE_CAPTIONS = {
      tingyu: '雨打芭蕉，一呼一吸',
      zhuying: '竹风穿堂，气自往来',
      lingquan: '灵泉汩汩，浊气自去',
      yunhai: '云海无边，心自逍遥',
    }
    function pickTalent(talents, avoidId) {
      const list = Array.isArray(talents) ? talents : []
      if (list.length === 0) return null
      let pool = list
      if (avoidId && list.length > 1) {
        const rest = list.filter((t) => t.id !== avoidId)
        if (rest.length > 0) pool = rest
      }
      const weights = pool.map((t) => Math.max(0, Number(t.weight) || 0))
      const total = weights.reduce((a, b) => a + b, 0)
      if (total <= 0) return pool[Math.floor(Math.random() * pool.length)]
      let roll = Math.random() * total
      for (let i = 0; i < pool.length; i++) {
        roll -= weights[i]
        if (roll < 0) return pool[i]
      }
      return pool[pool.length - 1]
    }
    function pickLocation(locations, avoidId) {
      const list = Array.isArray(locations) ? locations : []
      if (list.length === 0) return null
      let pool = list
      if (avoidId && list.length > 1) {
        const rest = list.filter((l) => l.id !== avoidId)
        if (rest.length > 0) pool = rest
      }
      return pool[Math.floor(Math.random() * pool.length)]
    }
    function cnDate(key) {
      const parts = String(key).split('-').map(Number)
      if (parts.length !== 3) return String(key)
      return parts[1] + '月' + parts[2] + '日'
    }
    function weekdayOf(key) {
      const parts = String(key).split('-').map(Number)
      if (parts.length !== 3) return ''
      const wd = new Date(parts[0], parts[1] - 1, parts[2], 12).getDay()
      return '周' + ['日', '一', '二', '三', '四', '五', '六'][wd]
    }
    function fmtDuration(ms) {
      const total = Math.max(0, Math.round((Number(ms) || 0) / 1000))
      if (total < 60) return total + ' 秒'
      const m = Math.floor(total / 60)
      const s = total % 60
      if (m < 60) return s ? m + ' 分 ' + s + ' 秒' : m + ' 分'
      return Math.floor(m / 60) + ' 小时 ' + (m % 60) + ' 分'
    }
    function fmtWhen(ts, now) {
      const d = new Date(Number(ts) || 0)
      const n = new Date(Number(now) || Date.now())
      const hm = pad2(d.getHours()) + ':' + pad2(d.getMinutes())
      const sameDay = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate()
      if (sameDay) return '今天 ' + hm
      const md = (d.getMonth() + 1) + '月' + d.getDate() + '日'
      return (d.getFullYear() === n.getFullYear() ? md : d.getFullYear() + '年' + md) + ' ' + hm
    }
    async function postJson(url, body) {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
        credentials: 'same-origin',
      })
      let data = null
      try { data = await res.json() } catch { data = null }
      if (!res.ok) throw new Error((data && data.error) || ('HTTP ' + res.status))
      return data
    }

    /* ---------------- 侧栏图标 ---------------- */
    function Icon({ size = 20 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
        style: { display: 'block' },
      },
        h('circle', { cx: 12, cy: 6.8, r: 2.2 }),
        h('path', { d: 'M5.1 10.4a8.4 8.4 0 0 1 13.8 0', opacity: 0.55 }),
        h('path', { d: 'M7.7 18.1c.3-3.9 1.8-5.9 4.3-5.9s4 2 4.3 5.9' }),
        h('path', { d: 'M4.2 18.3c2.5-.8 5.1-1.1 7.8-1.1s5.3.3 7.8 1.1' }),
        h('path', { d: 'M9.6 18.9c.7.5 1.5.8 2.4.8s1.7-.3 2.4-.8', opacity: 0.7 })
      )
    }

    /* ---------------- 洞府画卷 ---------------- */
    function Scene() {
      return h('svg', {
        className: 'xsyx-scene', viewBox: '0 0 960 330', preserveAspectRatio: 'xMidYMid slice',
        'aria-hidden': 'true', focusable: 'false',
      },
        h('defs', null,
          h('linearGradient', { id: 'xsyx-sky', x1: '0', y1: '0', x2: '0', y2: '1' },
            h('stop', { offset: '0%', stopColor: '#e7d8bc' }),
            h('stop', { offset: '55%', stopColor: '#f4ead6' }),
            h('stop', { offset: '100%', stopColor: '#d7e2d4' })
          ),
          h('radialGradient', { id: 'xsyx-sun', cx: '50%', cy: '50%', r: '50%' },
            h('stop', { offset: '0%', stopColor: '#fbe7b4' }),
            h('stop', { offset: '62%', stopColor: '#f0c875' }),
            h('stop', { offset: '100%', stopColor: '#e7b25c' })
          ),
          h('radialGradient', { id: 'xsyx-halo', cx: '50%', cy: '50%', r: '50%' },
            h('stop', { offset: '0%', stopColor: '#f5dc9a', stopOpacity: '0.6' }),
            h('stop', { offset: '100%', stopColor: '#f5dc9a', stopOpacity: '0' })
          ),
          h('linearGradient', { id: 'xsyx-far', x1: '0', y1: '0', x2: '0', y2: '1' },
            h('stop', { offset: '0%', stopColor: '#b3c6b8' }),
            h('stop', { offset: '100%', stopColor: '#8aa596' })
          ),
          h('linearGradient', { id: 'xsyx-mid', x1: '0', y1: '0', x2: '0', y2: '1' },
            h('stop', { offset: '0%', stopColor: '#74988a' }),
            h('stop', { offset: '100%', stopColor: '#45685c' })
          ),
          h('linearGradient', { id: 'xsyx-water', x1: '0', y1: '0', x2: '0', y2: '1' },
            h('stop', { offset: '0%', stopColor: '#bccfc2' }),
            h('stop', { offset: '100%', stopColor: '#7e9c90' })
          ),
          h('linearGradient', { id: 'xsyx-rock', x1: '0', y1: '0', x2: '0', y2: '1' },
            h('stop', { offset: '0%', stopColor: '#3f5a50' }),
            h('stop', { offset: '100%', stopColor: '#1d2e29' })
          ),
          h('radialGradient', { id: 'xsyx-aura', cx: '50%', cy: '50%', r: '50%' },
            h('stop', { offset: '0%', stopColor: '#f7dc92', stopOpacity: '0.55' }),
            h('stop', { offset: '55%', stopColor: '#f7dc92', stopOpacity: '0.16' }),
            h('stop', { offset: '100%', stopColor: '#f7dc92', stopOpacity: '0' })
          ),
          h('linearGradient', { id: 'xsyx-mist', x1: '0', y1: '0', x2: '1', y2: '0' },
            h('stop', { offset: '0%', stopColor: '#fdf6e6', stopOpacity: '0' }),
            h('stop', { offset: '50%', stopColor: '#fdf6e6', stopOpacity: '0.75' }),
            h('stop', { offset: '100%', stopColor: '#fdf6e6', stopOpacity: '0' })
          )
        ),
        // 天空
        h('rect', { x: 0, y: 0, width: 960, height: 330, fill: 'url(#xsyx-sky)' }),
        // 日晕与太阳
        h('circle', { cx: 676, cy: 98, r: 122, fill: 'url(#xsyx-halo)' }),
        h('circle', { cx: 676, cy: 98, r: 46, fill: 'url(#xsyx-sun)' }),
        // 流云
        h('g', { className: 'xsyx-cloud-1', fill: '#fbf4e4' },
          h('ellipse', { cx: 198, cy: 88, rx: 66, ry: 7, opacity: 0.55 }),
          h('ellipse', { cx: 232, cy: 79, rx: 42, ry: 6, opacity: 0.45 }),
          h('ellipse', { cx: 118, cy: 96, rx: 34, ry: 5, opacity: 0.4 }),
          h('ellipse', { cx: 792, cy: 152, rx: 52, ry: 6, opacity: 0.38 }),
          h('ellipse', { cx: 832, cy: 144, rx: 30, ry: 5, opacity: 0.3 })
        ),
        // 飞鸟
        h('g', { fill: 'none', stroke: '#58695e', strokeWidth: 1.6, strokeLinecap: 'round', opacity: 0.6 },
          h('path', { d: 'M 372 74 q 9 -9 18 0 q 9 -9 18 0' }),
          h('path', { d: 'M 420 96 q 7 -7 14 0 q 7 -7 14 0' }),
          h('path', { d: 'M 340 104 q 5 -5 10 0 q 5 -5 10 0' })
        ),
        // 远山
        h('path', {
          d: 'M 0 214 L 64 178 L 112 196 L 168 150 L 224 190 L 286 132 L 338 176 L 398 148 L 452 186 L 514 142 L 572 182 L 632 158 L 700 196 L 760 166 L 826 200 L 884 172 L 960 206 L 960 330 L 0 330 Z',
          fill: 'url(#xsyx-far)', opacity: 0.6,
        }),
        // 中景山
        h('path', {
          d: 'M 0 252 C 40 238 70 210 104 214 C 140 218 160 246 196 242 C 238 236 262 194 302 200 C 338 206 356 238 392 236 C 430 232 470 204 508 214 C 548 224 560 246 604 240 C 646 234 680 208 720 214 C 758 220 784 244 824 238 C 866 232 902 212 960 228 L 960 330 L 0 330 Z',
          fill: 'url(#xsyx-mid)', opacity: 0.9,
        }),
        // 水面
        h('path', {
          d: 'M 0 288 C 160 276 320 292 480 284 C 640 276 800 292 960 282 L 960 330 L 0 330 Z',
          fill: 'url(#xsyx-water)', opacity: 0.95,
        }),
        // 水纹
        h('g', { fill: 'none', stroke: '#f2f6ec', strokeWidth: 1.4, strokeLinecap: 'round', opacity: 0.4 },
          h('path', { d: 'M 80 318 q 26 -5 52 0' }),
          h('path', { d: 'M 250 304 q 22 -4 44 0' }),
          h('path', { d: 'M 640 312 q 26 -5 52 0' }),
          h('path', { d: 'M 800 302 q 20 -4 40 0' })
        ),
        // 蒲团岩石
        h('path', {
          d: 'M 300 330 C 330 306 368 290 404 278 C 424 271 440 270 452 272 L 508 272 C 536 270 556 282 580 294 C 610 308 640 320 666 330 Z',
          fill: 'url(#xsyx-rock)',
        }),
        // 打坐的修士
        h('g', null,
          h('circle', { className: 'xsyx-aura', cx: 480, cy: 190, r: 92, fill: 'url(#xsyx-aura)' }),
          h('circle', { className: 'xsyx-halo', cx: 480, cy: 188, r: 58, fill: 'none', stroke: '#f0d489', strokeWidth: 3, opacity: 0.55 }),
          h('ellipse', { cx: 480, cy: 270, rx: 58, ry: 8, fill: '#14201d', opacity: 0.45 }),
          h('path', { d: 'M 430 268 C 446 254 466 252 480 256 C 494 252 514 254 530 268 C 520 278 500 280 480 278 C 460 280 440 278 430 268 Z', fill: '#1d2b27' }),
          h('path', { d: 'M 452 266 C 452 240 458 222 470 214 C 475 211 485 211 490 214 C 502 222 508 240 508 266 C 496 272 464 272 452 266 Z', fill: '#24332e' }),
          h('path', { d: 'M 466 218 C 470 238 475 252 480 264 C 485 252 490 238 494 218', fill: 'none', stroke: '#b4453a', strokeWidth: 3.5, strokeLinecap: 'round', opacity: 0.85 }),
          h('circle', { cx: 455, cy: 262, r: 5.5, fill: '#2f403a' }),
          h('circle', { cx: 505, cy: 262, r: 5.5, fill: '#2f403a' }),
          h('circle', { cx: 480, cy: 194, r: 17, fill: '#22302b' }),
          h('circle', { cx: 480, cy: 176, r: 6.5, fill: '#22302b' }),
          h('line', { x1: 473, y1: 176, x2: 487, y2: 176, stroke: '#d9b36a', strokeWidth: 2, strokeLinecap: 'round' }),
          h('g', { fill: 'none', stroke: '#e6d6b4', strokeWidth: 1.4, strokeLinecap: 'round', opacity: 0.85 },
            h('path', { d: 'M 472.5 196 q 3 2.4 6 0' }),
            h('path', { d: 'M 481.5 196 q 3 2.4 6 0' })
          )
        ),
        // 雾气
        h('ellipse', { cx: 480, cy: 266, rx: 390, ry: 20, fill: 'url(#xsyx-mist)', opacity: 0.6 }),
        h('ellipse', { cx: 200, cy: 276, rx: 230, ry: 13, fill: 'url(#xsyx-mist)', opacity: 0.45 }),
        // 摸鱼的锦鲤
        h('g', { transform: 'translate(150 306)' },
          h('g', { className: 'xsyx-koi' },
            h('ellipse', { cx: 0, cy: 0, rx: 13, ry: 5, fill: '#d98a3d' }),
            h('path', { d: 'M 11 0 L 22 -6 L 19 0 L 22 6 Z', fill: '#e2a052' }),
            h('path', { d: 'M -2 -4 q 4 -5 8 -3', fill: 'none', stroke: '#e2a052', strokeWidth: 2, strokeLinecap: 'round' }),
            h('circle', { cx: -8, cy: -1.2, r: 1.2, fill: '#3a2a18' }),
            h('ellipse', { cx: 0, cy: 10, rx: 19, ry: 3, fill: 'none', stroke: '#f4efe2', strokeWidth: 1.2, opacity: 0.35 })
          )
        ),
        // 岸边芦苇
        h('g', { fill: 'none', stroke: '#2f4a40', strokeWidth: 2, strokeLinecap: 'round', opacity: 0.8 },
          h('g', { className: 'xsyx-reed' },
            h('path', { d: 'M 70 330 C 72 300 80 286 92 272' }),
            h('path', { d: 'M 86 330 C 84 304 78 292 72 284' }),
            h('path', { d: 'M 100 330 C 102 310 112 298 118 288' })
          ),
          h('g', { className: 'xsyx-reed', style: { animationDelay: '1.2s' } },
            h('path', { d: 'M 884 330 C 882 304 874 290 862 276' }),
            h('path', { d: 'M 898 330 C 900 308 906 296 912 286' }),
            h('path', { d: 'M 868 330 C 868 312 862 300 856 292' })
          )
        )
      )
    }

    function Hero({ snap }) {
      const active = snap.activeTasks > 0
      const running = Boolean(snap.running)
      const s = snap.setup
      const loc = s && s.location ? s.location : null
      const r = snap.realm
      const particles = [[12, '0s', 5], [26, '1.4s', 3], [44, '2.6s', 4], [58, '0.8s', 6], [72, '2.1s', 3], [84, '3.2s', 5], [36, '3.8s', 3]]
      const caption = (loc && SCENE_CAPTIONS[loc.id]) || '一呼一吸，皆是修为'
      const chipText = !running ? '静修未启 · 待开始' : (active ? '任务中 · 双倍修炼' : (r.readyBreakthrough ? '九层圆满 · 待突破' : '吐纳中'))
      const chipHot = running && (active || r.readyBreakthrough)
      return h('section', { className: 'xsyx-hero', 'aria-label': '洞府画卷' },
        h(Scene),
        h('div', { className: 'xsyx-particles', 'aria-hidden': 'true' },
          particles.map((p, i) => h('span', {
            key: i,
            style: { left: p[0] + '%', animationDelay: p[1], width: p[2] + 'px', height: p[2] + 'px' },
          }))
        ),
        h('div', { className: 'xsyx-hero-top' },
          h('span', { className: 'xsyx-chip' }, loc ? (loc.glyph + ' ' + loc.name + ' · ' + r.name) : r.name),
          h('span', { className: 'xsyx-chip' + (chipHot ? ' xsyx-chip-hot' : '') }, chipText)
        ),
        h('div', { className: 'xsyx-hero-caption', 'aria-hidden': 'true' }, caption)
      )
    }

    function RealmStrip({ snap, onBreakthrough, busy, message }) {
      const r = snap.realm
      const bt = snap.breakthrough
      const c = snap.consts
      const pct = percent(r.progress)
      const nextText = r.next
        ? (r.next.kind === 'layer' ? '距 ' + r.next.name + ' 还差 ' + fmtNum(r.toNext) : '九层圆满 · 待突破至 ' + r.next.name)
        : '已臻圆满'
      const footText = r.next
        ? (r.next.kind === 'layer'
          ? '下一层 · ' + r.next.name + '（累计 ' + fmtNum(r.next.at) + ' 修为）'
          : '本境终点 ' + fmtNum(r.realmEnd) + ' 修为 · 突破成功才可进入' + r.next.name)
        : '混元境圆满 · 修为 ' + fmtNum(r.maxXp)
      const last = bt.last
      return h(React.Fragment, null,
        h('section', { className: 'xsyx-realm xsyx-card' },
          h('div', { className: 'xsyx-realm-id' },
            h('div', { className: 'xsyx-eyebrow' }, '当前境界'),
            h('div', { className: 'xsyx-realm-name' }, r.name, h('span', { className: 'xsyx-realm-idx' }, '第 ' + (r.index + 1) + ' / ' + c.realms + ' 境')),
            h('div', { className: 'xsyx-realm-level' },
              h('span', { className: 'xsyx-level-badge' }, 'Lv.' + r.level + ' / ' + r.maxLevel),
              h('span', null, r.layerLabel + ' · 本境共 ' + c.layers + ' 层')
            )
          ),
          h('div', { className: 'xsyx-realm-bar-wrap' },
            h('div', { className: 'xsyx-bar-row' },
              h('span', null, '修为 ', h('strong', null, fmtNum(snap.xp))),
              h('span', null, nextText)
            ),
            h('div', {
              className: 'xsyx-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100,
              'aria-valuenow': pct, 'aria-label': r.next && r.next.kind === 'layer' ? '当前层进度' : '本境修为进度',
            }, h('div', { className: 'xsyx-bar-fill', style: { width: pct + '%' } })),
            h('div', { className: 'xsyx-bar-foot' }, footText)
          )
        ),
        message ? h('div', { className: 'xsyx-break-result ' + (message.ok ? 'ok' : 'bad'), role: 'status' },
          h('span', { className: 'xsyx-break-result-dot', 'aria-hidden': 'true' }),
          h('span', null, message.text)
        ) : null,
        r.readyBreakthrough ? h('section', { className: 'xsyx-break xsyx-card', role: 'region', 'aria-label': '境界突破' },
          h('div', { className: 'xsyx-break-main' },
            h('div', { className: 'xsyx-break-title' }, h('span', { className: 'xsyx-break-tag' }, '瓶颈'), '叩问' + bt.nextName),
            h('div', { className: 'xsyx-break-text' },
              '九层圆满，只差临门一脚。成功率 ', h('b', null, plainRate(bt.chance)),
              '；失败将损失本境 ', h('b', null, plainRate(c.breakthroughLoss)), ' 修为（退回本境 ', h('b', null, Math.round((1 - c.breakthroughLoss) * 100) + '%'), ' 处），但下次成功率 ', h('b', null, '+' + plainRate(c.breakthroughPity)),
              '，最高 ', h('b', null, plainRate(c.breakthroughMax)), '。',
              bt.fails > 0 ? ' 已失败 ' + bt.fails + ' 次，气运正在攒着。' : ''
            ),
            (!message && last) ? h('div', { className: 'xsyx-break-msg ' + (last.success ? 'ok' : 'bad') },
              last.success ? ('上一次突破成功 · 已入' + last.to) : ('上一次突破失败 · 损失 ' + fmtNum(last.lost) + ' 修为')
            ) : null
          ),
          h('div', { className: 'xsyx-break-side' },
            h('div', { className: 'xsyx-break-chance' }, plainRate(bt.chance), h('small', null, '本次成功率' + (bt.attempts > 0 ? ' · 已尝试 ' + bt.attempts + ' 次' : ''))),
            h('button', { type: 'button', className: 'xsyx-btn xsyx-btn-inline', disabled: !!busy, onClick: onBreakthrough }, busy === 'breakthrough' ? '叩问中…' : '尝试突破')
          )
        ) : null
      )
    }

    function StatCard({ icon, label, value, unit, sub }) {
      return h('div', { className: 'xsyx-stat xsyx-card' },
        h('div', { className: 'xsyx-stat-label' }, h('span', { className: 'xsyx-stat-glyph', 'aria-hidden': 'true' }, icon), label),
        h('div', { className: 'xsyx-stat-value' }, value, unit ? h('span', { className: 'xsyx-stat-unit' }, unit) : null),
        sub ? h('div', { className: 'xsyx-stat-sub' }, sub) : null
      )
    }

    function EmptyState({ glyph, title, text }) {
      return h('div', { className: 'xsyx-empty' },
        h('div', { className: 'xsyx-empty-glyph', 'aria-hidden': 'true' }, glyph),
        h('div', { className: 'xsyx-empty-title' }, title),
        h('div', { className: 'xsyx-empty-text' }, text)
      )
    }

    function UpgradeCard({ snap, onUpgrade, busy, error }) {
      const s = snap.setup
      const wallet = Number(snap.wallet) || 0
      const rows = [
        { kind: 'location', label: '修炼地点', item: s.location },
        { kind: 'talent', label: '天赋', item: s.talent },
      ]
      return h('section', { className: 'xsyx-card xsyx-up', 'aria-label': '洞府经营' },
        h('div', { className: 'xsyx-card-head' },
          h('h2', { className: 'xsyx-h2' }, '洞府经营'),
          h('span', { className: 'xsyx-up-wallet' }, '可用修为', h('b', { className: 'xsyx-wallet' }, fmtNum(wallet)))
        ),
        h('div', { className: 'xsyx-up-grid' }, rows.map(({ kind, label, item }) => {
          if (!item) return null
          const maxed = item.nextBonus == null
          const affordable = Boolean(item.canUpgrade)
          return h('div', { key: kind, className: 'xsyx-up-row' },
            h('span', { className: 'xsyx-talent-glyph xsyx-up-glyph' + (kind === 'location' ? ' is-loc' : ''), 'aria-hidden': 'true' }, item.glyph),
            h('div', { className: 'xsyx-up-main' },
              h('div', { className: 'xsyx-up-title' }, label + ' · ' + item.name,
                h('span', { className: 'xsyx-up-lv' }, 'Lv.' + item.level + ' / ' + item.maxLevel)),
              h('div', { className: 'xsyx-up-line' }, '当前加成 ', h('b', null, pctRate(item.bonus)),
                maxed ? ' · 已满级' : (' → 下一级 ' + pctRate(item.nextBonus))),
              h('div', { className: 'xsyx-up-note' }, '升级只增加加成修为，不改变日历颜色')
            ),
            h('button', {
              type: 'button', className: 'xsyx-up-btn', disabled: !!busy || maxed || !affordable,
              title: maxed ? '已满级' : (affordable ? '' : '可用修为不足'),
              onClick: () => { if (typeof onUpgrade === 'function') onUpgrade(kind) },
            }, maxed ? '已满级' : ('升级 · ' + fmtNum(item.upgradeCost) + ' 修为'))
          )
        })),
        h('div', { className: 'xsyx-up-note-wrap' }, '每笔入账的修为都会同时计入「可用修为」。升级带来的额外收益只进加成修为，修仙日历仍按基础修为着色。'),
        error ? h('div', { className: 'xsyx-up-error', role: 'alert' }, error) : null
      )
    }

    function HomeTab({ snap, onBreakthrough, onUpgrade, busy, breakMsg, upgradeError }) {
      const t = snap.today
      const totals = snap.totals
      const c = snap.consts
      const s = snap.setup
      const tasks = snap.recentTasks || []
      const tips = [
        ['修炼开关', '完成入道设定后，点右上角「开始修炼」才会开始计时：每 ' + seconds(c.tickMs) + ' 秒 +' + c.tickXp + ' 基础修为（任务中 ×2）。关闭或重开 Harness 后需重新点开始；未开始修炼时不计收益，也不结算任务历练与奇遇。'],
        ['任务双倍', '修炼中执行任务：打坐修为 ×2；任务完成结算的历练修为也 ×2；天赋与地点加成再作用于其上。未开始修炼时任务不结算。'],
        ['境界与突破', '共 ' + c.realms + ' 境 × ' + c.layers + ' 层 = ' + c.maxLevel + ' 级。每境九层圆满后会卡在瓶颈，必须突破成功才能进入下一境；成功率基础 ' + plainRate(c.breakthroughBase) + '、每重境 −' + plainRate(c.breakthroughStep) + '，失败损失本境 ' + plainRate(c.breakthroughLoss) + ' 修为，但下次成功率 +' + plainRate(c.breakthroughPity) + '。'],
        ['奇遇与日历', '完成任务有 ' + Math.round(c.triggerChance * 100) + '% 概率触发奇遇，修为在动态区间内随机取整，同样享受加成。修仙日历只按「基础修为」着色，加成修为不计入颜色，单独看「修为统计」。'],
        ['洞府经营', '地点与天赋可用「可用修为」升级，最高 ' + c.upgradeMaxLevel + ' 级：地点每级 +' + plainRate(c.locationUpgradeStep) + '，天赋每级 +' + plainRate(c.talentUpgradeStep) + '。升级带来的收益全部计入加成修为，日历颜色仍只按基础修为着色。'],
      ]
      return h(React.Fragment, null,
        h(Hero, { snap }),
        h(RealmStrip, { snap, onBreakthrough, busy, message: breakMsg }),
        h(UpgradeCard, { snap, onUpgrade, busy, error: upgradeError }),
        h('div', { className: 'xsyx-stats' },
          h(StatCard, { icon: '今', label: '今日修为', value: fmtNum(t.xp), sub: '基础 ' + fmtNum(t.base) + ' · 加成 +' + fmtNum(t.bonus) }),
          h(StatCard, { icon: '续', label: '连续修炼', value: fmtNum(snap.streak.current), unit: '天', sub: '最长 ' + snap.streak.best + ' 天' }),
          h(StatCard, { icon: '炼', label: '完成任务', value: fmtNum(totals.tasks), unit: '次', sub: '历练结算 ×2' }),
          h(StatCard, {
            icon: '缘', label: '奇遇降临', value: fmtNum(totals.events), unit: '次',
            sub: totals.pending > 0 ? '待收机缘 ' + totals.pending + ' 份' : '机缘随任务而至',
          })
        ),
        h('div', { className: 'xsyx-cols' },
          h('section', { className: 'xsyx-card xsyx-list-card' },
            h('div', { className: 'xsyx-card-head' },
              h('h2', { className: 'xsyx-h2' }, '最近历练'),
              h('span', { className: 'xsyx-hint' }, '基础与加成分开记 · 当前加成 ' + pctRate(s.bonusRate))
            ),
            tasks.length === 0
              ? h(EmptyState, { glyph: '静', title: '尚无历练记录', text: '去完成一个任务吧，历练与奇遇都会记在这里。' })
              : h('ul', { className: 'xsyx-task-list' }, tasks.map((task) => h('li', { key: task.id, className: 'xsyx-task' },
                  h('span', { className: 'xsyx-task-dot', 'aria-hidden': 'true' }),
                  h('div', { className: 'xsyx-task-main' },
                    h('div', { className: 'xsyx-task-label' }, task.label),
                    h('div', { className: 'xsyx-task-meta' }, '用时 ' + fmtDuration(task.durationMs) + ' · 调用工具 ' + task.tools + ' 次 · 基础 ' + fmtNum(task.base))
                  ),
                  h('div', { className: 'xsyx-task-xp' },
                    h('span', { className: 'xsyx-task-xp-main' }, '+' + fmtNum(task.xp)),
                    h('span', { className: 'xsyx-task-xp-tag' }, '加成 +' + fmtNum(task.bonus) + ' · ×2')
                  )
                )))
          ),
          h('section', { className: 'xsyx-card xsyx-tips-card' },
            h('div', { className: 'xsyx-card-head' }, h('h2', { className: 'xsyx-h2' }, '修行心法')),
            h('ol', { className: 'xsyx-tips' }, tips.map((tip, i) => h('li', { key: i },
              h('span', { className: 'xsyx-tip-no', 'aria-hidden': 'true' }, String(i + 1)),
              h('div', null,
                h('div', { className: 'xsyx-tip-title' }, tip[0]),
                h('div', { className: 'xsyx-tip-text' }, tip[1])
              )
            ))),
            h('div', { className: 'xsyx-save-note' }, '洞府自动存档 · 开始修炼后，关闭面板也会继续打坐（重开 Harness 需重新点开始）')
          )
        )
      )
    }

    function CalendarTab({ snap }) {
      const cal = snap.calendar
      const [selected, setSelected] = useState(cal.today)
      useEffect(() => {
        if (!cal.days.some((d) => d.date === selected)) setSelected(cal.today)
      }, [cal.today])
      const day = cal.days.find((d) => d.date === selected) || cal.days[cal.days.length - 1]
      const colStyle = { gridTemplateColumns: 'repeat(' + cal.weeks + ', var(--cell))' }
      return h(React.Fragment, null,
        h('div', { className: 'xsyx-stats' },
          h(StatCard, { icon: '年', label: cal.year.year + ' 年修为', value: fmtNum(cal.year.xp), sub: '基础 ' + fmtNum(cal.year.base) + ' · 加成 +' + fmtNum(cal.year.bonus) }),
          h(StatCard, { icon: '修', label: '本年修炼天数', value: fmtNum(cal.year.activeDays), unit: '天' }),
          h(StatCard, { icon: '续', label: '当前连续', value: fmtNum(cal.streak.current), unit: '天', sub: '最长 ' + cal.streak.best + ' 天' }),
          h(StatCard, { icon: '今', label: '今日修为', value: fmtNum(snap.today.xp), sub: '基础 ' + fmtNum(snap.today.base) + ' · 加成 +' + fmtNum(snap.today.bonus) })
        ),
        h('section', { className: 'xsyx-card xsyx-cal-card' },
          h('div', { className: 'xsyx-card-head' },
            h('h2', { className: 'xsyx-h2' }, '修仙日历'),
            h('span', { className: 'xsyx-hint' }, '近一年 · 颜色只按基础修为 · 点格子看明细')
          ),
          h('div', { className: 'xsyx-cal' },
            h('div', { className: 'xsyx-cal-scroll' },
              h('div', { className: 'xsyx-cal-inner' },
                h('div', { className: 'xsyx-cal-months-row' },
                  h('div', { className: 'xsyx-cal-spacer' }),
                  h('div', { className: 'xsyx-cal-months', style: colStyle },
                    (cal.monthLabels || []).map((m) => h('div', { key: m.col + '-' + m.label, className: 'xsyx-cal-month', style: { gridColumn: (m.col + 1) } }, m.label))
                  )
                ),
                h('div', { className: 'xsyx-cal-body' },
                  h('div', { className: 'xsyx-cal-weekdays', 'aria-hidden': 'true' },
                    cal.rowLabels.map((r, i) => h('span', { key: i }, r))
                  ),
                  h('div', { className: 'xsyx-cal-grid', role: 'group', 'aria-label': '修仙日历' },
                    cal.days.map((d) => h('button', {
                      key: d.date,
                      type: 'button',
                      className: 'xsyx-cal-cell lv' + d.level + (d.date === cal.today ? ' is-today' : '') + (d.date === selected ? ' is-sel' : ''),
                      title: cnDate(d.date) + ' · 基础修为 ' + fmtNum(d.base) + (d.bonus > 0 ? ' · 加成 +' + fmtNum(d.bonus) : ''),
                      'aria-label': cnDate(d.date) + weekdayOf(d.date) + '，基础修为 ' + d.base + (d.bonus > 0 ? '，加成修为 ' + d.bonus : '') + (d.date === selected ? '，已选中' : ''),
                      'aria-pressed': d.date === selected,
                      onClick: () => setSelected(d.date),
                    }))
                  )
                )
              )
            ),
            h('div', { className: 'xsyx-cal-foot' },
              h('span', { className: 'xsyx-hint' }, '颜色越深，表示当天获得的「基础修为」越多；加成修为不参与着色'),
              h('div', { className: 'xsyx-cal-legend', 'aria-hidden': 'true' },
                h('span', null, '少'),
                [0, 1, 2, 3, 4].map((lv) => h('span', { key: lv, className: 'xsyx-cal-cell lv' + lv })),
                h('span', null, '多')
              )
            ),
            h('div', { className: 'xsyx-day-detail', 'aria-live': 'polite' },
              h('div', { className: 'xsyx-day-date' },
                h('div', { className: 'xsyx-day-dnum' }, cnDate(day.date), day.date === cal.today ? h('span', { className: 'xsyx-today-tag' }, '今天') : null),
                h('div', { className: 'xsyx-day-week' }, weekdayOf(day.date))
              ),
              h('div', { className: 'xsyx-day-xp' },
                h('span', { className: 'xsyx-day-xp-label' }, '当日修为合计'),
                h('strong', null, '+' + fmtNum(day.xp))
              ),
              h('div', { className: 'xsyx-day-chips' },
                h('span', { className: 'xsyx-day-chip' }, '基础修为 ', h('b', null, fmtNum(day.base))),
                h('span', { className: 'xsyx-day-chip' }, '加成修为 ', h('b', null, '+' + fmtNum(day.bonus))),
                h('span', { className: 'xsyx-day-chip' }, '打坐 ', h('b', null, fmtNum(day.idle))),
                h('span', { className: 'xsyx-day-chip' }, '历练 ', h('b', null, fmtNum(day.task))),
                h('span', { className: 'xsyx-day-chip' }, '奇遇 ', h('b', null, fmtNum(day.event))),
                h('span', { className: 'xsyx-day-chip' }, '完成任务 ', h('b', null, fmtNum(day.tasks)), ' 次')
              ),
              day.xp === 0
                ? h('div', { className: 'xsyx-day-note' }, '这一天只摸了鱼，没有修炼记录。')
                : (day.base === 0 ? h('div', { className: 'xsyx-day-note' }, '当天只有加成修为，不计入日历颜色。') : null)
            )
          )
        )
      )
    }

    function AlgorithmCard({ consts, bonusRate }) {
      const c = consts
      const rate = bonusRate || 0
      return h('section', { className: 'xsyx-card xsyx-algo' },
        h('div', { className: 'xsyx-card-head' }, h('h2', { className: 'xsyx-h2' }, '机缘算法')),
        h('ol', { className: 'xsyx-algo-list' },
          h('li', null,
            h('b', null, '历练基数 B'),
            h('span', { className: 'xsyx-formula' }, 'B = ' + c.eventBase + ' + floor(秒数 ÷ 6) + 2 × 工具数'),
            '秒数取 1~1800，工具数取 0~200。'
          ),
          h('li', null,
            h('b', null, '境界倍率 M'),
            h('span', { className: 'xsyx-formula' }, 'M = 1 + ' + c.realmFactor + ' × 境界序号'),
            '序号 0 = 炼气期，11 = 混元境；每境 9 层，共 108 级。九层圆满后须突破成功才能进入下一境。'
          ),
          h('li', null,
            h('b', null, '机缘系数 K'),
            h('span', { className: 'xsyx-formula' }, 'K ∈ [' + c.luckMin + ', ' + c.luckMax + ']'),
            '每类奇遇自带一个 K 区间，在区间内均匀取值并保留两位小数。'
          ),
          h('li', null,
            h('b', null, '动态区间 [lo, hi]'),
            h('span', { className: 'xsyx-formula' }, 'C = B × M × K；lo = round(' + c.spreadLo + 'C)，hi = round(' + c.spreadHi + 'C)'),
            '区间内均匀随机取一个整数 C = 该次奇遇的「基础修为」。实际入账 = round(C × (1 + 当前加成 ' + pctRate(rate) + '))，多出来的部分记为加成修为。'
          ),
          h('li', null,
            h('b', null, '任务历练'),
            h('span', { className: 'xsyx-formula' }, '基数 = clamp(round(8 + 秒数 ÷ 10 + 1.5 × 工具数), ' + c.taskXpMin + ', ' + c.taskXpMax + ')'),
            '基础修为 = 基数 × 2，实际结算再乘 (1 + 当前加成 ' + pctRate(rate) + ')，多出来的是加成修为。任务执行期间，每 ' + seconds(c.tickMs) + ' 秒的基础打坐收益同样 ×2 并享受加成；奇遇不参与双倍。'
          )
        ),
        h('div', { className: 'xsyx-algo-note' }, '奇遇在任务正常完成时判定：有 ' + Math.round(c.triggerChance * 100) + '% 概率降临；连续 ' + c.pity + ' 次未降临，则下一次必定降临。')
      )
    }

    function EventsTab({ snap }) {
      const events = snap.events || []
      const rate = (snap.setup && snap.setup.bonusRate) || 0
      return h('div', { className: 'xsyx-events-layout' },
        h('section', { className: 'xsyx-card xsyx-events-card' },
          h('div', { className: 'xsyx-card-head' },
            h('h2', { className: 'xsyx-h2' }, '奇遇簿'),
            h('span', { className: 'xsyx-hint' }, '共 ' + fmtNum(snap.totals.events) + ' 次 · 最新在前 · 来自任务的奇遇享受 +' + pctRate(rate) + ' 加成')
          ),
          events.length === 0
            ? h(EmptyState, { glyph: '缘', title: '机缘未到', text: '完成任务时奇遇会自己找上门来。先把眼前的事做好，剩下的交给天意。' })
            : h('div', null, events.map((ev) => h('article', { key: ev.id, className: 'xsyx-event' },
                h('div', { className: 'xsyx-event-seal', 'aria-hidden': 'true' }, ev.glyph),
                h('div', { className: 'xsyx-event-body' },
                  h('div', { className: 'xsyx-event-head' },
                    h('span', { className: 'xsyx-event-title' }, ev.title),
                    h('span', { className: 'xsyx-event-when' }, fmtWhen(ev.at, snap.now))
                  ),
                  h('p', { className: 'xsyx-event-text' }, ev.text),
                  h('div', { className: 'xsyx-event-src' },
                    '来自任务：' + ev.source + ' · 区间 ' + ev.lo + ' ~ ' + ev.hi + ' 取 ' + ev.reward +
                    (ev.kind === 'fated' ? ' · 必出机缘' : '') +
                    (ev.bonus > 0 ? ' · 加成 +' + ev.bonus : '')
                  )
                ),
                h('div', { className: 'xsyx-event-reward' },
                  h('span', { className: 'xsyx-event-amount' }, '+' + fmtNum(ev.xp)),
                  h('span', { className: 'xsyx-event-range' }, '基础 ' + fmtNum(ev.reward) + ' + 加成 ' + fmtNum(ev.bonus))
                )
              )))
        ),
        h(AlgorithmCard, { consts: snap.consts, bonusRate: rate })
      )
    }

    function EventModal({ event, pendingCount, onAck, busy, error }) {
      return h('div', { className: 'xsyx-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': '奇遇：' + event.title },
        h('div', { className: 'xsyx-modal' },
          h('div', { className: 'xsyx-modal-glow', 'aria-hidden': 'true' }),
          h('div', { className: 'xsyx-modal-ribbon' }, '奇 遇 · 机 缘 降 临'),
          h('div', { className: 'xsyx-modal-seal', 'aria-hidden': 'true' }, event.glyph),
          h('h2', { className: 'xsyx-modal-title' }, event.title),
          h('p', { className: 'xsyx-modal-text' }, event.text),
          h('div', { className: 'xsyx-modal-reward' },
            h('span', { className: 'xsyx-modal-plus' }, '+'),
            h('span', { className: 'xsyx-modal-num' }, fmtNum(event.xp)),
            h('span', { className: 'xsyx-modal-unit' }, '修为')
          ),
          h('div', { className: 'xsyx-modal-range' },
            '机缘区间 ' + event.lo + ' ~ ' + event.hi + ' · 基础 ' + fmtNum(event.reward) +
            (event.bonus > 0 ? ' · 加成 +' + fmtNum(event.bonus) : '') +
            (event.kind === 'fated' ? ' · 连续未遇，此次必出' : '')
          ),
          h('div', { className: 'xsyx-modal-source' }, '来自任务：', h('span', null, event.source)),
          error ? h('div', { className: 'xsyx-modal-error', role: 'alert' }, error) : null,
          h('button', {
            type: 'button', className: 'xsyx-btn', onClick: () => onAck(event.id),
            disabled: busy, autoFocus: true,
          }, busy ? '收下中…' : '收下这份机缘'),
          pendingCount > 1 ? h('div', { className: 'xsyx-modal-queue' }, '还有 ' + (pendingCount - 1) + ' 份机缘在排队') : null
        )
      )
    }

    function StatsTab({ snap }) {
      const t = snap.today
      const totals = snap.totals
      const s = snap.setup
      const bd = (s && s.breakdown) || { location: 0, talent: 0 }
      const rate = (s && s.bonusRate) || 0
      const baseShare = totals.xp > 0 ? Math.round((totals.base / totals.xp) * 100) : 0
      const bonusShare = totals.xp > 0 ? 100 - baseShare : 0
      const sources = [
        { name: '打坐吐纳', glyph: '坐', today: t.idle, total: totals.idle, note: '每跳基础 ' + snap.perTick + '，任务中 ×2' },
        { name: '任务历练', glyph: '炼', today: t.task, total: totals.task, note: '基础 = 历练基数（双倍的一份计入加成）' },
        { name: '随机奇遇', glyph: '缘', today: t.event, total: totals.event, note: '基础 = 区间内随机值' },
      ]
      const rules = [
        '日历颜色只按「基础修为」着色，加成修为不参与着色。',
        '基础修为 = 打坐每跳的原始修为（任务中 ×2）+ 历练基数 + 奇遇区间随机取出的那个数。',
        '加成修为 = 实际入账 − 基础修为，包含任务历练双倍多出来的那一份，以及天赋与地点的加成。',
        '每次入账时就把基础与加成分开记账，历史统计不因后续突破失败而回冲。',
        '九层圆满、尚未突破时修为封顶不再增长；突破成功后会从下一境的开头重新累积。',
      ]
      return h('div', { className: 'xsyx-stats-page' },
        h('div', { className: 'xsyx-stats-grid' },
          h('section', { className: 'xsyx-card xsyx-big xsyx-big-base' },
            h('div', { className: 'xsyx-eyebrow' }, '基础修为'),
            h('div', { className: 'xsyx-big-value' }, fmtNum(totals.base), h('small', null, ' 累计')),
            h('div', { className: 'xsyx-big-sub' }, '今日 +' + fmtNum(t.base)),
            h('p', { className: 'xsyx-big-note' }, '打坐每跳、任务历练基数、奇遇随机值本身。日历颜色只认它。')
          ),
          h('section', { className: 'xsyx-card xsyx-big xsyx-big-bonus' },
            h('div', { className: 'xsyx-eyebrow' }, '加成修为'),
            h('div', { className: 'xsyx-big-value is-bonus' }, '+', fmtNum(totals.bonus), h('small', null, ' 累计')),
            h('div', { className: 'xsyx-big-sub' }, '今日 +' + fmtNum(t.bonus)),
            h('p', { className: 'xsyx-big-note' }, '入账 − 基础。含任务历练双倍多出来的那一份，以及天赋与地点的加成。')
          )
        ),
        h('section', { className: 'xsyx-card xsyx-stats-card' },
          h('div', { className: 'xsyx-card-head' },
            h('h2', { className: 'xsyx-h2' }, '修为构成'),
            h('span', { className: 'xsyx-hint' }, '基础 ' + baseShare + '% · 加成 ' + bonusShare + '%')
          ),
          h('div', { className: 'xsyx-split', role: 'img', 'aria-label': '基础修为占 ' + baseShare + '%，加成修为占 ' + bonusShare + '%' },
            h('div', { className: 'xsyx-split-base', style: { width: baseShare + '%' } }),
            h('div', { className: 'xsyx-split-bonus', style: { width: bonusShare + '%' } })
          ),
          h('div', { className: 'xsyx-legend-row' },
            h('span', null, h('i', { className: 'xsyx-dot is-base' }), '基础 ' + fmtNum(totals.base)),
            h('span', null, h('i', { className: 'xsyx-dot is-bonus' }), '加成 ' + fmtNum(totals.bonus)),
            h('span', null, '合计 ' + fmtNum(totals.xp))
          )
        ),
        h('div', { className: 'xsyx-cols' },
          h('section', { className: 'xsyx-card xsyx-stats-card' },
            h('div', { className: 'xsyx-card-head' }, h('h2', { className: 'xsyx-h2' }, '按来源'), h('span', { className: 'xsyx-hint' }, '含加成 · 今日 / 累计')),
            h('table', { className: 'xsyx-table' },
              h('thead', null, h('tr', null, h('th', null, '来源'), h('th', null, '今日'), h('th', null, '累计'))),
              h('tbody', null,
                sources.map((src) => h('tr', { key: src.name },
                  h('td', null,
                    h('div', null, src.glyph + ' · ' + src.name),
                    h('div', { className: 'xsyx-field-note' }, src.note)
                  ),
                  h('td', { className: 'xsyx-table-num' }, '+' + fmtNum(src.today)),
                  h('td', { className: 'xsyx-table-num' }, '+' + fmtNum(src.total))
                )),
                h('tr', { className: 'xsyx-table-total' },
                  h('td', null, '合计（基础 + 加成）'),
                  h('td', { className: 'xsyx-table-num' }, '+' + fmtNum(t.xp)),
                  h('td', { className: 'xsyx-table-num' }, '+' + fmtNum(totals.xp))
                )
              )
            )
          ),
          h('section', { className: 'xsyx-card xsyx-stats-card' },
            h('div', { className: 'xsyx-card-head' }, h('h2', { className: 'xsyx-h2' }, '当前加成'), h('span', { className: 'xsyx-hint' }, '合计 +' + pctRate(rate))),
            h('ul', { className: 'xsyx-bonus-list' },
              h('li', null, h('span', null, '天赋 · ' + (s.talent ? s.talent.name + '（' + s.talent.grade + '）' : '—')), h('b', null, pctRate(bd.talent))),
              h('li', null, h('span', null, '地点 · ' + (s.location ? s.location.name : '—')), h('b', null, pctRate(bd.location))),
              h('li', { className: 'is-total' }, h('span', null, '加成合计'), h('b', null, pctRate(rate)))
            ),
            h('div', { className: 'xsyx-split-note' },
              '打坐每跳：基础 ' + snap.perTick + ' → 实际 +' + fmtTick(snap.perTickTotal) +
              (snap.activeTasks > 0 ? '（任务中，基础已 ×2）' : '') +
              '；任务历练与奇遇同理，按「基础 ×（1 + 加成合计）」入账。'
            ),
            h('div', { className: 'xsyx-rule-list' },
              h('div', { className: 'xsyx-eyebrow' }, '口径说明'),
              h('ul', null, rules.map((rule, i) => h('li', { key: i }, rule)))
            )
          )
        )
      )
    }

    function SetupPage({ snap, onSetup, busy, error }) {
      const options = snap.options || { locations: [], talents: [] }
      const [name, setName] = useState('')
      const [locationId, setLocationId] = useState(() => {
        const picked = pickLocation(options.locations || [])
        return picked ? picked.id : ''
      })
      const [talentId, setTalentId] = useState(() => {
        const picked = pickTalent(options.talents || [])
        return picked ? picked.id : ''
      })
      const [localError, setLocalError] = useState(null)
      const loc = (options.locations || []).find((l) => l.id === locationId) || null
      const talent = (options.talents || []).find((t) => t.id === talentId) || null
      const locBonus = loc ? loc.bonus : 0
      const talBonus = talent ? talent.bonus : 0
      const totalRate = locBonus + talBonus
      const trimmed = String(name || '').trim()
      const charCount = Array.from(trimmed).length

      const submit = (e) => {
        if (e && e.preventDefault) e.preventDefault()
        if (charCount < 1 || charCount > 12) {
          setLocalError('道号要 1–12 个字，别太长，也别空着。')
          return
        }
        if (!locationId) {
          setLocalError('地点还没抽出来，点「再换一处」试试。')
          return
        }
        if (!talentId) {
          setLocalError('天赋还没抽出来，点「再掷一次」试试。')
          return
        }
        setLocalError(null)
        if (typeof onSetup === 'function') onSetup({ name: trimmed, locationId, talentId })
      }

      const shownError = localError || error

      return h('div', { className: 'xsyx-setup-page' },
        h('section', { className: 'xsyx-setup-banner', 'aria-label': '入道画卷' },
          h(Scene),
          h('div', { className: 'xsyx-hero-top' },
            h('span', { className: 'xsyx-chip' }, '启 · 入道设定'),
            h('span', { className: 'xsyx-chip' }, 'Harness 在，修行就在')
          ),
          h('div', { className: 'xsyx-hero-caption', 'aria-hidden': 'true' }, '先把心定下来，再开始修行')
        ),
        h('form', { className: 'xsyx-card xsyx-setup', onSubmit: submit, noValidate: true },
          h('div', { className: 'xsyx-setup-grid' },
            h('div', { className: 'xsyx-setup-col' },
              h('div', { className: 'xsyx-field' },
                h('div', { className: 'xsyx-field-head' },
                  h('label', { className: 'xsyx-field-title', htmlFor: 'xsyx-name' }, '道号'),
                  h('span', { className: 'xsyx-field-note' }, charCount + ' / 12 字')
                ),
                h('input', {
                  id: 'xsyx-name', className: 'xsyx-input', type: 'text', value: name,
                  maxLength: 12, placeholder: '给自己的道号起个名字', autoComplete: 'off',
                  onChange: (e) => { setName(e.target.value); if (localError) setLocalError(null) },
                  autoFocus: true,
                }),
                h('div', { className: 'xsyx-field-note' }, '1–12 个字；开局后道号不可更改。')
              ),
              h('div', { className: 'xsyx-field' },
                h('div', { className: 'xsyx-field-head' },
                  h('span', { className: 'xsyx-field-title' }, '随机地点'),
                  h('button', {
                    type: 'button', className: 'xsyx-ghost',
                    onClick: () => {
                      const next = pickLocation(options.locations || [], locationId)
                      if (next) setLocationId(next.id)
                    },
                  }, '再换一处')
                ),
                h('div', { className: 'xsyx-talent xsyx-talent-loc', 'aria-live': 'polite' },
                  loc ? h(React.Fragment, null,
                    h('span', { className: 'xsyx-talent-glyph', 'aria-hidden': 'true' }, loc.glyph),
                    h('div', { className: 'xsyx-talent-body' },
                      h('div', { className: 'xsyx-talent-top' },
                        h('span', { className: 'xsyx-talent-name' }, loc.name),
                        h('span', { className: 'xsyx-grade' }, '随机地点'),
                        h('span', { className: 'xsyx-talent-bonus' }, loc.bonus > 0 ? '修为 ' + pctRate(loc.bonus) : '无加成')
                      ),
                      h('div', { className: 'xsyx-talent-desc' }, loc.desc)
                    ),
                  ) : h('div', { className: 'xsyx-talent-desc' }, '正在寻找洞府…')
                ),
                h('div', { className: 'xsyx-field-note' }, '地点同天赋一样随机抽取；不喜欢可以重掷，直到选定为止。')
              )
            ),
            h('div', { className: 'xsyx-setup-col' },
              h('div', { className: 'xsyx-field' },
                h('div', { className: 'xsyx-field-head' },
                  h('span', { className: 'xsyx-field-title' }, '随机天赋'),
                  h('button', {
                    type: 'button', className: 'xsyx-ghost',
                    onClick: () => {
                      const next = pickTalent(options.talents || [], talentId)
                      if (next) setTalentId(next.id)
                    },
                  }, '再掷一次')
                ),
                h('div', { className: 'xsyx-talent', 'aria-live': 'polite' },
                  talent ? h(React.Fragment, null,
                    h('span', { className: 'xsyx-talent-glyph', 'aria-hidden': 'true' }, talent.glyph),
                    h('div', { className: 'xsyx-talent-body' },
                      h('div', { className: 'xsyx-talent-top' },
                        h('span', { className: 'xsyx-talent-name' }, talent.name),
                        h('span', { className: 'xsyx-grade ' + gradeClass(talent.grade) }, talent.grade),
                        h('span', { className: 'xsyx-talent-bonus' }, talent.bonus > 0 ? '修为 ' + pctRate(talent.bonus) : '平平无奇')
                      ),
                      h('div', { className: 'xsyx-talent-desc' }, talent.desc)
                    )
                  ) : h('div', { className: 'xsyx-talent-desc' }, '正在抽天赋…')
                ),
                h('div', { className: 'xsyx-field-note' }, '天赋按品阶权重随机抽取；不喜欢可以重掷，直到选定为止。')
              ),
              h('div', { className: 'xsyx-eyebrow' }, '开局预览'),
              h('div', { className: 'xsyx-setup-summary' },
                h('span', { className: 'xsyx-sum-chip' }, '地点加成 ', h('b', null, loc ? pctRate(locBonus) : '待定')),
                h('span', { className: 'xsyx-sum-chip' }, '天赋加成 ', h('b', null, talent ? pctRate(talBonus) : '待定')),
                h('span', { className: 'xsyx-sum-chip' }, '修为加成合计 ', h('b', null, pctRate(totalRate))),
                h('span', { className: 'xsyx-sum-chip' }, '打坐每跳 ', h('b', null, '+' + fmtTick(1 * (1 + totalRate))))
              )
            )
          ),
          shownError ? h('div', { className: 'xsyx-setup-error', role: 'alert' }, shownError) : null,
          h('button', { type: 'submit', className: 'xsyx-cta', disabled: busy === 'setup' }, busy === 'setup' ? '正在建立洞府…' : '建立洞府'),
          h('div', { className: 'xsyx-setup-foot' },
            '建立洞府后需点右上角「开始修炼」才开始计时；修炼中任务修为 ×2、完成后可能触发奇遇；地点与天赋可花「可用修为」升级，升级只增加加成修为，日历颜色只看基础修为。'
          )
        )
      )
    }

    /* ---------------- 主面板 ---------------- */
    function Panel() {
      const [snap, setSnap] = useState(null)
      const [tab, setTab] = useState('home')
      const [error, setError] = useState(null)
      const [busy, setBusy] = useState(null)
      const [breakMsg, setBreakMsg] = useState(null)
      const [actionError, setActionError] = useState(null)
      const [upgradeError, setUpgradeError] = useState(null)
      const [acking, setAcking] = useState(false)

      useEffect(() => {
        let stopped = false
        let timer = null
        const load = async () => {
          try {
            const data = await postJson(API_STATE, {})
            if (stopped) return
            if (data && data.ok && data.snapshot) {
              setSnap(data.snapshot)
              setError(null)
            } else {
              setError('洞府暂时没有回应')
            }
          } catch (e) {
            if (!stopped) setError(String((e && e.message) || e))
          }
          if (!stopped) timer = setTimeout(load, POLL_MS)
        }
        load()
        return () => {
          stopped = true
          if (timer) clearTimeout(timer)
        }
      }, [])

      const ack = useCallback(async (id) => {
        setAcking(true)
        setActionError(null)
        try {
          const data = await postJson(API_ACTION, { action: 'ack', id })
          if (data && data.ok && data.snapshot) setSnap(data.snapshot)
          else setActionError('确认失败，请再试一次')
        } catch (e) {
          setActionError('确认失败：' + String((e && e.message) || e))
        } finally {
          setAcking(false)
        }
      }, [])

      const doSetup = useCallback(async (payload) => {
        setBusy('setup')
        setActionError(null)
        try {
          const data = await postJson(API_ACTION, { action: 'setup', name: payload.name, locationId: payload.locationId, talentId: payload.talentId })
          if (data && data.ok && data.snapshot) {
            setSnap(data.snapshot)
            setTab('home')
          } else {
            setActionError('开局没成功，请再试一次')
          }
        } catch (e) {
          setActionError('开局没成功：' + String((e && e.message) || e))
        } finally {
          setBusy(null)
        }
      }, [])

      const doBreakthrough = useCallback(async () => {
        setBusy('breakthrough')
        setBreakMsg(null)
        try {
          const data = await postJson(API_ACTION, { action: 'breakthrough' })
          if (data && data.ok && data.snapshot) {
            setSnap(data.snapshot)
            const r = data.result || {}
            setBreakMsg(r.success
              ? { ok: true, text: '突破成功！已踏入' + r.to + '，此前瓶颈一朝而破。' }
              : { ok: false, text: '突破失败，损失 ' + fmtNum(r.lost) + ' 修为。下次成功率提升至 ' + plainRate(r.nextChance || 0) + '。' })
          } else {
            setBreakMsg({ ok: false, text: '这一下没成功，再试一次。' })
          }
        } catch (e) {
          setBreakMsg({ ok: false, text: '突破没成功：' + String((e && e.message) || e) })
        } finally {
          setBusy(null)
        }
      }, [])

      const toggleMeditation = async () => {
        const action = snap && snap.running ? 'pause' : 'start'
        setBusy(action)
        setActionError(null)
        try {
          const data = await postJson(API_ACTION, { action })
          if (data && data.ok && data.snapshot) setSnap(data.snapshot)
          else setActionError((data && data.error) || (action === 'start' ? '开始修炼没成功' : '暂停没成功'))
        } catch (e) {
          setActionError((action === 'start' ? '开始修炼没成功：' : '暂停没成功：') + String((e && e.message) || e))
        } finally {
          setBusy(null)
        }
      }

      const doUpgrade = async (kind) => {
        setBusy('upgrade')
        setUpgradeError(null)
        try {
          const data = await postJson(API_ACTION, { action: 'upgrade', kind })
          if (data && data.ok && data.snapshot) setSnap(data.snapshot)
          else setUpgradeError((data && data.error) || '升级没成功')
        } catch (e) {
          setUpgradeError('升级没成功：' + String((e && e.message) || e))
        } finally {
          setBusy(null)
        }
      }

      if (!snap) {
        return h('div', { className: 'xsyx-root' },
          h('style', null, CSS),
          h('div', { className: 'xsyx-boot' },
            h('div', { className: 'xsyx-boot-seal', 'aria-hidden': 'true' }, '修'),
            h('div', { className: 'xsyx-boot-text' }, error ? '洞府暂时连不上，正在重试…' : '正在推开洞府的门…')
          )
        )
      }

      const s = snap.setup || {}
      const ready = Boolean(s.done)
      const active = snap.activeTasks > 0
      const tabs = [
        { key: 'home', label: '洞府' },
        { key: 'calendar', label: '修仙日历' },
        { key: 'events', label: '奇遇簿', badge: snap.totals.pending },
        { key: 'stats', label: '修为统计' },
      ]
      const pending = snap.pendingEvents && snap.pendingEvents.length > 0 ? snap.pendingEvents[0] : null

      return h('div', { className: 'xsyx-root' },
        h('style', null, CSS),
        h('div', { className: 'xsyx-page' },
          h('header', { className: 'xsyx-head' },
            h('div', { className: 'xsyx-brand' },
              h('div', { className: 'xsyx-seal', 'aria-hidden': 'true' }, '修'),
              h('div', null,
                h('h1', { className: 'xsyx-title' }, '修身养性'),
                h('p', { className: 'xsyx-sub' },
                  ready
                    ? ('道号「' + s.name + '」 · ' + (s.location ? s.location.name : '') + ' · ' + (s.talent ? s.talent.name : '') + ' · 摸鱼亦是修行')
                    : '初入山门 · 先定道号、地点与天赋'
                )
              )
            ),
            h('div', { className: 'xsyx-head-side' },
              ready ? h('div', { className: 'xsyx-run' },
                h('div', { className: 'xsyx-status' + (snap.running ? (active ? ' is-active' : '') : ' is-idle'), role: 'status' },
                  h('span', { className: 'xsyx-status-dot', 'aria-hidden': 'true' }),
                  !snap.running
                    ? '未开始修炼 · 点右侧开始'
                    : active
                      ? '任务进行中 · 打坐收益 ×' + Math.round(snap.perTick / Math.max(1, snap.consts.tickXp))
                      : '打坐中 · 每 ' + seconds(snap.tickMs) + ' 秒 +' + fmtTick(snap.perTickTotal) + ' 修为'
                ),
                h('button', {
                  type: 'button', className: 'xsyx-run-btn' + (snap.running ? ' is-pause' : ''),
                  disabled: busy === 'start' || busy === 'pause',
                  onClick: toggleMeditation,
                }, busy === 'start' ? '开始中…' : busy === 'pause' ? '暂停中…' : (snap.running ? '暂停修炼' : '开始修炼'))
              ) : null,
              error ? h('div', { className: 'xsyx-head-error', role: 'alert' }, '连接中断，正在重试…') : null
            )
          ),
          ready ? h('nav', { className: 'xsyx-tabs', role: 'tablist', 'aria-label': '修身养性' },
            tabs.map((t) => h('button', {
              key: t.key, type: 'button', role: 'tab', className: 'xsyx-tab',
              'aria-selected': tab === t.key, onClick: () => { if (t.key !== 'home') setBreakMsg(null); setTab(t.key) },
            }, t.label, t.badge > 0 ? h('span', { className: 'xsyx-tab-badge', 'aria-label': t.badge + ' 份待收机缘' }, t.badge > 9 ? '9+' : String(t.badge)) : null))
          ) : null,
          ready
            ? h('main', null,
                tab === 'home' ? h(HomeTab, { snap: snap, onBreakthrough: doBreakthrough, onUpgrade: doUpgrade, busy: busy, breakMsg: breakMsg, upgradeError: upgradeError }) : null,
                tab === 'calendar' ? h(CalendarTab, { snap: snap }) : null,
                tab === 'events' ? h(EventsTab, { snap: snap }) : null,
                tab === 'stats' ? h(StatsTab, { snap: snap }) : null
              )
            : h('main', null, h(SetupPage, { snap: snap, onSetup: doSetup, busy: busy, error: actionError })),
          h('div', { className: 'xsyx-foot' },
            ready
              ? ('自动存档 · ' + (snap.running ? '修炼中每 ' + seconds(snap.tickMs) + ' 秒积累修为' : '未开始修炼，点右上角「开始修炼」') + ' · 加成合计 ' + pctRate(snap.bonusRate || 0))
              : '自动存档 · 道号、地点、天赋在建立洞府时只定一次'
          )
        ),
        pending ? h(EventModal, {
          key: pending.id, event: pending, pendingCount: snap.totals.pending,
          onAck: ack, busy: acking, error: actionError,
        }) : null
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PLUGIN_ID }, Panel))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PLUGIN_ID, order: 15, label: '修身养性',
        }, Icon))
      },
    }
  },
})
