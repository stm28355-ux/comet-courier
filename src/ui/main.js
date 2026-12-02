// 画面のまとめ役：上の帯・右の欄・地図のモード・走る・夜・保存
import { TOWN, HOME, CASTLE } from '../data/map.js';
import { VEHICLES, VEHICLE_ORDER, ROADS, PARTS, SHOWS, SHOW_ORDER, KINDS, RESEARCH, RESEARCH_BY_ID, MAX_VEHICLES, vehiclePrice, vehicleSpeed, DAY_START, DAY_END, VIEWER_DIV, FAN_RATE } from '../data/content.js';
import {
  newGame, simulateDay, applyDay, nextDay, mpLeft, mpUsed, vehicleRunMp, addStop, removeStop, clearRoute, setShow, setRegular, regularSlots,
  buildRoad, buildPart, upgradeRoad, undoBuild, spotAt, spotTakenBy, researchState, researchCost, buyResearch, buyVehicle, swapVehicle,
  vehicleUnlocked, vehicleRoom, serialize, deserialize, researchLevel,
} from '../core/game.js';
import { roadCheck, snapPoint, nodeById, waypointCheck, upgradeCheck, partCheck, townName, getNet, shortest } from '../core/network.js';
import { MapView, VCOLORS } from './mapview.js';
import { icon, vehicleIcon, partIcon, townIcon, researchIcon } from '../art/sprites.js';
import { SFX, unlock, setVolume, getVolume } from './sound.js';
import { VERSION } from '../version.js';
import { helpHtml, bookHtml, historyHtml } from './pages.js';

const $ = (q) => document.querySelector(q);
const SAVE_KEY = 'comet-courier-save';
const OPT_KEY = 'comet-courier-opts';
const REC_KEY = 'comet-courier-records';

let state = null;
let preview = null;
const ui = {
  mode: 'route', roadType: 'dirt', partType: 'jump', roadFrom: null, selV: 'v1', tab: 'veh',
  hiReq: null, run: null, nightTab: 'money', dlg: null, lastNight: null, scroll: {},
};
const opts = loadOpts();
setVolume(opts.volume);

function loadOpts() {
  try { return { volume: 0.5, speed: 2, ...JSON.parse(localStorage.getItem(OPT_KEY) || '{}') }; } catch { return { volume: 0.5, speed: 2 }; }
}
function saveOpts() { localStorage.setItem(OPT_KEY, JSON.stringify(opts)); }
function loadRecords() { try { return JSON.parse(localStorage.getItem(REC_KEY) || '[]'); } catch { return []; } }

let saveTimer = 0;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { if (state) localStorage.setItem(SAVE_KEY, serialize(state)); }, 300);
}
function loadSave() {
  try { const t = localStorage.getItem(SAVE_KEY); return t ? deserialize(t) : null; } catch { return null; }
}

