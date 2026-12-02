// 道の網：作れるか・値段・交差・道のり（純粋な計算＋状態を変える小さな関数）
import { TOWN, TOWNS, RIVER, BLOCKERS, CASTLE } from '../data/map.js';
import { ROADS, ROAD_UNIT, BRIDGE_MP, PARTS } from '../data/content.js';
import { dist, segX, segHitsPoly, segCrossLine, pointSegDist, inPoly } from './geom.js';

export const SNAP = 18; // この近さを押すと、その点を選んだことにする
export const TOWN_CLEAR = 16; // 道が町のこの近さを通るのはだめ
export const MIN_LEN = 30;

export function nodeById(state, id) {
  return state.nodes.find((n) => n.id === id);
}

export function hasFlag(state, flag) {
  return !!state.flags[flag];
}

// その道の種類を今作れるか
export function roadUnlocked(state, type) {
  if (type === 'dirt') return true;
  return !!state.flags['road_' + type];
}
export function partUnlocked(state, part) {
  return !!state.flags['part_' + part];
}

// 点 p を、道の端にできる点に直す（近くの点に寄せる）。{node} か {point}
export function snapPoint(state, p) {
  let best = null, bd = SNAP;
  for (const n of state.nodes) {
    if (n.town && !state.towns[n.town]?.open) continue;
    const d = Math.hypot(n.x - p.x, n.y - p.y);
    const r = n.town ? SNAP + 6 : SNAP;
    if (d < r && d < bd + (n.town ? 6 : 0)) { best = n; bd = d; }
  }
  return best ? { node: best } : { point: { x: Math.round(p.x), y: Math.round(p.y) } };
}

// a・b は点（{x,y}）。aId・bId はあればその点の id
export function roadCheck(state, a, b, type, aId = null, bId = null) {
  const R = ROADS[type];
  if (!R) return { ok: false, reason: '道の種類がない' };
  if (!roadUnlocked(state, type)) return { ok: false, reason: `${R.name}はまだ研究していない` };
  const len = dist(a, b);
  if (len < MIN_LEN) return { ok: false, reason: '短すぎる' };
  if (aId && bId && aId === bId) return { ok: false, reason: '同じ点' };
  if (aId && bId && state.roads.some((r) => (r.a === aId && r.b === bId) || (r.a === bId && r.b === aId)))
    return { ok: false, reason: 'もう道がある' };
  // 町の上を素通りしない
  for (const t of TOWNS) {
    if (t.id === aId || t.id === bId) continue;
    if (pointSegDist(t, a, b) < TOWN_CLEAR) return { ok: false, reason: `${t.name}の上を通ってしまう` };
  }
  // 道しるべの上も素通りしない
  for (const n of state.nodes) {
    if (n.town || n.id === aId || n.id === bId) continue;
    if (pointSegDist(n, a, b) < 8) return { ok: false, reason: '道しるべの上を通ってしまう' };
  }
  const castleEnd = aId === CASTLE || bId === CASTLE;
  for (const bl of BLOCKERS) {
    if (!segHitsPoly(a, b, bl.poly)) continue;
    if (bl.id === 'chasm') {
      if (type === 'sky' && state.flags.castleOpen && castleEnd) continue;
      return { ok: false, reason: state.flags.castleOpen ? '闇の谷は魔王城への空の道だけ' : '闇の谷は越えられない（研究が要る）' };
    }
    if (R.ground) return { ok: false, reason: `${bl.name}は${R.name}では越えられない（空の道なら通れる）` };
  }
  if (castleEnd && !state.flags.castleOpen) return { ok: false, reason: '魔王城はまだ閉じている' };
  const bridges = R.ground ? segCrossLine(a, b, RIVER) : 0;
  const cost = Math.ceil(len / ROAD_UNIT) * R.rate + bridges * BRIDGE_MP;
  return { ok: true, len, cost, bridges };
}

// 道しるべを置けるか
export function waypointCheck(state, p) {
  if (p.x < 8 || p.y < 8 || p.x > 992 || p.y > 632) return { ok: false, reason: '地図の外' };
  for (const bl of BLOCKERS) if (bl.id === 'chasm' && inPoly(p, bl.poly)) return { ok: false, reason: '闇の谷には置けない' };
  for (const t of TOWNS) if (dist(t, p) < 28) return { ok: false, reason: '町に近すぎる' };
  return { ok: true };
}

