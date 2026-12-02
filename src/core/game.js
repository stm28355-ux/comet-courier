// ゲームの心臓部。1日の流れ（simulateDay は純粋な関数：同じ状態なら同じ結果）
import { TOWNS, TOWN, HOME, CASTLE } from '../data/map.js';
import {
  DAY_START, DAY_END, STOP_HOURS, SHOW_HOURS, START_MP, VEHICLES, MAX_VEHICLES, ROADS, PARTS, SHOWS, SHOW_ORDER, KINDS,
  HYPE, SPEED_LINE, SPEED_LEN, MEET_HOURS, LEVEL_AT, MAX_LEVEL, MAIL_PER_LEVEL, FAN_RATE, FAN_LATE_DAY, VIEWER_DIV,
  RESEARCH, RESEARCH_BY_ID, vehiclePrice, vehicleSpeed,
} from '../data/content.js';
import { rng } from './rng.js';
import { dist } from './geom.js';
import { getNet, shortest, edgeHours, roadCheck, waypointCheck, partCheck, upgradeCheck, nodeById } from './network.js';

export const SAVE_VERSION = 1;

// ---------- はじめ ----------
export function newGame(seed = Math.floor(Math.random() * 1e9)) {
  const towns = {};
  for (const t of TOWNS) towns[t.id] = { open: t.tier <= 0, buzz: 0, level: 1 };
  const state = {
    v: SAVE_VERSION,
    seed,
    day: 1,
    phase: 'plan',
    money: 0,
    mastery: 0,
    maxMp: START_MP,
    fans: 0,
    flags: { show_fireworks: true },
    research: {},
    towns,
    nodes: TOWNS.map((t) => ({ id: t.id, x: t.x, y: t.y, town: t.id })),
    roads: [],
    seq: 1,
    vehicles: [newVehicle('broom', 1)],
    today: null,
    preview: null,
    builds: [], // 今日作った物（取り消し用）
    spent: 0, // 今日、道と部品に使った MP
    stats: { delivered: 0, shows: 0, earned: 0, bestViewers: 0, highlights: {}, partsBuilt: {}, roadsBuilt: {}, showsDone: {}, vehicleDays: {} },
    ended: null,
    performed: {}, // 町ごとに演じた演目（初めてなら最大MP）
    history: [],
  };
  morning(state);
  return state;
}

function newVehicle(kind, n) {
  return { id: 'v' + n, kind, route: [], shows: {}, regular: false };
}

// ---------- 朝 ----------
export function openTowns(state) {
  return TOWNS.filter((t) => t.id !== CASTLE && state.towns[t.id].open).map((t) => t.id);
}

function levelMult(state, a, b) {
  const la = state.towns[a].level, lb = state.towns[b].level;
  return 1 + 0.2 * ((la + lb) / 2 - 1);
}

export function rewardFor(state, from, to, kind) {
  const d = dist(TOWN[from], TOWN[to]);
  const sign = 1 + (state.research.sign || 0) * 0.25;
  return Math.round((8 + d / 8) * KINDS[kind].mult * levelMult(state, from, to) * sign);
}

function maxCap(state) {
  return Math.max(...state.vehicles.map((v) => VEHICLES[v.kind].cap));
}

function makeRequest(state, r, id) {
  const open = openTowns(state);
  const weights = open.map((t) => state.towns[t].level);
  let from = r() < 0.35 ? HOME : r.pick(open, weights);
  const dests = open.filter((t) => t !== from);
  const to = r.pick(dests, dests.map((t) => state.towns[t].level));
  let kind = 'normal';
  const k = r();
  if (state.day >= 3 && k < 0.18) kind = 'fragile';
  else if (state.day >= 5 && k < 0.33 && maxCap(state) >= 2) kind = 'big';
  return { id, from, to, kind, reward: rewardFor(state, from, to, kind) };
}