const fmt = (n) => {
  n = Math.round(n);
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + 'M';
  if (Math.abs(n) >= 1e4) return (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'k';
  return n.toLocaleString('ja-JP');
};
const hhmm = (t) => { const h = Math.floor(t), m = Math.round((t - h) * 60); return `${h + (m === 60 ? 1 : 0)}:${String(m % 60).padStart(2, '0')}`; };
const kindIcon = (k) => icon(k === 'fragile' ? 'fragile' : k === 'big' ? 'big' : k === 'final' ? 'final' : 'box', 'ic');
const vName = (v) => `${VEHICLES[v.kind].name} ${v.id.slice(1)}`;
const vColor = (v) => VCOLORS[state.vehicles.indexOf(v) % VCOLORS.length];

function toast(msg, bad = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'show' + (bad ? ' bad' : '');
  clearTimeout(toast.tm);
  toast.tm = setTimeout(() => (t.className = ''), Math.max(2200, msg.length * 110));
  if (bad) SFX.blocked();
}

// ---------- 地図 ----------
const map = new MapView($('#map'), {
  getState: () => state,
  overlay: () => {
    if (!state) return {};
    const res = ui.run ? ui.run.res : preview;
    const carried = new Set();
    if (res && !ui.run) for (const v of res.vehicles) for (const id of v.picked) carried.add(id);
    return {
      routes: state.phase === 'plan' || ui.run,
      result: res,
      selVehicle: ui.run ? null : ui.selV,
      selNode: ui.roadFrom,
      hiReq: ui.hiReq,
      hiRoad: ui.mode === 'part' && map.hover?.road ? map.hover.road.id : null,
      carried,
      preview: roadPreview(),
    };
  },
  onTap: (hit, p) => { unlock(); onMapTap(hit, p); },
  onCancel: () => { if (ui.roadFrom) { ui.roadFrom = null; refresh(); } },
});

function roadPreview() {
  if (state?.phase !== 'plan' || ui.run || ui.mode !== 'road' || !ui.roadFrom || !map.pointer) return null;
  const a = nodeById(state, ui.roadFrom);
  const sel = map.hover?.node ? { node: map.hover.node } : snapPoint(state, map.pointer);
  const b = sel.node || sel.point;
  if (sel.node && sel.node.id === a.id) return null;
  if (!map.hover?.node && map.hover?.road) return { from: a, to: b, ok: false, label: '道の上には道しるべを置けない' };
  if (sel.node?.town && !state.towns[sel.node.town].open) return { from: a, to: b, ok: false, label: 'まだ開いていない町' };
  if (sel.point) {
    const w = waypointCheck(state, sel.point);
    if (!w.ok) return { from: a, to: b, ok: false, label: w.reason };
  }
  const chk = roadCheck(state, a, b, ui.roadType, a.id, sel.node?.id || null);
  if (!chk.ok) return { from: a, to: b, ok: false, label: chk.reason };
  const over = chk.cost > mpLeft(state);
  return { from: a, to: b, ok: !over, label: `MP ${chk.cost}${chk.bridges ? `（橋${chk.bridges}）` : ''}${over ? ' 足りない' : ''}${sel.point ? '・道しるべ' : ''}` };
}

function onMapTap(hit, p) {
  if (!state || state.phase !== 'plan' || ui.run) return;
  if (ui.mode === 'route') {
    if (!hit?.node) { toast('順路は、町か道しるべを押す'); return; }
    const n = hit.node;
    if (n.town && !state.towns[n.town].open) { toast(`${TOWN[n.town].name}はまだ開いていない（お金の研究）`, true); return; }
    const v = state.vehicles.find((x) => x.id === ui.selV);
    if (!v) return;
    if (v.regular) { toast('定期便の順路は変えられない（定期便を外すと変えられる）', true); return; }
    const r = addStop(state, v.id, n.id);
    if (!r.ok) { toast(r.reason, true); return; }
    SFX.stop(v.route.length);
    // 舞台なら演目をいちばん大きい物に
    const sp = spotAt(state, n.id);
    if (sp && !spotTakenBy(state, n.id)) {
      for (const s of [...SHOW_ORDER].reverse()) {
        if (!state.flags['show_' + s]) continue;
        if (setShow(state, v.id, v.route.length - 1, s).ok) break;
      }
    }
    guide();
    refresh();
  } else if (ui.mode === 'road') {
    if (!ui.roadFrom) {
      if (!hit?.node) { toast('道は、町か道しるべから始める'); return; }
      if (hit.node.town && !state.towns[hit.node.town].open) { toast('まだ開いていない町', true); return; }
      ui.roadFrom = hit.node.id;
      SFX.click();
      refresh();
      return;
    }
    if (hit?.node?.id === ui.roadFrom) { ui.roadFrom = null; refresh(); return; }
    const from = { node: nodeById(state, ui.roadFrom) };
    if (!hit?.node && hit?.road) { toast('道の上には道しるべを置けない（町・道しるべ・何もない所を押す）', true); return; }
    let to = hit?.node ? { node: hit.node } : snapPoint(state, p);
    if (to.node?.town && !state.towns[to.node.town].open) { toast('まだ開いていない町', true); return; }
    const r = buildRoad(state, from, to, ui.roadType);
    if (!r.ok) { toast(r.reason, true); return; }
    SFX.road();
    ui.roadFrom = r.end;
    guide();
    refresh();
  } else if (ui.mode === 'part') {
    if (!hit?.road) { toast('部品は、道を押して付ける'); return; }
    const prevPart = hit.road.part;
    const r = ui.partType === 'stone' ? upgradeRoad(state, hit.road.id) : buildPart(state, hit.road.id, ui.partType);
    if (!r.ok) { toast(r.reason, true); return; }
    if (ui.partType !== 'stone' && prevPart) toast(`${PARTS[prevPart].name} → ${PARTS[ui.partType].name} に付け替えた（MP ${r.cost}）`);
    SFX.road();
    refresh();
  }
}

// 1日目の道案内（一度ずつ）
function guide() {
  if (state.day !== 1 || state.phase !== 'plan') return;
  const net = getNet(state);
  const reach = (id) => !!shortest(net, 60, HOME, id);
  const g = (ui.guide ||= {});
  if (reach('wheat') && !reach('mill') && !g.a) { g.a = 1; toast('道ができた！ そのまま水車の町を押すと、道がのびる'); }
  else if (reach('wheat') && reach('mill') && !g.b) {
    g.b = 1; ui.mode = 'route'; ui.roadFrom = null;
    toast('つながった！ 次は「順路」：麦畑の村 → 水車の町 の順に押す');
  } else if (g.b && !g.c) {
    const v = state.vehicles[0];
    if (v.route.includes('wheat') && v.route.includes('mill')) { g.c = 1; toast('右下の「出発」を押そう。夜は、お金と習熟で研究'); }
  }
}

// ---------- 描き直し ----------
function refresh() {
  if (!state) return;
  if (state.phase === 'plan' && !ui.run) preview = simulateDay(state);
  renderTop();
  renderTools();
  renderSide();
  map.draw();
  save();
}

function renderTop() {
  const s = state;
  const used = s.phase === 'plan' ? mpUsed(s) : 0;
  const left = s.maxMp - used;
  const pct = Math.max(0, Math.min(100, (left / s.maxMp) * 100));
  $('#stats').innerHTML = `
    <div class="stat day"><span class="lbl">${s.ended ? 'おしまい' : s.phase === 'plan' ? (ui.run ? '走っている' : '朝・計画') : '夜'}</span><b>${s.day}日目</b></div>
    <div class="stat mp" title="MP：毎朝満タンに戻る1日の元手"><span class="lbl">${icon('mp')} MP</span><b>${left}<small>/${s.maxMp}</small></b><i class="bar"><i style="width:${pct}%"></i></i></div>
    <div class="stat money" title="お金：荷物を届けると増える。お金の研究に使う">${icon('coin')}<b>${fmt(s.money)}</b></div>
    <div class="stat mastery" title="習熟：演目で増える。習熟の研究に使う">${icon('mastery')}<b>${fmt(s.mastery)}</b></div>
    ${s.flags.broadcast ? `<div class="stat fans" title="ファン：配信を見る人のたまり。毎晩、見せ場の点で増える">${icon('fan')}<b>${fmt(s.fans)}</b></div>` : ''}
  `;
}

const TOOL_TIPS = {
  route: '順路：乗り物を選んで、寄る町を順に押す',
  road: '道：町か道しるべを押し、次に行き先を押す（何もない所なら道しるべ）。右クリックか同じ所でやめる',
  part: '部品：道を押して付ける',
};
function renderTools() {
  const plan = state.phase === 'plan' && !ui.run;
  const tools = $('#tools');
  tools.classList.toggle('hidden', !plan);
  if (!plan) return;
  const roadBtns = ['dirt', 'stone', 'sky'].map((t) => {
    const ok = t === 'dirt' || state.flags['road_' + t];
    return `<button class="sub road-${t} ${ui.roadType === t ? 'on' : ''}" data-road="${t}" ${ok ? '' : 'disabled'} title="${ROADS[t].name}：50ごとに MP ${ROADS[t].rate}、速さ ×${ROADS[t].speed}${ok ? '' : '（研究が要る）'}"><i class="sw road-${t}"></i><span class="nm">${ROADS[t].name}</span><small>${ROADS[t].rate}</small></button>`;
  }).join('');
  const partBtns = ['jump', 'ring', 'loop'].map((p) => {
    const ok = state.flags['part_' + p];
    return `<button class="sub ${ui.partType === p ? 'on' : ''}" data-part="${p}" ${ok ? '' : 'disabled'} title="${PARTS[p].name}：MP ${PARTS[p].mp}${ok ? '' : '（研究が要る）'}">${partIcon(p)}<span class="nm">${PARTS[p].name}</span><small>${PARTS[p].mp}</small></button>`;
  }).join('') + `<button class="sub ${ui.partType === 'stone' ? 'on' : ''}" data-part="stone" ${state.flags.road_stone ? '' : 'disabled'} title="土の道を石畳にする">${icon('stone')}<span class="nm">石畳に</span></button>`;
  tools.innerHTML = `
    <div class="modes">
      <button class="mode m-route ${ui.mode === 'route' ? 'on' : ''}" data-mode="route" title="キー 1">${icon('map')}順路</button>
      <button class="mode m-road ${ui.mode === 'road' ? 'on' : ''}" data-mode="road" title="キー 2"><i class="sw road-dirt"></i>道</button>
      <button class="mode m-part ${ui.mode === 'part' ? 'on' : ''}" data-mode="part" title="キー 3">${partIcon('jump')}部品</button>
      <button class="mode undo" data-act="undo" ${state.builds.length ? '' : 'disabled'} title="今日作った物を1つ戻す（MP も戻る）。キー Z">↶ 戻す</button>
    </div>
    <div class="subs ${ui.mode === 'road' ? '' : 'hidden'}">${roadBtns}</div><div class="subs ${ui.mode === 'part' ? '' : 'hidden'}">${partBtns}</div>
    <div class="tip tip-${ui.mode}">${ui.mode === 'road' && ui.roadFrom ? `${townName(nodeById(state, ui.roadFrom).town || '') || '道しるべ'}から：行き先を押す <button class="tipbtn" data-act="cancelRoad">やめる ✕</button>` : TOOL_TIPS[ui.mode]}</div>
  `;
}

// ---------- 右の欄 ----------
function renderSide() {
  const side = $('#side');
  const keep = side.querySelector('.scroll')?.scrollTop || 0;
  if (ui.run) side.innerHTML = runSide();
  else if (state.phase === 'plan') side.innerHTML = planSide();
  else if (state.phase === 'end') side.innerHTML = `<div class="side-head"><b>おしまい</b></div><div class="scroll"><p class="muted">最後の届け物を届けた。</p><button class="btn big" data-act="openEnd">結果を開く</button></div>`;
  else side.innerHTML = `<div class="side-head"><b>夜</b></div><div class="scroll"><p class="muted">今日のまとめと研究は、まん中の窓で。</p><button class="btn big" data-act="openNight">夜の窓を開く</button></div>`;
  const sc = side.querySelector('.scroll');
  if (sc) sc.scrollTop = ui.run ? 0 : ui.scroll[ui.tab + state.phase] ?? keep;
}

function planSide() {
  const s = state;
  const res = preview;
  const nReq = s.today.requests.length;
  const delivered = res.delivered.length;
  const head = `
    <div class="side-head">
      <div><b>${s.day}日目の朝</b><span class="muted">　時間は止まっている</span></div>
      <div class="mpline">${mpBreakdown()}</div>
    </div>
    <div class="tabs">
      <button class="tab ${ui.tab === 'veh' ? 'on' : ''}" data-tab="veh">${vehicleIcon('broom')}乗り物 ${s.vehicles.length}</button>
      <button class="tab ${ui.tab === 'req' ? 'on' : ''}" data-tab="req">${icon('box')}依頼 ${delivered}/${nReq}</button>
    </div>`;
  const body = ui.tab === 'veh' ? vehiclesHtml() : requestsHtml();
  const warn = (mpLeft(s) < 0 ? `<div class="warn">MP が ${-mpLeft(s)} 足りない。道を戻すか、順路・演目を減らす</div>` : '') + (res.vehicles.some((v) => v.late) ? '<div class="warn">日の入り（18:00）に間に合わない所がある（灰色の番号）</div>' : '');
  const tot = `
    <div class="depart">
      ${warn}
      <div class="expect">
        <span title="届く荷物">${icon('box')}<b>${delivered}</b>/${nReq}</span>
        <span title="お金の見込み">${icon('coin')}<b>${fmt(res.money)}</b>${res.broadcast && res.mult > 1 ? `<small>×${res.mult.toFixed(2)}</small>` : ''}</span>
        <span title="習熟の見込み">${icon('mastery')}<b>${res.mastery}</b></span>
        ${res.maxMpGain ? `<span title="最大MPが増える（初めての演目）">${icon('mp')}<b>+${res.maxMpGain}</b></span>` : ''}
        ${res.broadcast ? `<span title="視聴者の見込み（ファン＋見せ場）">${icon('eye')}<b>${fmt(res.viewers)}</b></span>` : `<span class="muted" title="配信は「空の目」の研究で始まる">${icon('eye')}<b>${res.hype}</b><small>見せ場</small></span>`}
      </div>
      <button class="btn go" data-act="go" ${mpLeft(s) < 0 ? 'disabled' : ''}>出発 ▶</button>
    </div>`;
  return head + `<div class="scroll">${body}</div>` + tot;
}

function mpBreakdown() {
  const s = state;
  let run = 0, show = 0;
  for (const v of s.vehicles) { run += vehicleRunMp(s, v); for (const x of Object.values(v.shows)) show += SHOWS[x].mp; }
  const left = mpLeft(s);
  return `<span class="mpchip">${icon('mp')}のこり <b class="${left < 0 ? 'neg' : ''}">${left}</b></span>
    <span class="mpchip road">道・部品 ${s.spent}</span><span class="mpchip run">走る ${run}</span><span class="mpchip show">演目 ${show}</span>`;
}

function vehiclesHtml() {
  const s = state;
  const res = preview;
  const slots = regularSlots(s);
  const usedSlots = s.vehicles.filter((v) => v.regular).length;
  return s.vehicles.map((v) => {
    const r = res.vehicles.find((x) => x.id === v.id);
    const col = vColor(v);
    const V = VEHICLES[v.kind];
    const sel = ui.selV === v.id;
    const stops = r ? r.stops : [{ node: HOME, arrive: DAY_START }];
    const chips = [`<span class="chip home">${townIcon('home', 'ic')}本店 6:00</span>`].concat(v.route.map((n, i) => {
      const st = stops[i + 1];
      const sp = spotAt(s, n);
      const showSel = sp && sel ? `<select data-show="${v.id}:${i}" title="演目（MP・習熟×★${sp.crowd}）">
          <option value="">演じない</option>
          ${SHOW_ORDER.filter((x) => s.flags['show_' + x]).map((x) => `<option value="${x}" ${v.shows[i] === x ? 'selected' : ''}>${SHOWS[x].name} MP${SHOWS[x].mp}</option>`).join('')}
        </select>` : '';
      const late = st?.late;
      return `<span class="chip ${late ? 'late' : ''} ${sp ? 'spot' : ''}" data-chip="${v.id}:${i}">
        <em>${i + 1}</em>${TOWN[n] ? TOWN[n].short : '道しるべ'}${sp ? `<i class="stars">${'★'.repeat(sp.crowd)}</i>` : ''}
        <small>${st ? hhmm(st.arrive) : ''}</small>${showSel}
        ${v.regular || !sel ? '' : `<button class="x" data-rm="${v.id}:${i}" title="この寄り道を消す">×</button>`}</span>`;
    })).join('<span class="arr">›</span>');
    const end = r ? r.end : DAY_START;
    const pct = Math.min(100, ((end - DAY_START) / (DAY_END - DAY_START)) * 100);
    const marks = r ? r.stops.slice(1).map((st) => `<i class="mk ${st.late ? 'late' : ''}" style="left:${Math.min(100, ((st.arrive - DAY_START) / 12) * 100)}%"></i>`).join('') : '';
    const regWhy = v.regular ? '定期便を外す（順路を変えられるようになる）' : !v.route.length ? '先に順路を決めると、定期便にできる' : usedSlots >= slots ? `定期便の枠がいっぱい（${usedSlots}/${slots}。習熟の研究「定期便」で増える）` : '定期便：この順路を毎日そのまま走る。MP 半分、寄る町から手紙のお金';
    const regBtn = slots ? `<button class="reg ${v.regular ? 'on' : ''}" data-reg="${v.id}" ${!v.regular && (usedSlots >= slots || !v.route.length) ? 'disabled' : ''} title="${regWhy}">${icon('reg')}定期便 <small>${usedSlots}/${slots}</small></button>` : '';
    const foot = r ? `<span>${icon('coin')}${fmt(r.money)}</span><span>${icon('mastery')}${r.mastery}</span><span>${icon('box')}${r.delivered.length}</span>${s.flags.broadcast ? `<span>${icon('eye')}${r.hype}</span>` : ''}${r.skipped.length ? `<span class="warnchip" title="ループ・ジャンプ台を通るので積まない壊れ物">${icon('fragile')}${r.skipped.length} 積まない</span>` : ''}` : `<span class="muted">${ui.mode === 'route' ? '地図の町を寄る順に押す' : '「順路」に切り替えて、地図の町を寄る順に押す'}</span>`;
    return `<div class="vcard ${sel ? 'sel' : ''} ${v.regular ? 'regular' : ''}" data-v="${v.id}" style="--vc:${col}">
      <div class="vhead"><i class="sw"></i>${vehicleIcon(v.kind, 'ic v')}<b>${vName(v)}</b>
        <span class="tag" title="積める数">${icon('box')}${V.cap}</span><span class="tag" title="速さ">速${Math.round(vehicleSpeed(s, v.kind))}</span><span class="tag mp" title="走らせる MP">${icon('mp')}${v.route.length ? vehicleRunMp(s, v) : V.mp}</span>${regBtn}</div>
      <div class="tbar ${sel ? '' : 'hidden'}" title="日の出 6:00 から日の入り 18:00"><span>6</span><div class="track"><i class="fill" style="width:${pct}%"></i>${marks}</div><span>18</span></div>
      <div class="chips">${chips}</div>
      <div class="vfoot">${foot}${v.route.length && !v.regular && sel ? `<button class="link" data-clear="${v.id}">順路を消す</button>` : ''}</div>
    </div>`;
  }).join('');
}

function requestsHtml() {
  const s = state;
  const res = preview;
  const who = new Map();
  for (const v of res.vehicles) {
    for (const id of v.delivered) who.set(id, { v: v.id, ok: true });
    for (const id of v.skipped) if (!who.has(id)) who.set(id, { v: v.id, skip: true });
  }
  const rows = s.today.requests.map((q) => {
    const w = who.get(q.id);
    const v = w && s.vehicles.find((x) => x.id === w.v);
    const tag = w?.ok ? `<span class="who" style="--vc:${vColor(v)}">${vName(v)}</span>` : w?.skip ? '<span class="who no">壊れる道</span>' : '<span class="who none">まだ</span>';
    return `<div class="req ${w?.ok ? 'done' : ''} k-${q.kind}" data-q="${q.id}">${kindIcon(q.kind)}
      <span class="route">${TOWN[q.from].short}<i>→</i>${TOWN[q.to].short}</span>
      <span class="kind">${q.kind === 'normal' ? '' : KINDS[q.kind].name}</span>
      <b>${q.kind === 'final' ? '点＝視聴者' : fmt(q.reward)}</b>${tag}</div>`;
  }).join('');
  const spots = s.today.spots.map((sp) => {
    const t = spotTakenBy(s, sp.town);
    return `<div class="req spot">${icon('star')}<span class="route">${TOWN[sp.town].name}</span><span class="stars">${'★'.repeat(sp.crowd)}</span>
      ${t ? `<span class="who" style="--vc:${vColor(t.v)}">${SHOWS[t.v.shows[t.i]].name}</span>` : '<span class="who none">まだ</span>'}</div>`;
  }).join('');
  const p = s.preview;
  return `<h4>荷物の依頼 <small class="muted">元 → 行き先・報酬</small></h4>${rows}
    <h4>今日の舞台 <small class="muted">寄って演目をすると習熟</small></h4>${spots || '<p class="muted">なし</p>'}
    <h4>明日の予告</h4><div class="req preview">${kindIcon(p.kind)}<span class="route">${TOWN[p.from].short}<i>→</i>${TOWN[p.to].short}</span><span class="kind">${p.kind === 'normal' ? '' : KINDS[p.kind].name}</span></div>`;
}

function runSide() {
  const r = ui.run;
  const logs = r.log.slice(-60).reverse().map((l) => `<div class="log ${l.cls || ''}"><small>${hhmm(l.t)}</small>${l.html}</div>`).join('');
  return `<div class="side-head"><b>${state.day}日目</b><span class="muted">　見ているだけ</span></div>
    <div class="speeds">${[1, 2, 4].map((x) => `<button class="${opts.speed === x ? 'on' : ''}" data-speed="${x}">×${x}</button>`).join('')}<button data-act="skip">夜まで飛ばす ⏭</button></div>
    <div class="scroll logbox">${logs}</div>`;
}

// ---------- 出発して走る ----------
function depart() {
  if (ui.run || state.phase !== 'plan') return;
  if (mpLeft(state) < 0) { toast('MP が足りない', true); return; }
  const res = simulateDay(state);
  if (!res.vehicles.length) {
    if (state.day === 1) { toast('まず道を引いて、乗り物の順路を作ろう', true); return; }
    if (!ui.emptyAt || performance.now() - ui.emptyAt > 4000) { ui.emptyAt = performance.now(); toast('どの乗り物も走らない。もう一度押すと、このまま夜へ', true); return; }
  }
  ui.emptyAt = 0;
  SFX.depart();
  ui.roadFrom = null;
  ui.run = { res, t: DAY_START, idx: 0, log: [], live: 0, last: performance.now(), comments: [] };
  map.anim = { res, t: DAY_START, floats: [], fx: [], now: performance.now() };
  $('#live').classList.toggle('hidden', !res.broadcast);
  if (res.broadcast) { ui.run.live = state.fans; renderLive(); }
  $('#clock').classList.remove('hidden');
  refresh();
  tick();
}

const HL_NAME = { cross: '交差くぐり', meet: 'すれ違い', loop: 'ループ', jump: 'ジャンプ', speed: '最高速度', sky: '空の道', show: '演目' };
const COMMENTS = {
  meet: ['すれ違った！', 'ニアミス！！', 'うおおお', '今の近っ'], loop: ['まわった！', 'ループきた', '888888', 'すげえ'], jump: ['飛んだ！', 'ジャンプ！', 'たっか'], speed: ['速すぎ', '風になってる', 'はっや'],
  cross: ['くぐった', 'その下通るの草', 'お'], sky: ['空走ってる', 'きれい'], show: ['きれい…', '神演出', 'ブラボー！', '花火だ'],
};

function stopRun() {
  ui.run = null;
  map.anim = null;
  $('#live').classList.add('hidden');
  $('#clock').classList.add('hidden');
}

function tick() {
  const r = ui.run;
  if (!r || !state) return;
  const now = performance.now();
  const dt = Math.min(0.1, (now - r.last) / 1000);
  r.last = now;
  const hoursPerSec = 0.75 * opts.speed;
  const endT = Math.max(DAY_START + 0.5, Math.min(DAY_END + 0.3, Math.max(...r.res.vehicles.map((v) => v.end), DAY_START)));
  r.t = Math.min(endT, r.t + dt * hoursPerSec);
  fireEvents(r.t);
  map.anim.t = r.t;
  map.anim.now = now;
  $('#clock').innerHTML = `<b>${hhmm(Math.min(r.t, 18))}</b><i class="sun" style="--p:${((r.t - 6) / 12) * 100}%"></i>`;
  map.draw();
  if (r.t >= endT) { setTimeout(endRun, 500); r.done = true; return; }
  scheduleTick();
}
function scheduleTick() {
  // 画面が裏でも進むように（rAF が来ないときは setTimeout）
  let done = false;
  const go = () => { if (done) return; done = true; tick(); };
  requestAnimationFrame(go);
  setTimeout(go, 60);
}

function fireEvents(t) {
  const r = ui.run;
  const evs = r.res.events;
  let changed = false;
  while (r.idx < evs.length && evs[r.idx].t <= t) {
    const e = evs[r.idx++];
    changed = true;
    const v = state.vehicles.find((x) => x.id === e.vid);
    const vn = v ? `<i class="dot" style="--vc:${vColor(v)}"></i>${vName(v)}` : '';
    const node = e.node ? nodeById(state, e.node) : null;
    const at = node ? { x: node.x, y: node.y } : { x: e.x, y: e.y };
    if (e.type === 'deliver' || e.type === 'final') {
      const q = r.res.events && state.today.requests.find((x) => x.id === e.req);
      SFX.coin();
      float(at, e.type === 'final' ? '最後の届け物！' : `+${fmt(e.money * r.res.mult)}`, '#ffd84a', e.type === 'final');
      fx(at, e.type === 'final' ? 'final' : 'coin');
      r.log.push({ t: e.t, html: `${vn}　${TOWN[e.node]?.short}に${kindIcon(q.kind)}届けた <b>+${fmt(e.money * r.res.mult)}</b>`, cls: 'deliver' });
      if (e.type === 'final') SFX.final();
    } else if (e.type === 'pickup') {
      SFX.pickup();
      const q = state.today.requests.find((x) => x.id === e.req);
      float(at, '積んだ', '#e8e0ff');
      r.log.push({ t: e.t, html: `${vn}　${TOWN[e.node]?.short}で${kindIcon(q.kind)}積んだ（→${TOWN[q.to].short}）`, cls: 'pick' });
    } else if (e.type === 'show') {
      SFX.show(SHOWS[e.show].mp >= 7);
      float(at, `${SHOWS[e.show].name}！ 習熟+${e.mastery}${e.maxMp ? ` MP+${e.maxMp}` : ''}`, '#c8a8ff', true);
      fx(at, e.show);
      r.log.push({ t: e.t, html: `${vn}　${TOWN[e.node]?.short}で${SHOWS[e.show].name}　${icon('mastery')}+${e.mastery}${e.maxMp ? `　${icon('mp')}最大+${e.maxMp}（初めて）` : ''}`, cls: 'show' });
      if (r.res.broadcast) { addLive(e.pts * r.res.cam); comment('show'); }
    } else if (e.type === 'hl') {
      if (!r.res.broadcast) continue;
      SFX.hl(e.pts);
      float(at, `${HL_NAME[e.hl]} +${Math.round(e.pts * r.res.cam)}`, '#7ff0ff', e.hl === 'meet' || e.hl === 'loop');
      fx(at, e.hl);
      addLive(e.pts * r.res.cam);
      if (Math.random() < (e.hl === 'cross' || e.hl === 'sky' ? 0.3 : 0.8)) comment(e.hl);
      if (e.hl !== 'cross' && e.hl !== 'sky') r.log.push({ t: e.t, html: `${vn || '2台'}　${HL_NAME[e.hl]} ${icon('eye')}+${Math.round(e.pts * r.res.cam)}`, cls: 'hl' });
    }
  }
  if (changed) renderSide();
}

function fx(at, kind) {
  if (!map.anim) return;
  map.anim.fx.push({ x: at.x, y: at.y, kind, born: performance.now(), seed: Math.random() * 10 });
  if (map.anim.fx.length > 30) map.anim.fx.shift();
}
function float(at, text, color, big = false) {
  map.anim.floats.push({ x: at.x, y: at.y, text, color, big, born: performance.now() });
  if (map.anim.floats.length > 40) map.anim.floats.shift();
}
function addLive(n) { ui.run.live += n; renderLive(); }
function comment(kind) {
  const list = COMMENTS[kind] || COMMENTS.show;
  const txt = list[Math.floor(Math.random() * list.length)];
  ui.run.comments.push(txt);
  if (ui.run.comments.length > 5) ui.run.comments.shift();
  renderLive();
}
function renderLive() {
  const r = ui.run;
  $('#live').innerHTML = `<div class="onair"><i></i>LIVE</div><div class="viewers">${icon('eye')}<b>${fmt(r.live)}</b><small>人が見ている</small></div>
    <div class="comments">${r.comments.map((c) => `<div>${c}</div>`).join('')}</div>`;
}

function endRun() {
  const r = ui.run;
  if (!r) return;
  const res = r.res;
  const before = { maxMp: state.maxMp };
  const { ups } = applyDay(state, res);
  ui.run = null;
  map.anim = null;
  $('#live').classList.add('hidden');
  $('#clock').classList.add('hidden');
  ui.lastNight = { res, ups, before };
  state.night = { res: { ...res, events: [], vehicles: res.vehicles.map((x) => ({ ...x, stops: [], moves: [] })) }, ups, before };
  save();
  if (state.phase === 'end') {
    recordEnd();
    SFX.cheer();
    openDlg('end');
  } else {
    SFX.night();
    if (ups.length) setTimeout(() => SFX.level(), 500);
    ui.nightTab = 'sum';
    openDlg('night');
  }
  refresh();
}

function skipRun() {
  if (!ui.run) return;
  const r = ui.run;
  r.t = DAY_END + 1;
  // 音は鳴らさず、残りの出来事を一度に
  const evs = r.res.events;
  while (r.idx < evs.length) {
    const e = evs[r.idx++];
    if (r.res.broadcast && (e.type === 'hl' || e.type === 'show')) r.live += e.pts * r.res.cam;
  }
  endRun();
}

function recordEnd() {
  const recs = loadRecords();
  recs.push({ viewers: state.ended.viewers, day: state.ended.day, date: new Date().toISOString().slice(0, 10) });
  recs.sort((a, b) => b.viewers - a.viewers);
  localStorage.setItem(REC_KEY, JSON.stringify(recs.slice(0, 10)));
}

// ---------- 窓（ダイアログ） ----------
function openDlg(kind) {
  ui.dlg = kind;
  renderDlg();
}
function closeDlg() {
  ui.dlg = null;
  $('#dlg').classList.add('hidden');
  $('#dlg').innerHTML = '';
}

function renderDlg() {
  const d = $('#dlg');
  if (!ui.dlg) return closeDlg();
  d.classList.remove('hidden');
  const keep = d.querySelector('.dscroll')?.scrollTop || 0;
  let html = '';
  if (ui.dlg === 'night') html = nightHtml();
  else if (ui.dlg === 'end') html = endHtml();
  else if (ui.dlg === 'help') html = frame('遊び方', helpHtml(), 'help');
  else if (ui.dlg === 'book') html = frame('図鑑', bookHtml(state), 'book');
  else if (ui.dlg === 'settings') html = frame('設定', settingsHtml(), 'settings');
  d.innerHTML = html;
  const sc = d.querySelector('.dscroll');
  if (sc) sc.scrollTop = ui.scroll['dlg' + ui.dlg + ui.nightTab] ?? keep;
}

function frame(title, body, cls) {
  return `<div class="panel ${cls}"><div class="ptitle"><b>${title}</b><button class="close" data-act="close" title="閉じる（Esc）">×</button></div><div class="dscroll">${body}</div></div>`;
}

function nightHtml() {
  const L = ui.lastNight;
  const res = L.res;
  const s = state;
  const tabs = [['sum', '今日のまとめ'], ['money', `お金の研究`], ['mastery', '習熟の研究'], ['veh', '乗り物']];
  const tabBar = `<div class="tabs">${tabs.map(([k, n]) => `<button class="tab ${ui.nightTab === k ? 'on' : ''}" data-ntab="${k}">${k === 'money' ? icon('coin') : k === 'mastery' ? icon('mastery') : k === 'veh' ? vehicleIcon('broom') : icon('clock')}${n}${k !== 'sum' && canBuyIn(k) ? '<i class="new"></i>' : ''}</button>`).join('')}</div>`;
  let body = '';
  if (ui.nightTab === 'sum') body = summaryHtml(res, L);
  else if (ui.nightTab === 'veh') body = vehicleShopHtml();
  else body = researchHtml(ui.nightTab);
  return `<div class="panel night"><div class="ptitle"><b>${s.day}日目の夜</b><span class="have">${icon('coin')}<b>${fmt(s.money)}</b>　${icon('mastery')}<b>${fmt(s.mastery)}</b></span><span class="pmenu"><button data-act="help" title="遊び方">？</button><button data-act="book" title="図鑑">≡</button><button data-act="settings" title="設定">⚙</button></span></div>
    ${tabBar}<div class="dscroll">${body}</div>
    <div class="pfoot"><button class="btn go" data-act="nextDay">${s.day + 1}日目の朝へ ▶</button></div></div>`;
}

function canBuyIn(tab) {
  if (tab === 'veh') {
    return VEHICLE_ORDER.some((k) => vehicleUnlocked(state, k) && vehicleRoom(state, k) && state.vehicles.length < MAX_VEHICLES && state.money >= vehiclePrice(k, state.vehicles.filter((v) => v.kind === k).length));
  }
  return RESEARCH.some((r) => r.tree === tab && r.kind !== 'buy' && researchState(state, r.id).ok);
}

function summaryHtml(res, L) {
  const s = state;
  const rows = [];
  rows.push(`<div class="sumrow">${icon('box')}届けた荷物<b>${res.delivered.length}</b><small>報酬 ${fmt(res.base)}</small></div>`);
  if (res.mail) rows.push(`<div class="sumrow">${icon('reg')}定期便の手紙<b>+${fmt(res.mail)}</b></div>`);
  if (res.broadcast) rows.push(`<div class="sumrow">${icon('eye')}視聴者<b>${fmt(res.viewers)}</b><small>お金 ×${res.mult.toFixed(2)}（1＋視聴者÷${VIEWER_DIV}）</small></div>`);
  rows.push(`<div class="sumrow big">${icon('coin')}お金<b>+${fmt(res.money)}</b></div>`);
  rows.push(`<div class="sumrow">${icon('mastery')}習熟<b>+${res.mastery}</b><small>${res.shows.map((x) => `${TOWN[x.town].short}で${SHOWS[x.show].name}`).join('・') || '演目なし'}</small></div>`);
  if (res.maxMpGain) rows.push(`<div class="sumrow">${icon('mp')}最大MP<b>+${res.maxMpGain}</b><small>初めての演目</small></div>`);
  if (res.broadcast) rows.push(`<div class="sumrow">${icon('fan')}ファン<b>+${fmt(res.fansGain)}</b><small>見せ場 ${res.hype}点 ×${res.cam}（カメラ）×${FAN_RATE}${res.fanDecay < 1 ? ` ×${Math.round(res.fanDecay * 100) / 100}（長引くと日ごとに半分）` : ''}</small></div>`);
  const hl = res.broadcast ? `<div class="hlrow">${Object.entries(res.hl).filter(([, n]) => n).map(([k, n]) => `<span>${HL_NAME[k]} <b>${n}</b></span>`).join('') || '<span class="muted">見せ場なし</span>'}</div>` : '<p class="muted small">配信は「空の目」の研究（お金）で始まる。始まると、見せ場の点で視聴者が増え、お金が増える。</p>';
  const ups = L.ups.map((u) => `<div class="sumrow up">${townIcon(u.town, 'ic')}${TOWN[u.town].name}が<b>Lv${u.level}</b>に<small>報酬と依頼が増える</small></div>`).join('');
  const missed = s.today.requests.filter((q) => !res.delivered.includes(q.id)).length;
  const per = res.vehicles.map((x, i) => { const vi = state.vehicles.findIndex((v) => v.id === x.id); return `<div class="vrow" style="--vc:${VCOLORS[(vi < 0 ? i : vi) % VCOLORS.length]}"><i class="dot"></i>${vehicleIcon(x.kind, 'ic v')}<b>${VEHICLES[x.kind].name} ${x.id.slice(1)}</b><span>${icon('box')}${x.delivered.length}</span><span>${icon('coin')}${fmt(x.money)}</span>${x.mastery ? `<span>${icon('mastery')}${x.mastery}</span>` : ''}${res.broadcast ? `<span>${icon('eye')}${x.hype}</span>` : ''}</div>`; }).join('');
  return `<div class="sumgrid"><div>${rows.join('')}</div><div><h4>乗り物ごと</h4>${per}${res.broadcast ? '<h4>見せ場</h4>' : ''}${hl}${ups}${missed ? `<p class="muted small">届けなかった依頼 ${missed}（明日は新しい依頼になる）</p>` : ''}</div></div>`;
}

function researchHtml(tree) {
  const s = state;
  const items = RESEARCH.filter((r) => r.tree === tree && r.kind !== 'buy');
  return `<div class="rgrid">${items.map((r) => {
    const st = researchState(s, r.id);
    const lv = researchLevel(s, r.id);
    const total = r.costs.length;
    const cost = researchCost(s, r.id);
    const name = r.names ? (lv < r.names.length ? r.names[lv] : r.names[r.names.length - 1]) : r.name;
    const lvTxt = total > 1 ? `<small class="lv">${lv}/${total}</small>` : '';
    const cls = st.done ? 'done' : st.locked ? 'locked' : st.ok ? 'can' : 'short';
    const btn = st.done ? '<span class="donebadge">済み</span>' : st.locked ? `<span class="lock">${st.reason}</span>` : `<button class="buy" data-buy="${r.id}" ${st.ok ? '' : 'disabled'}>${tree === 'money' ? icon('coin') : icon('mastery')}${fmt(cost)}</button>`;
    return `<div class="rcard ${cls}">${researchIcon(r, 'ic r')}<div class="rtext"><b>${r.id === 'meal' ? `食事：${name}` : name}</b>${lvTxt}<span>${r.desc}</span></div>${btn}</div>`;
  }).join('')}</div>`;
}

function vehicleShopHtml() {
  const s = state;
  const kinds = VEHICLE_ORDER.map((k) => {
    const V = VEHICLES[k];
    const unlocked = vehicleUnlocked(s, k);
    const owned = s.vehicles.filter((v) => v.kind === k).length;
    const price = vehiclePrice(k, owned);
    const room = vehicleRoom(s, k);
    const full = s.vehicles.length >= MAX_VEHICLES;
    const can = unlocked && room && !full && s.money >= price;
    return `<div class="rcard ${unlocked ? (can ? 'can' : 'short') : 'locked'}">${vehicleIcon(k, 'ic r')}<div class="rtext"><b>${V.name}</b><small class="lv">${owned}台${V.max ? `/${V.max}` : ''}</small>
      <span>${icon('box')}${V.cap}　速さ${V.speed}　${icon('mp')}${V.mp}/日</span></div>
      ${unlocked ? (room ? `<button class="buy" data-bveh="${k}" ${can ? '' : 'disabled'}>${icon('coin')}${fmt(price)}</button>` : '<span class="lock">これ以上ふやせない</span>') : '<span class="lock">習熟の研究で開く</span>'}</div>`;
  }).join('');
  const swaps = s.vehicles.map((v) => {
    const opts2 = VEHICLE_ORDER.filter((k) => k !== v.kind && vehicleUnlocked(s, k) && vehicleRoom(s, k)).map((k) => {
      const price = vehiclePrice(k, s.vehicles.filter((x) => x.kind === k).length);
      return `<button class="buy small" data-swap="${v.id}:${k}" ${s.money >= price ? '' : 'disabled'}>${vehicleIcon(k, 'ic')}${fmt(price)}</button>`;
    }).join('');
    return `<div class="swaprow" style="--vc:${vColor(v)}"><i class="sw"></i>${vehicleIcon(v.kind, 'ic')}<b>${vName(v)}</b>${opts2 ? `<span class="muted">乗り換え</span>${opts2}` : '<span class="muted">乗り換え先なし</span>'}</div>`;
  }).join('');
  return `<h4>乗り物を増やす <small class="muted">${s.vehicles.length}/${MAX_VEHICLES}台</small></h4><div class="rgrid">${kinds}</div>
    <h4>乗り換える <small class="muted">古い乗り物を新しい種類に（順路と定期便は外れる）</small></h4>${swaps}`;
}

function endHtml() {
  const e = state.ended;
  const recs = loadRecords();
  const best = recs[0];
  return `<div class="panel end"><div class="ptitle"><b>最後の届け物、到着！</b><span class="pmenu" style="margin-left:auto"><button data-act="help" title="遊び方">？</button><button data-act="book" title="図鑑">≡</button><button data-act="settings" title="設定">⚙</button></span></div><div class="dscroll">
    <div class="endart">${townIcon('castle', 'ic huge')}<div class="boom">★</div></div>
    <p class="story">ほうき星運送の運び屋は、空の目の前で闇の谷を飛び越え、魔王城の門に「最後の届け物」を突っ込ませた。<br>
    箱の中は、世界じゅうの町から集めた<b>「ほうき星祭りの招待状」</b>。配信を見ていた魔王は、こっそりファンになっていたらしい。</p>
    <div class="score">${icon('eye')}最後の視聴者<b>${fmt(e.viewers)}</b>人</div>
    <p class="muted">${e.day}日で届けた。${best && best.viewers > e.viewers ? `これまでの一番は ${fmt(best.viewers)}人` : 'これまでで一番！'}</p>
    <div class="endhist">${historyHtml(state)}</div>
    <div class="rec">${recs.slice(0, 5).map((r, i) => `<div>${i + 1}. ${icon('eye')}${fmt(r.viewers)}人・${r.day}日 <small>${r.date}</small></div>`).join('')}</div>
    </div><div class="pfoot"><button class="btn" data-act="toTitle">タイトルへ</button><button class="btn go" data-act="newGame">もう一度（新しい依頼で）</button></div></div>`;
}

function settingsHtml() {
  return `<div class="setrow"><label>音量</label><input type="range" min="0" max="1" step="0.1" value="${getVolume()}" data-vol><b>${Math.round(getVolume() * 10)}</b><button class="btn small" data-act="mute">${getVolume() > 0 ? '音を切る' : '音を戻す'}</button></div>
    <div class="setrow"><label>走る速さ（はじめ）</label>${[1, 2, 4].map((x) => `<button class="btn small ${opts.speed === x ? 'on' : ''}" data-speed="${x}">×${x}</button>`).join('')}</div>
    <div class="setrow"><label>はじめから</label><button class="btn small danger" data-act="reset">いまの遊びを消して、はじめから</button></div>
    <p class="muted small">保存はこのブラウザに自動。版 ${VERSION}</p>`;
}

// ---------- タイトル ----------
function showTitle() {
  const has = !!loadSave();
  const recs = loadRecords();
  $('#title').classList.remove('hidden');
  const skyline = ['forest', 'wheat', 'home', 'mill', 'bell', 'lake', 'flower', 'quarry', 'star', 'snow', 'dragon', 'castle'].map((id) => townIcon(id, 'ic t')).join('');
  $('#title').innerHTML = `<div class="tsky"><div class="flyer"><i class="tail"></i>${vehicleIcon('broom', 'ic f')}</div><div class="flyer f2"><i class="tail"></i>${vehicleIcon('carpet', 'ic f')}</div><div class="flyer f3"><i class="tail"></i>${vehicleIcon('wyvern', 'ic f')}</div></div><div class="skyline">${skyline}</div><div class="tbox">
    <div class="logo-big"><span class="comet">${icon('star', 'ic')}</span>ほうき星運送<small>Comet Courier</small></div>
    <p class="lead">魔法で道を引いて、荷物を届けよう。<br>空の上から配信されて、見せ場で視聴者を集めよう。<br>最後は、魔王城へ「最後の届け物」を。</p>
    <div class="tbtns">
      ${has ? '<button class="btn go" data-act="continue">つづきから</button>' : ''}
      <button class="btn ${has ? '' : 'go'}" data-act="${has ? 'confirmNew' : 'newGame'}">はじめから</button>
      <button class="btn" data-act="help">遊び方</button>
    </div>
    ${recs.length ? `<div class="trec">一番の記録：${icon('eye')}${fmt(recs[0].viewers)}人（${recs[0].day}日）</div>` : ''}
    <div class="tver">版 ${VERSION}</div>
  </div>`;
}

function startGame(s) {
  stopRun();
  ui.guide = null; ui.pinReq = false; ui.hiReq = null;
  state = s;
  ui.selV = s.vehicles[0].id;
  ui.mode = 'route';
  ui.roadFrom = null;
  ui.tab = 'veh';
  $('#title').classList.add('hidden');
  closeDlg();
  map.fitted = false;
  map.resize();
  if (state.phase === 'night' || state.phase === 'end') { ui.lastNight = state.night || { res: simulateDay(state), ups: [], before: {} }; }
  refresh();
  if (state.phase === 'night') openDlg('night');
  if (state.phase === 'end') openDlg('end');
  if (state.day === 1 && !state.roads.length) { ui.mode = 'road'; refresh(); toast('まず「道」で、本店から麦畑の村へ道を引いてみよう'); }
}

// ---------- 押す（まとめて受ける） ----------
document.addEventListener('click', (e) => {
  unlock();
  const b = e.target.closest('button, [data-v], [data-q]');
  if (!b) return;
  const ds = b.dataset;
  if (ds.mode) { ui.mode = ds.mode; ui.roadFrom = null; SFX.click(); refresh(); return; }
  if (ds.road) { ui.roadType = ds.road; ui.mode = 'road'; SFX.click(); refresh(); return; }
  if (ds.part) { ui.partType = ds.part; ui.mode = 'part'; SFX.click(); refresh(); return; }
  if (ds.tab) { ui.pinReq = false; ui.hiReq = null; ui.tab = ds.tab; SFX.click(); refresh(); return; }
  if (ds.ntab) { ui.nightTab = ds.ntab; SFX.click(); renderDlg(); return; }
  if (ds.rm) { const [vid, i] = ds.rm.split(':'); removeStop(state, vid, Number(i)); SFX.remove(); refresh(); return; }
  if (ds.clear) { clearRoute(state, ds.clear); SFX.remove(); refresh(); return; }
  if (ds.reg) {
    const v = state.vehicles.find((x) => x.id === ds.reg);
    const r = setRegular(state, v.id, !v.regular);
    if (!r.ok) toast(r.reason, true); else { SFX.place(); toast(v.regular ? '定期便にした：明日からもこの順路で走る' : '定期便を外した'); }
    refresh(); return;
  }
  if (ds.buy) {
    const r = buyResearch(state, ds.buy);
    if (r.ok) { SFX.research(); toast(`「${RESEARCH_BY_ID[ds.buy].name}」を研究した`); } else toast(r.reason || '足りない', true);
    renderDlg(); refresh(); return;
  }
  if (ds.bveh) { const r = buyVehicle(state, ds.bveh); if (r.ok) { SFX.research(); toast(`${VEHICLES[ds.bveh].name}が増えた`); } else toast(r.reason, true); renderDlg(); refresh(); return; }
  if (ds.swap) { const [vid, k] = ds.swap.split(':'); const r = swapVehicle(state, vid, k); if (r.ok) { SFX.research(); toast(`${VEHICLES[k].name}に乗り換えた`); } else toast(r.reason, true); renderDlg(); refresh(); return; }
  if (ds.speed) { opts.speed = Number(ds.speed); saveOpts(); SFX.click(); if (ui.run) renderSide(); else renderDlg(); return; }
  if (ds.v && !e.target.closest('select, button')) { ui.selV = ds.v; ui.mode = 'route'; ui.roadFrom = null; SFX.click(); refresh(); return; }
  const act = ds.act;
  if (!act) return;
  if (act === 'go') depart();
  else if (act === 'skip') skipRun();
  else if (act === 'undo') { if (undoBuild(state)) { SFX.remove(); ui.roadFrom = null; refresh(); } }
  else if (act === 'nextDay') { ui.pinReq = false; ui.hiReq = null; nextDay(state); closeDlg(); ui.selV = state.vehicles.find((v) => !v.regular)?.id || state.vehicles[0].id; ui.tab = 'veh'; SFX.click(); refresh(); }
  else if (act === 'openNight') { if (state?.phase === 'night') openDlg('night'); }
  else if (act === 'openEnd') { if (state?.phase === 'end') openDlg('end'); }
  else if (act === 'close') { closeDlg(); if (state?.phase === 'night') openDlg('night'); else if (state?.phase === 'end') openDlg('end'); }
  else if (act === 'help' || act === 'book' || act === 'settings') { openDlg(act); }
  else if (act === 'continue') { const s = loadSave(); if (s) startGame(s); }
  else if (act === 'newGame') { startGame(newGame()); }
  else if (act === 'confirmNew') { if (confirm('いまの遊びを消して、はじめから始める？')) startGame(newGame()); }
  else if (act === 'toTitle') { stopRun(); closeDlg(); state = null; showTitle(); }
  else if (act === 'menu') { stopRun(); closeDlg(); if (state) localStorage.setItem(SAVE_KEY, serialize(state)); state = null; showTitle(); }
  else if (act === 'cancelRoad') { ui.roadFrom = null; SFX.click(); refresh(); }
  else if (act === 'mute') { opts.volume = getVolume() > 0 ? 0 : 0.5; setVolume(opts.volume); saveOpts(); renderDlg(); }
  else if (act === 'reset') { if (confirm('いまの遊びを消して、はじめから始める？')) { localStorage.removeItem(SAVE_KEY); startGame(newGame()); } }
});

document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.dataset.show) {
    const [vid, i] = el.dataset.show.split(':');
    const r = setShow(state, vid, Number(i), el.value || null);
    if (!r.ok) { toast(r.reason, true); }
    else SFX.click();
    refresh();
  }
});
document.addEventListener('input', (e) => {
  if (e.target.dataset.vol !== undefined) { opts.volume = Number(e.target.value); setVolume(opts.volume); saveOpts(); e.target.nextElementSibling.textContent = Math.round(opts.volume * 10); }
});
document.addEventListener('click', (e) => {
  const q = e.target.closest('[data-q]');
  if (q) { ui.hiReq = ui.hiReq === q.dataset.q && ui.pinReq ? null : q.dataset.q; ui.pinReq = !!ui.hiReq; map.draw(); }
});
document.addEventListener('mouseover', (e) => {
  if (ui.pinReq) return;
  const q = e.target.closest('[data-q]');
  const id = q ? q.dataset.q : null;
  if (id !== ui.hiReq) { ui.hiReq = id; map.draw(); }
});
document.addEventListener('scroll', (e) => {
  const el = e.target;
  if (!(el instanceof HTMLElement)) return;
  if (el.classList.contains('scroll') && state && !ui.run) ui.scroll[ui.tab + state.phase] = el.scrollTop;
  if (el.classList.contains('dscroll')) ui.scroll['dlg' + ui.dlg + ui.nightTab] = el.scrollTop;
}, true);