// ある道の部品の値段（橋が要らなくなる分は戻さない）
export function partCheck(state, road, part) {
  const P = PARTS[part];
  if (!P) return { ok: false, reason: '部品がない' };
  if (!partUnlocked(state, part)) return { ok: false, reason: `${P.name}はまだ研究していない` };
  if (road.part === part) return { ok: false, reason: `もう${P.name}が付いている` };
  // 別の部品が付いていれば付け替える（1つの道に1つ）
  return { ok: true, cost: P.mp };
}

export function upgradeCheck(state, road) {
  if (road.type !== 'dirt') return { ok: false, reason: '土の道だけ石畳にできる' };
  if (!roadUnlocked(state, 'stone')) return { ok: false, reason: '石畳はまだ研究していない' };
  const a = nodeById(state, road.a), b = nodeById(state, road.b);
  const units = Math.ceil(dist(a, b) / ROAD_UNIT);
  return { ok: true, cost: units * (ROADS.stone.rate - ROADS.dirt.rate) };
}

// 網（交差と隣の一覧）。roads の配列ごとに覚えておく
const netCache = new WeakMap();
export function getNet(state) {
  const key = state.roads;
  const hit = netCache.get(key);
  if (hit && hit.nodes === state.nodes) return hit;
  const pos = new Map(state.nodes.map((n) => [n.id, n]));
  const adj = new Map();
  const roadsById = new Map();
  for (const r of state.roads) {
    const a = pos.get(r.a), b = pos.get(r.b);
    const len = dist(a, b);
    const rr = { ...r, len, ax: a.x, ay: a.y, bx: b.x, by: b.y, crossings: [] };
    roadsById.set(r.id, rr);
    if (!adj.has(r.a)) adj.set(r.a, []);
    if (!adj.has(r.b)) adj.set(r.b, []);
    adj.get(r.a).push({ to: r.b, road: rr });
    adj.get(r.b).push({ to: r.a, road: rr });
  }
  const crossings = [];
  const list = [...roadsById.values()];
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const p = list[i], q = list[j];
      if (p.a === q.a || p.a === q.b || p.b === q.a || p.b === q.b) continue;
      const hit2 = segX({ x: p.ax, y: p.ay }, { x: p.bx, y: p.by }, { x: q.ax, y: q.ay }, { x: q.bx, y: q.by });
      if (!hit2) continue;
      const c = { id: `${p.id}x${q.id}`, x: hit2.x, y: hit2.y, roads: [p.id, q.id], at: { [p.id]: hit2.s, [q.id]: hit2.t } };
      crossings.push(c);
      p.crossings.push(c);
      q.crossings.push(c);
    }
  }
  const net = { nodes: state.nodes, pos, adj, roads: roadsById, crossings };
  netCache.set(key, net);
  return net;
}

// その道を乗り物が走る時間
export function edgeHours(road, speed) {
  const R = ROADS[road.type];
  const ring = road.part === 'ring' ? PARTS.ring.speed : 1;
  const loop = road.part === 'loop' ? PARTS.loop.hours : 0;
  return road.len / (speed * R.speed * ring) + loop;
}

// いちばん早い道のり。{hours, steps:[{road, from, to}]} か null
export function shortest(net, speed, from, to) {
  if (from === to) return { hours: 0, steps: [] };
  const best = new Map([[from, 0]]);
  const prev = new Map();
  const done = new Set();
  const queue = [[0, from]];
  while (queue.length) {
    let bi = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i][0] < queue[bi][0]) bi = i;
    const [d, u] = queue.splice(bi, 1)[0];
    if (done.has(u)) continue;
    done.add(u);
    if (u === to) break;
    for (const e of net.adj.get(u) || []) {
      const nd = d + edgeHours(e.road, speed);
      if (nd < (best.get(e.to) ?? Infinity) - 1e-9) {
        best.set(e.to, nd);
        prev.set(e.to, { from: u, road: e.road });
        queue.push([nd, e.to]);
      }
    }
  }
  if (!best.has(to) || !done.has(to)) return null;
  const steps = [];
  let cur = to;
  while (cur !== from) {
    const p = prev.get(cur);
    steps.unshift({ road: p.road, from: p.from, to: cur });
    cur = p.from;
  }
  return { hours: best.get(to), steps };
}

// 町が網につながっているか（本店から）
export function reachable(net, from) {
  const seen = new Set([from]);
  const stack = [from];
  while (stack.length) {
    const u = stack.pop();
    for (const e of net.adj.get(u) || []) if (!seen.has(e.to)) { seen.add(e.to); stack.push(e.to); }
  }
  return seen;
}

export const townName = (id) => TOWN[id]?.name || '道しるべ';