export function morning(state) {
  const r = rng(state.seed, 'day', state.day);
  const open = openTowns(state);
  let requests = [];
  let spots = [];
  if (state.day === 1) {
    requests = [
      { id: '1-0', from: HOME, to: 'wheat', kind: 'normal', reward: rewardFor(state, HOME, 'wheat', 'normal') },
      { id: '1-1', from: HOME, to: 'mill', kind: 'normal', reward: rewardFor(state, HOME, 'mill', 'normal') },
      { id: '1-2', from: 'wheat', to: 'mill', kind: 'normal', reward: rewardFor(state, 'wheat', 'mill', 'normal') },
    ];
    spots = [{ town: 'wheat', crowd: 1 }];
  } else {
    const n = Math.min(14, 2 + Math.floor(open.length * 0.75));
    if (state.preview) {
      const p = state.preview;
      requests.push({ ...p, id: `${state.day}-p`, reward: rewardFor(state, p.from, p.to, p.kind) });
    }
    for (let i = requests.length; i < n; i++) requests.push(makeRequest(state, r, `${state.day}-${i}`));
    const nSpots = Math.min(3, 1 + Math.floor(open.length / 4));
    const cand = open.filter((t) => t !== HOME);
    for (let i = 0; i < nSpots && cand.length; i++) {
      const t = r.pick(cand, cand.map((c) => state.towns[c].level));
      cand.splice(cand.indexOf(t), 1);
      const c = r();
      let crowd = c < 0.5 ? 1 : c < 0.85 ? 2 : 3;
      if (state.towns[t].level >= 4 && crowd < 3 && r() < 0.5) crowd++;
      spots.push({ town: t, crowd });
    }
  }
  if (state.flags.castleOpen && state.towns[CASTLE].open) {
    requests.unshift({ id: `${state.day}-final`, from: HOME, to: CASTLE, kind: 'final', reward: 0 });
  }
  // 明日の予告（1つ）
  const pr = rng(state.seed, 'preview', state.day + 1);
  const p = makeRequest(state, pr, 'preview');
  state.preview = { from: p.from, to: p.to, kind: p.kind };
  state.today = { requests, spots };
  state.builds = [];
  state.spent = 0;
  state.phase = 'plan';
  // 定期便でない乗り物の順路は空に
  for (const v of state.vehicles) {
    if (!v.regular) v.route = [];
    v.shows = {};
  }
  dropUnreachable(state);
}

// ---------- 計画 ----------
export function vehicleRunMp(state, v) {
  if (!v.route.length) return 0;
  const m = VEHICLES[v.kind].mp;
  return v.regular ? Math.ceil(m / 2) : m;
}

export function mpUsed(state) {
  let used = state.spent;
  for (const v of state.vehicles) {
    used += vehicleRunMp(state, v);
    for (const s of Object.values(v.shows)) used += SHOWS[s].mp;
  }
  return used;
}
export const mpLeft = (state) => state.maxMp - mpUsed(state);

export function spotAt(state, town) {
  return state.today.spots.find((s) => s.town === town) || null;
}

// その舞台で演目を予定している乗り物
export function spotTakenBy(state, town) {
  for (const v of state.vehicles) {
    for (const [i, s] of Object.entries(v.shows)) if (v.route[i] === town && s) return { v, i: Number(i) };
  }
  return null;
}

export function addStop(state, vid, nodeId) {
  const v = state.vehicles.find((x) => x.id === vid);
  if (!v) return { ok: false, reason: '乗り物がない' };
  const net = getNet(state);
  const last = v.route.length ? v.route[v.route.length - 1] : HOME;
  if (last === nodeId) return { ok: false, reason: 'いまと同じ所' };
  const path = shortest(net, vehicleSpeed(state, v.kind), last, nodeId);
  if (!path) return { ok: false, reason: '道がつながっていない' };
  if (!v.route.length && mpLeft(state) < vehicleRunMp(state, { ...v, route: [nodeId] })) return { ok: false, reason: 'MP が足りない' };
  v.route.push(nodeId);
  return { ok: true };
}

export function removeStop(state, vid, idx) {
  const v = state.vehicles.find((x) => x.id === vid);
  if (!v || idx < 0 || idx >= v.route.length) return;
  v.route.splice(idx, 1);
  const shows = {};
  for (const [i, s] of Object.entries(v.shows)) {
    const n = Number(i);
    if (n < idx) shows[n] = s;
    else if (n > idx) shows[n - 1] = s;
  }
  v.shows = shows;
  // つながらなくなった所を落とす
  dropUnreachable(state);
}