document.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, select')) return;
  if (e.key === 'Escape') {
    if (ui.dlg && ui.dlg !== 'night' && ui.dlg !== 'end') { closeDlg(); if (state?.phase === 'night') openDlg('night'); else if (state?.phase === 'end') openDlg('end'); return; }
    if (ui.roadFrom) { ui.roadFrom = null; refresh(); }
    return;
  }
  if (!state || ui.dlg) return;
  if (state.phase === 'plan' && !ui.run) {
    if (e.key === '1') { ui.mode = 'route'; ui.roadFrom = null; refresh(); }
    else if (e.key === '2') { ui.mode = 'road'; ui.roadFrom = null; refresh(); }
    else if (e.key === '3') { ui.mode = 'part'; ui.roadFrom = null; refresh(); }
    else if (e.key === 'z' || e.key === 'Z') { if (undoBuild(state)) { SFX.remove(); ui.roadFrom = null; refresh(); } }
  }
});

$('#zoomIn').addEventListener('click', () => map.zoom(1.25));
$('#zoomOut').addEventListener('click', () => map.zoom(1 / 1.25));
$('#zoomFit').addEventListener('click', () => { map.fitted = false; map.fit(); map.draw(); });
window.addEventListener('resize', () => map.resize());
new ResizeObserver(() => map.resize()).observe($('#mapWrap'));
window.addEventListener('beforeunload', () => { if (state) localStorage.setItem(SAVE_KEY, serialize(state)); });

// 確かめ用（?test=...）
if (window.parent !== window || /[?&]test/.test(location.search)) window.__cc = { get state() { return state; }, ui, refresh, startGame, newGame, depart, skipRun, openDlg, map };

showTitle();
map.resize();