export function clearRoute(state, vid) {
  const v = state.vehicles.find((x) => x.id === vid);
  if (!v) return;
  v.route = [];
  v.shows = {};
}

export function setShow(state, vid, idx, showId) {
  const v = state.vehicles.find((x) => x.id === vid);
  if (!v) return { ok: false };
  const town = v.route[idx];
  if (!showId) { delete v.shows[idx]; return { ok: true }; }
  if (!spotAt(state, town)) return { ok: false, reason: 'ここは今日の舞台ではない' };
  if (!state.flags['show_' + showId]) return { ok: false, reason: 'まだ研究していない演目' };
  const taken = spotTakenBy(state, town);
  if (taken && !(taken.v === v && taken.i === idx)) return { ok: false, reason: 'この舞台はほかの乗り物が演じる' };
  const before = v.shows[idx];
  const extra = SHOWS[showId].mp - (before ? SHOWS[before].mp : 0);
  if (extra > mpLeft(state)) return { ok: false, reason: 'MP が足りない' };
  v.shows[idx] = showId;
  return { ok: true };
}

export function regularSlots(state) {
  return state.research.reg || 0;
}

export function setRegular(state, vid, on) {
  const v = state.vehicles.find((x) => x.id === vid);
  if (!v) return { ok: false };
  if (on) {
    const used = state.vehicles.filter((x) => x.regular).length;
    if (used >= regularSlots(state)) return { ok: false, reason: '定期便の枠がない' };
    if (!v.route.length) return { ok: false, reason: '先に順路を決める' };
  }
  v.regular = on;
  return { ok: true };
}

function dropUnreachable(state) {
  const net = getNet(state);
  for (const v of state.vehicles) {
    let last = HOME;
    const keep = [];
    const shows = {};
    v.route.forEach((n, i) => {
      if (n !== last && shortest(net, vehicleSpeed(state, v.kind), last, n)) {
        if (v.shows[i]) shows[keep.length] = v.shows[i];
        keep.push(n);
        last = n;
      }
    });
    v.route = keep;
    v.shows = shows;
  }
}

// 道を作る。a・b は {node} か {point}
export function buildRoad(state, aSel, bSel, type) {
  const a = aSel.node || aSel.point, b = bSel.node || bSel.point;
  const aId = aSel.node?.id || null, bId = bSel.node?.id || null;
  for (const sel of [aSel, bSel]) {
    if (sel.point) {
      const w = waypointCheck(state, sel.point);
      if (!w.ok) return w;
    }
  }
  const chk = roadCheck(state, a, b, type, aId, bId);
  if (!chk.ok) return chk;
  if (chk.cost > mpLeft(state)) return { ok: false, reason: 'MP が足りない', cost: chk.cost };
  const nodes = [...state.nodes];
  const made = [];
  const idOf = (sel) => {
    if (sel.node) return sel.node.id;
    const id = 'w' + state.seq++;
    nodes.push({ id, x: sel.point.x, y: sel.point.y });
    made.push(id);
    return id;
  };
  const ia = idOf(aSel), ib = idOf(bSel);
  const road = { id: 'r' + state.seq++, a: ia, b: ib, type, part: null, day: state.day };
  state.nodes = nodes;
  state.roads = [...state.roads, road];
  state.spent += chk.cost;
  state.builds.push({ kind: 'road', road: road.id, nodes: made, cost: chk.cost });
  state.stats.roadsBuilt[type] = (state.stats.roadsBuilt[type] || 0) + 1;
  return { ok: true, road, cost: chk.cost, end: ib };
}

export function buildPart(state, roadId, part) {
  const road = state.roads.find((r) => r.id === roadId);
  if (!road) return { ok: false, reason: '道がない' };
  const chk = partCheck(state, road, part);
  if (!chk.ok) return chk;
  if (chk.cost > mpLeft(state)) return { ok: false, reason: 'MP が足りない' };
  const prev = road.part || null;
  state.roads = state.roads.map((r) => (r.id === roadId ? { ...r, part } : r));
  state.spent += chk.cost;
  state.builds.push({ kind: 'part', road: roadId, cost: chk.cost, prev });
  state.stats.partsBuilt[part] = (state.stats.partsBuilt[part] || 0) + 1;
  return { ok: true, cost: chk.cost };
}

export function upgradeRoad(state, roadId) {
  const road = state.roads.find((r) => r.id === roadId);
  if (!road) return { ok: false, reason: '道がない' };
  const chk = upgradeCheck(state, road);
  if (!chk.ok) return chk;
  if (chk.cost > mpLeft(state)) return { ok: false, reason: 'MP が足りない' };
  state.roads = state.roads.map((r) => (r.id === roadId ? { ...r, type: 'stone' } : r));
  state.spent += chk.cost;
  state.builds.push({ kind: 'upgrade', road: roadId, cost: chk.cost });
  state.stats.roadsBuilt.upgrade = (state.stats.roadsBuilt.upgrade || 0) + 1;
  return { ok: true, cost: chk.cost };
}

// 今日作った物を1つ戻す（MP も戻る）
export function undoBuild(state) {
  const b = state.builds.pop();
  if (!b) return false;
  if (b.kind === 'road') {
    const road = state.roads.find((r) => r.id === b.road);
    state.roads = state.roads.filter((r) => r.id !== b.road);
    if (b.nodes.length) state.nodes = state.nodes.filter((n) => !b.nodes.includes(n.id));
    state.stats.roadsBuilt[road.type]--;
  } else if (b.kind === 'part') {
    const road = state.roads.find((r) => r.id === b.road);
    state.stats.partsBuilt[road.part]--;
    state.roads = state.roads.map((r) => (r.id === b.road ? { ...r, part: b.prev || null } : r));
  } else if (b.kind === 'upgrade') {
    state.roads = state.roads.map((r) => (r.id === b.road ? { ...r, type: 'dirt' } : r));
    state.stats.roadsBuilt.upgrade--;
  }
  state.spent -= b.cost;
  dropUnreachable(state);
  return true;
}

// ---------- 1日を走らせる（純粋な関数） ----------
export function simulateDay(state) {
  const net = getNet(state);
  const broadcast = !!state.flags.broadcast;
  const cam = 1 + 0.5 * (state.research.mic || 0);
  const reqs = new Map(state.today.requests.map((q) => [q.id, q]));
  const events = [];
  const vs = [];

  // 1. 乗り物ごとの時刻表（荷物に関係なく決まる）
  for (const v of state.vehicles) {
    if (!v.route.length) continue;
    const V = VEHICLES[v.kind];
    const stops = [{ node: HOME, arrive: DAY_START, depart: DAY_START, idx: -1 }];
    const moves = [];
    let t = DAY_START;
    let cur = HOME;
    let broken = false;
    v.route.forEach((node, i) => {
      if (broken) return;
      const path = shortest(net, vehicleSpeed(state, v.kind), cur, node);
      if (!path) { broken = true; return; }
      const legStart = moves.length;
      for (const st of path.steps) {
        const h = edgeHours(st.road, vehicleSpeed(state, v.kind));
        moves.push({ road: st.road, from: st.from, to: st.to, t0: t, t1: t + h, leg: i });
        t += h;
      }
      const show = v.shows[i] || null;
      const arrive = t;
      const late = arrive > DAY_END + 1e-9;
      const stay = late ? 0 : STOP_HOURS + (show ? SHOW_HOURS : 0);
      stops.push({ node, arrive, depart: arrive + stay, idx: i, show, late, legFrom: legStart, legTo: moves.length });
      t = arrive + stay;
      cur = node;
    });
    vs.push({ v, V, stops, moves, cargo: [], load: 0, money: 0, mastery: 0, hype: 0, maxMp: 0, end: t, delivered: [], picked: [], skipped: [] });
  }

  // 2. 寄る所を時刻の順にまわして、積む・降ろす・演じる
  const stopEvents = [];
  vs.forEach((x, vi) => x.stops.forEach((s, si) => { if (!s.late) stopEvents.push({ vi, si, t: s.arrive }); }));
  stopEvents.sort((a, b) => a.t - b.t || a.vi - b.vi || a.si - b.si);
  const taken = new Set();
  const spotUsed = new Set();
  const delivered = [];
  let mastery = 0, maxMpGain = 0, base = 0;
  const shows = [];
  const bumpy = (x, fromSi, toSi) => {
    // fromSi の次の足から toSi までに、ループかジャンプがあるか
    for (let si = fromSi + 1; si <= toSi; si++) {
      const s = x.stops[si];
      for (let m = s.legFrom; m < s.legTo; m++) {
        const p = x.moves[m].road.part;
        if (p === 'loop' || p === 'jump') return true;
      }
    }
    return false;
  };
  for (const ev of stopEvents) {
    const x = vs[ev.vi];
    const s = x.stops[ev.si];
    // 降ろす
    const keep = [];
    for (const c of x.cargo) {
      if (c.to === s.node) {
        const q = reqs.get(c.id);
        x.load -= KINDS[q.kind].size;
        x.money += q.reward;
        base += q.reward;
        delivered.push(q.id);
        x.delivered.push(q.id);
        events.push({ t: s.arrive, type: q.kind === 'final' ? 'final' : 'deliver', vid: x.v.id, node: s.node, req: q.id, money: q.reward });
      } else keep.push(c);
    }
    x.cargo = keep;
    // 演じる
    if (s.show) {
      const spot = state.today.spots.find((p) => p.town === s.node);
      if (spot && !spotUsed.has(s.node)) {
        spotUsed.add(s.node);
        const S = SHOWS[s.show];
        const m = S.mastery * spot.crowd;
        const first = !(state.performed[s.node] || []).includes(s.show);
        const mpUp = first ? S.maxMp : 0;
        mastery += m;
        maxMpGain += mpUp;
        x.mastery += m;
        x.maxMp += mpUp;
        const h = S.hype * spot.crowd;
        shows.push({ vid: x.v.id, town: s.node, show: s.show, crowd: spot.crowd, mastery: m, first });
        events.push({ t: s.arrive, type: 'show', vid: x.v.id, node: s.node, show: s.show, mastery: m, maxMp: mpUp, pts: h });
      }
    }
    // 積む：この先の寄る所に行き先がある荷物
    const later = new Map();
    for (let sj = ev.si + 1; sj < x.stops.length; sj++) {
      const sn = x.stops[sj];
      if (sn.late) break;
      if (!later.has(sn.node)) later.set(sn.node, sj);
    }
    const cands = state.today.requests
      .filter((q) => q.from === s.node && !taken.has(q.id) && later.has(q.to))
      .sort((a, b) => b.reward - a.reward || (a.id < b.id ? -1 : 1));
    for (const q of cands) {
      const size = KINDS[q.kind].size;
      if (x.load + size > x.V.cap) continue;
      if (q.kind === 'fragile' && bumpy(x, ev.si, later.get(q.to))) {
        if (!x.skipped.includes(q.id)) x.skipped.push(q.id);
        continue;
      }
      taken.add(q.id);
      x.cargo.push({ id: q.id, to: q.to });
      x.load += size;
      x.picked.push(q.id);
      events.push({ t: s.arrive, type: 'pickup', vid: x.v.id, node: s.node, req: q.id });
    }
  }

  // 3. 見せ場
  const hl = { cross: 0, meet: 0, loop: 0, jump: 0, speed: 0, sky: 0, show: 0 };
  const addHl = (x, type, pts, t, px, py, extra = {}) => {
    if (t > DAY_END) return false; // 日の入りの後は数えない（画面にも出ない）
    hl[type] += pts;
    if (x) x.hype += pts;
    events.push({ t, type: 'hl', hl: type, pts, x: px, y: py, vid: x ? x.v.id : null, ...extra });
    return true;
  };
  const passes = []; // 交差を通る時刻
  for (const x of vs) {
    for (const m of x.moves) {
      if (m.t0 > DAY_END + 1e-9) break;
      const r = m.road;
      const fwd = m.from === r.a;
      const speed = vehicleSpeed(state, x.v.kind) * ROADS[r.type].speed * (r.part === 'ring' ? PARTS.ring.speed : 1);
      const mid = (m.t0 + m.t1) / 2;
      const mx = (r.ax + r.bx) / 2, my = (r.ay + r.by) / 2;
      if (r.part === 'loop') addHl(x, 'loop', PARTS.loop.hype, mid, mx, my);
      if (r.part === 'jump') addHl(x, 'jump', PARTS.jump.hype, mid, mx, my);
      if (r.type === 'sky') addHl(x, 'sky', HYPE.sky, mid, mx, my);
      if (speed >= SPEED_LINE && r.len >= SPEED_LEN) addHl(x, 'speed', HYPE.speed + Math.floor(r.len / 60), mid, mx, my);
      for (const c of r.crossings) {
        const f = fwd ? c.at[r.id] : 1 - c.at[r.id];
        const tc = m.t0 + (m.t1 - m.t0) * f;
        passes.push({ c, t: tc, x });
        addHl(x, 'cross', HYPE.cross, tc, c.x, c.y);
      }
    }
  }
  // すれ違い：同じ道を逆向きに、時間が重なる／同じ交差を近い時刻に
  for (let i = 0; i < vs.length; i++) {
    for (let j = i + 1; j < vs.length; j++) {
      const A = vs[i], B = vs[j];
      for (const ma of A.moves) {
        if (ma.t0 > DAY_END) break;
        for (const mb of B.moves) {
          if (mb.t0 > DAY_END) break;
          if (ma.road.id !== mb.road.id || ma.from === mb.from) continue;
          // 位置 a(t) = (t-ta0)/(ta1-ta0)、b(t) = 1-(t-tb0)/(tb1-tb0)（同じ向きの座標）
          const lo = Math.max(ma.t0, mb.t0), hi = Math.min(ma.t1, mb.t1);
          if (lo >= hi) continue;
          const fa = (t) => (t - ma.t0) / (ma.t1 - ma.t0);
          const fb = (t) => 1 - (t - mb.t0) / (mb.t1 - mb.t0);
          if ((fa(lo) - fb(lo)) * (fa(hi) - fb(hi)) <= 0) {
            // 出会う時刻を二分で
            let l = lo, h = hi;
            for (let k = 0; k < 30; k++) { const md = (l + h) / 2; if ((fa(l) - fb(l)) * (fa(md) - fb(md)) <= 0) h = md; else l = md; }
            const f = fa(l);
            const r = ma.road;
            const sx = ma.from === r.a ? r.ax + (r.bx - r.ax) * f : r.bx + (r.ax - r.bx) * f;
            const sy = ma.from === r.a ? r.ay + (r.by - r.ay) * f : r.by + (r.ay - r.by) * f;
            if (addHl(null, 'meet', HYPE.meet, l, sx, sy, { vids: [A.v.id, B.v.id] })) {
              A.hype += HYPE.meet / 2;
              B.hype += HYPE.meet / 2;
            }
          }
        }
      }
    }
  }
  passes.sort((a, b) => a.t - b.t);
  for (let i = 0; i < passes.length; i++) {
    for (let j = i + 1; j < passes.length && passes[j].t - passes[i].t <= MEET_HOURS; j++) {
      if (passes[j].c !== passes[i].c || passes[j].x === passes[i].x) continue;
      if (addHl(null, 'meet', HYPE.meet, passes[j].t, passes[j].c.x, passes[j].c.y, { vids: [passes[i].x.v.id, passes[j].x.v.id] })) {
        passes[i].x.hype += HYPE.meet / 2;
        passes[j].x.hype += HYPE.meet / 2;
      }
    }
  }
  for (const s of shows) hl.show += SHOWS[s.show].hype * s.crowd;
  for (const x of vs) {
    for (const s of shows) if (s.vid === x.v.id) x.hype += SHOWS[s.show].hype * s.crowd;
  }

  // 4. 手紙（定期便）
  let mail = 0;
  for (const x of vs) {
    if (!x.v.regular) continue;
    const seen = new Set();
    for (const s of x.stops) {
      if (s.late || s.node === HOME || seen.has(s.node) || !TOWN[s.node]) continue;
      seen.add(s.node);
      const m = state.towns[s.node].level * MAIL_PER_LEVEL;
      mail += m;
      x.money += m;
    }
  }

  // 5. 配信とお金
  const hype = Object.values(hl).reduce((a, b) => a + b, 0);
  const shown = broadcast ? Math.round(hype * cam) : 0;
  const viewers = broadcast ? state.fans + shown : 0;
  const mult = broadcast ? 1 + viewers / VIEWER_DIV : 1;
  const money = Math.round((base + mail) * mult);
  // 長引くと、ファンの増え方が日ごとに半分（引き延ばしの得を小さく）
  // 魔王城が開いた次の日から、または 90日目から（鍵や道を買わずに延ばしても同じ）
  const since = state.flags.castleDay ? state.day - state.flags.castleDay : state.day - FAN_LATE_DAY;
  const fanDecay = Math.pow(0.5, Math.max(0, since));
  const fansGain = broadcast ? Math.round(shown * FAN_RATE * fanDecay) : 0;
  events.sort((a, b) => a.t - b.t);
  const finalDone = delivered.some((id) => reqs.get(id).kind === 'final');
  return {
    day: state.day,
    vehicles: vs.map((x) => ({
      id: x.v.id, kind: x.v.kind, regular: x.v.regular,
      stops: x.stops, moves: x.moves.map((m) => ({ road: m.road.id, from: m.from, to: m.to, t0: m.t0, t1: m.t1, part: m.road.part, type: m.road.type })),
      end: x.end, late: x.stops.some((s) => s.late), money: Math.round(x.money * mult), baseMoney: x.money,
      mastery: x.mastery, hype: Math.round(x.hype * (broadcast ? cam : 1)), delivered: x.delivered, picked: x.picked, skipped: x.skipped,
    })),
    events, delivered, shows, base, mail, mult, money, mastery, maxMpGain, hl, hype, shown, viewers, fansGain, fanDecay, broadcast, cam,
    mpUsed: mpUsed(state), mpOk: mpUsed(state) <= state.maxMp, finalDone,
  };
}

// ---------- 夜 ----------
export function applyDay(state, res) {
  state.money += res.money;
  state.mastery += res.mastery;
  state.maxMp += res.maxMpGain;
  state.fans += res.fansGain;
  state.stats.delivered += res.delivered.length;
  state.stats.shows += res.shows.length;
  state.stats.earned += res.money;
  if (res.viewers > state.stats.bestViewers) state.stats.bestViewers = res.viewers;
  for (const [k, n] of Object.entries(res.hl)) state.stats.highlights[k] = (state.stats.highlights[k] || 0) + n;
  for (const s of res.shows) {
    state.stats.showsDone[s.show] = (state.stats.showsDone[s.show] || 0) + 1;
    const p = (state.performed[s.town] ||= []);
    if (!p.includes(s.show)) p.push(s.show);
  }
  for (const v of res.vehicles) state.stats.vehicleDays[v.kind] = (state.stats.vehicleDays[v.kind] || 0) + 1;
  // にぎわい
  const ups = [];
  const buzz = (t, n) => {
    if (!state.towns[t]) return;
    const tw = state.towns[t];
    tw.buzz += n;
    let lv = 1;
    for (let i = 0; i < LEVEL_AT.length; i++) if (tw.buzz >= LEVEL_AT[i]) lv = i + 1;
    lv = Math.min(MAX_LEVEL, lv);
    if (lv > tw.level) { tw.level = lv; ups.push({ town: t, level: lv }); }
  };
  const reqs = new Map(state.today.requests.map((q) => [q.id, q]));
  for (const id of res.delivered) {
    const q = reqs.get(id);
    buzz(q.from, 1);
    buzz(q.to, 1);
  }
  for (const s of res.shows) buzz(s.town, 2 * s.crowd);
  state.history.push({ day: state.day, money: res.money, mastery: res.mastery, viewers: res.viewers, delivered: res.delivered.length, hype: res.hype });
  if (state.history.length > 400) state.history.shift();
  state.phase = 'night';
  if (res.finalDone) {
    state.ended = { day: state.day, viewers: res.viewers, hype: res.hype };
    state.phase = 'end';
  }
  return { ups };
}

export function nextDay(state) {
  state.day += 1;
  morning(state);
}

// ---------- 研究 ----------
export function researchLevel(state, id) {
  return state.research[id] || 0;
}

export function researchCost(state, id) {
  const R = RESEARCH_BY_ID[id];
  if (R.kind === 'buy') return null;
  const lv = researchLevel(state, id);
  return lv < R.costs.length ? R.costs[lv] : null;
}

export function researchState(state, id) {
  const R = RESEARCH_BY_ID[id];
  if (R.kind === 'buy') return { ok: false };
  const cost = researchCost(state, id);
  if (cost == null) return { done: true, ok: false };
  for (const q of R.req || []) if (!researchLevel(state, q)) return { ok: false, locked: true, reason: `先に「${RESEARCH_BY_ID[q].name}」` };
  if (R.reqFlag && !state.flags[R.reqFlag]) return { ok: false, locked: true, reason: '先に「空の目（配信）」' };
  const have = R.tree === 'money' ? state.money : state.mastery;
  return { ok: have >= cost, cost, short: have < cost };
}

export function buyResearch(state, id) {
  const R = RESEARCH_BY_ID[id];
  const st = researchState(state, id);
  if (!st.ok) return st;
  if (R.tree === 'money') state.money -= st.cost;
  else state.mastery -= st.cost;
  state.research[id] = researchLevel(state, id) + 1;
  const e = R.effect || {};
  if (e.maxMp) state.maxMp += e.maxMp;
  if (e.open) for (const t of e.open) state.towns[t].open = true;
  if (e.road) state.flags['road_' + e.road] = true;
  if (e.part) state.flags['part_' + e.part] = true;
  if (e.vehicle) state.flags['vehicle_' + e.vehicle] = true;
  if (e.show) state.flags['show_' + e.show] = true;
  if (e.broadcast) state.flags.broadcast = true;
  if (e.key) state.flags.key = true;
  if (e.castle) state.flags.castleRoad = true;
  if (state.flags.key && state.flags.castleRoad && !state.flags.castleOpen) {
    state.flags.castleOpen = true;
    state.flags.castleDay = state.day + 1;
    state.towns[CASTLE].open = true;
  }
  return { ok: true };
}

export function vehicleRoom(state, kind) {
  const M = VEHICLES[kind].max;
  return !M || state.vehicles.filter((v) => v.kind === kind).length < M;
}

export function vehicleUnlocked(state, kind) {
  return kind === 'broom' || !!state.flags['vehicle_' + kind];
}

export function buyVehicle(state, kind) {
  if (!vehicleUnlocked(state, kind)) return { ok: false, reason: 'まだ研究していない' };
  if (state.vehicles.length >= MAX_VEHICLES) return { ok: false, reason: `乗り物は${MAX_VEHICLES}台まで` };
  const owned = state.vehicles.filter((v) => v.kind === kind).length;
  if (VEHICLES[kind].max && owned >= VEHICLES[kind].max) return { ok: false, reason: `${VEHICLES[kind].name}は${VEHICLES[kind].max}台まで` };
  const price = vehiclePrice(kind, owned);
  if (state.money < price) return { ok: false, reason: 'お金が足りない', price };
  state.money -= price;
  let n = 1;
  while (state.vehicles.some((v) => v.id === 'v' + n)) n++;
  state.vehicles.push(newVehicle(kind, n));
  return { ok: true, price };
}

// 乗り換え：古い乗り物を新しい種類に（順路は空になる）
export function swapVehicle(state, vid, kind) {
  const v = state.vehicles.find((x) => x.id === vid);
  if (!v) return { ok: false, reason: '乗り物がない' };
  if (!vehicleUnlocked(state, kind)) return { ok: false, reason: 'まだ研究していない' };
  if (v.kind === kind) return { ok: false, reason: '同じ種類' };
  const owned = state.vehicles.filter((x) => x.kind === kind).length;
  if (VEHICLES[kind].max && owned >= VEHICLES[kind].max) return { ok: false, reason: `${VEHICLES[kind].name}は${VEHICLES[kind].max}台まで` };
  const price = vehiclePrice(kind, owned);
  if (state.money < price) return { ok: false, reason: 'お金が足りない', price };
  state.money -= price;
  v.kind = kind;
  v.route = [];
  v.shows = {};
  v.regular = false;
  return { ok: true, price };
}

// ---------- 保存 ----------
export function serialize(state) {
  return JSON.stringify(state);
}
export function deserialize(text) {
  const s = JSON.parse(text);
  if (!s || s.v !== SAVE_VERSION || !Array.isArray(s.roads)) throw new Error('bad save');
  return s;
}

export { RESEARCH, SHOW_ORDER, nodeById };
