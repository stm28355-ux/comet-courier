// ボット：人の代わりに1日を計画する（釣り合いを測るため）。
// near＝近い順路だけ・見せ場の部品を作らない／flashy＝見せ場の部品と回り道を狙う
import { TOWN, TOWNS, HOME, CASTLE } from '../data/map.js';
import { VEHICLES, VEHICLE_ORDER, SHOWS, SHOW_ORDER, KINDS, DAY_START, DAY_END, STOP_HOURS, SHOW_HOURS, MAX_VEHICLES, RESEARCH_BY_ID, vehiclePrice, vehicleSpeed } from '../data/content.js';
import { getNet, shortest, roadCheck, reachable, upgradeCheck, partCheck, nodeById, edgeHours } from '../core/network.js';
import {
  simulateDay, applyDay, nextDay, mpLeft, vehicleRunMp, addStop, setShow, setRegular, regularSlots, buildRoad, buildPart, upgradeRoad,
  researchState, buyResearch, buyVehicle, swapVehicle, vehicleUnlocked, vehicleRoom, openTowns,
} from '../core/game.js';
import { dist } from '../core/geom.js';

// 道のりの表（乗り物の種類ごと）
function timeTable(state, speed) {
  const net = getNet(state);
  const cache = new Map();
  return (a, b) => {
    if (a === b) return 0;
    const k = a + '>' + b;
    if (!cache.has(k)) {
      const p = shortest(net, speed, a, b);
      cache.set(k, p ? p.hours : Infinity);
    }
    return cache.get(k);
  };
}

// 順路の時刻と積み荷が成り立つか。stops: [{node, show, picks:[q], drops:[q]}]
function routeFeasible(stops, T, cap) {
  let t = DAY_START, cur = HOME, load = 0;
  // 本店で積む物
  for (const s of stops) {
    const h = T(cur, s.node);
    if (!isFinite(h)) return null;
    t += h;
    if (t > DAY_END + 1e-9) return null;
    t += STOP_HOURS + (s.show ? SHOW_HOURS : 0);
    cur = s.node;
  }
  // 積み荷：picks の順で
  const startPick = stops.startPick || [];
  load = startPick.reduce((a, q) => a + KINDS[q.kind].size, 0);
  if (load > cap) return null;
  for (const s of stops) {
    for (const q of s.drops) load -= KINDS[q.kind].size;
    for (const q of s.picks) load += KINDS[q.kind].size;
    if (load > cap) return null;
  }
  return t;
}

function cloneStops(stops) {
  const c = stops.map((s) => ({ node: s.node, show: s.show, picks: [...s.picks], drops: [...s.drops] }));
  c.startPick = [...(stops.startPick || [])];
  return c;
}

// q を v の順路に入れる一番よい所（時間の増えが少ない所）
function bestInsert(stops, q, T, cap) {
  const base = routeFeasible(stops, T, cap);
  if (base == null) return null;
  let best = null;
  const n = stops.length;
  // 積む所：本店（始め）か i 番目の前に新しく
  const pickOpts = [];
  if (q.from === HOME) pickOpts.push({ at: -1, insert: false });
  for (let i = 0; i <= n; i++) pickOpts.push({ at: i, insert: true });
  for (let i = 0; i < n; i++) if (stops[i].node === q.from) pickOpts.push({ at: i, insert: false });
  for (const p of pickOpts) {
    const s1 = cloneStops(stops);
    let pi;
    if (p.at === -1) { s1.startPick.push(q); pi = -1; }
    else if (p.insert) { s1.splice(p.at, 0, { node: q.from, show: null, picks: [q], drops: [] }); pi = p.at; }
    else { s1[p.at].picks.push(q); pi = p.at; }
    for (let j = pi + 1; j <= s1.length; j++) {
      for (const ins of [true, false]) {
        if (!ins && (j >= s1.length || s1[j].node !== q.to)) continue;
        const s2 = cloneStops(s1);
        if (ins) s2.splice(j, 0, { node: q.to, show: null, picks: [], drops: [q] });
        else s2[j].drops.push(q);
        // となりが同じ町なら1つに
        const t = routeFeasible(s2, T, cap);
        if (t == null) continue;
        const dt = t - base;
        if (!best || dt < best.dt) best = { dt, stops: s2 };
      }
    }
  }
  return best;
}

function mergeSame(stops) {
  const out = [];
  for (const s of stops) {
    const last = out[out.length - 1];
    if (last && last.node === s.node && !(last.show && s.show)) {
      last.picks.push(...s.picks);
      last.drops.push(...s.drops);
      last.show = last.show || s.show;
    } else out.push(s);
  }
  out.startPick = stops.startPick;
  return out.filter((s, i) => !(i === 0 && s.node === HOME && !s.picks.length && !s.drops.length && !s.show));
}

// ---------- 道を作る ----------
function reserveMp(state) {
  let r = 0;
  for (const v of state.vehicles) r += VEHICLES[v.kind].mp;
  return r + 2;
}

function tryConnect(state, town, types) {
  const net = getNet(state);
  const reach = reachable(net, HOME);
  const node = nodeById(state, town);
  let best = null;
  for (const type of types) {
    for (const n of state.nodes) {
      if (!reach.has(n.id)) continue;
      if (n.town && !state.towns[n.town].open) continue;
      const chk = roadCheck(state, n, node, type, n.id, town);
      if (!chk.ok) continue;
      if (!best || chk.cost < best.cost) best = { from: n, cost: chk.cost, type };
    }
    if (best) break;
  }
  return best;
}

// 地形をよけて、道しるべを1つはさむ
function tryDetour(state, town, type) {
  const net = getNet(state);
  const reach = reachable(net, HOME);
  const node = nodeById(state, town);
  let best = null;
  for (const n of state.nodes) {
    if (!reach.has(n.id) || (n.town && !state.towns[n.town].open)) continue;
    if (dist(n, node) > 520) continue;
    for (let gx = 20; gx < 1000; gx += 40) {
      for (let gy = 20; gy < 640; gy += 40) {
        const p = { x: gx, y: gy };
        const c1 = roadCheck(state, n, p, type, n.id, null);
        if (!c1.ok) continue;
        const c2 = roadCheck(state, p, node, type, null, town);
        if (!c2.ok) continue;
        const cost = c1.cost + c2.cost;
        if (!best || cost < best.cost) best = { from: n, p, cost, type };
      }
    }
  }
  return best;
}

function buildRoads(state, mem, opts) {
  let clicks = 0;
  const spare = () => mpLeft(state) - reserveMp(state);
  const net0 = getNet(state);
  const reach = reachable(net0, HOME);
  // 1. つながっていない町を、近い順に
  const want = openTowns(state).filter((t) => !reach.has(t)).sort((a, b) => dist(TOWN[a], TOWN[HOME]) - dist(TOWN[b], TOWN[HOME]));
  if (state.flags.castleOpen && !reach.has(CASTLE)) want.push(CASTLE);
  for (const t of want) {
    const types = t === CASTLE ? ['sky'] : ['dirt', state.flags.road_sky ? 'sky' : null].filter(Boolean);
    let c = tryConnect(state, t, types);
    if (c && c.cost <= spare() + (state.day === 1 ? 2 : 0)) {
      const r = buildRoad(state, { node: c.from }, { node: nodeById(state, t) }, c.type);
      if (r.ok) clicks += 2;
      continue;
    }
    if (!c && t !== CASTLE) {
      const d = tryDetour(state, t, 'dirt');
      if (d && d.cost <= spare()) {
        const r1 = buildRoad(state, { node: d.from }, { point: d.p }, 'dirt');
        if (r1.ok) {
          const r2 = buildRoad(state, { node: nodeById(state, r1.end) }, { node: nodeById(state, t) }, 'dirt');
          clicks += 3;
          if (!r2.ok) clicks += 0;
        }
      }
    }
  }
  // 2. 近道：つながっているが遠回りの町どうし
  if (spare() > 6) {
    const net = getNet(state);
    const T = timeTable(state, 62);
    const towns = openTowns(state).filter((t) => reachable(net, HOME).has(t));
    let bestS = null;
    for (let i = 0; i < towns.length; i++) for (let j = i + 1; j < towns.length; j++) {
      const a = towns[i], b = towns[j];
      const d = dist(TOWN[a], TOWN[b]);
      if (d > 330) continue;
      const ratio = (T(a, b) * 62) / d;
      if (ratio < 1.7) continue;
      let chk = roadCheck(state, TOWN[a], TOWN[b], 'dirt', a, b);
      let type = 'dirt';
      if (!chk.ok && state.flags.road_sky) { chk = roadCheck(state, TOWN[a], TOWN[b], 'sky', a, b); type = 'sky'; }
      if (!chk.ok) continue;
      const score = (ratio - 1) * d / chk.cost * ((mem.townUse[a] || 0) + (mem.townUse[b] || 0) + 1);
      if (!bestS || score > bestS.score) bestS = { a, b, score, cost: chk.cost, type };
    }
    if (bestS && bestS.cost <= spare() - 2) {
      buildRoad(state, { node: nodeById(state, bestS.a) }, { node: nodeById(state, bestS.b) }, bestS.type);
      clicks += 2;
    }
  }
  // 3. よく使う道を石畳に・加速の輪
  const used = Object.entries(mem.roadUse).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  if (state.flags.road_stone) {
    for (const id of used.slice(0, 6)) {
      const road = state.roads.find((r) => r.id === id);
      if (!road || road.type !== 'dirt') continue;
      const chk = upgradeCheck(state, road);
      if (chk.ok && chk.cost <= spare() - 1) { upgradeRoad(state, id); clicks += 1; }
    }
  }
  if (state.flags.part_ring) {
    for (const id of used.slice(0, 5)) {
      const road = state.roads.find((r) => r.id === id);
      if (!road || road.part || road.len < 0) continue;
      const len = dist(nodeById(state, road.a), nodeById(state, road.b));
      if (len < 150) continue;
      const chk = partCheck(state, road, 'ring');
      if (chk.ok && chk.cost <= spare() - 2) { buildPart(state, id, 'ring'); clicks += 2; break; }
    }
  }
  // 4. 見せ場（flashy だけ）
  if (opts.flashy && state.flags.broadcast) {
    for (const part of ['loop', 'jump']) {
      if (!state.flags['part_' + part]) continue;
      for (const id of used.slice(0, 8)) {
        const road = state.roads.find((r) => r.id === id);
        if (!road || (road.part && !(part === 'loop' && road.part === 'jump'))) continue;
        const chk = partCheck(state, road, part);
        if (chk.ok && chk.cost <= spare() - 1) { buildPart(state, id, part); clicks += 2; break; }
      }
    }
    // 交差を作る道：よく使う道と交わる、近い町どうし
    if (spare() > 8 && state.day % 3 === 0) {
      const net = getNet(state);
      const towns = openTowns(state).filter((t) => reachable(net, HOME).has(t));
      let bestX = null;
      for (let i = 0; i < towns.length; i++) for (let j = i + 1; j < towns.length; j++) {
        const a = towns[i], b = towns[j];
        if (state.roads.some((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a))) continue;
        const chk = roadCheck(state, TOWN[a], TOWN[b], 'dirt', a, b);
        if (!chk.ok || chk.cost > spare() - 3) continue;
        // 交わる数
        let xs = 0;
        for (const r of net.roads.values()) {
          if ([r.a, r.b].includes(a) || [r.a, r.b].includes(b)) continue;
          const A = TOWN[a], B = TOWN[b];
          const den = (B.x - A.x) * (r.by - r.ay) - (B.y - A.y) * (r.bx - r.ax);
          if (Math.abs(den) < 1e-9) continue;
          const s = ((r.ax - A.x) * (r.by - r.ay) - (r.ay - A.y) * (r.bx - r.ax)) / den;
          const u = ((r.ax - A.x) * (B.y - A.y) - (r.ay - A.y) * (B.x - A.x)) / den;
          if (s > 0 && s < 1 && u > 0 && u < 1) xs += 1 + (mem.roadUse[r.id] || 0) / 10;
        }
        const score = xs / chk.cost;
        if (xs >= 1 && (!bestX || score > bestX.score)) bestX = { a, b, score };
      }
      if (bestX) { buildRoad(state, { node: nodeById(state, bestX.a) }, { node: nodeById(state, bestX.b) }, 'dirt'); clicks += 2; }
    }
  }
  return clicks;
}

// ---------- 順路 ----------
function planRoutes(state, opts) {
  let clicks = 0;
  const manual = state.vehicles.filter((v) => !v.regular);
  // 定期便だけで運べる物を先に除く
  const pre = simulateDay(state);
  const done = new Set(pre.delivered);
  const reqs = state.today.requests.filter((q) => !done.has(q.id));
  const plans = new Map();
  const tables = new Map();
  for (const v of manual) {
    const sp = vehicleSpeed(state, v.kind);
    if (!tables.has(sp)) tables.set(sp, timeTable(state, sp));
    const st = [];
    st.startPick = [];
    plans.set(v.id, st);
  }
  const net = getNet(state);
  const reach = reachable(net, HOME);
  // MP：走らせる台数
  let mpBudget = mpLeft(state);
  const usable = [];
  // 速い乗り物から
  const order = [...manual].sort((a, b) => VEHICLES[b.kind].speed * VEHICLES[b.kind].cap - VEHICLES[a.kind].speed * VEHICLES[a.kind].cap);
  for (const v of order) {
    if (VEHICLES[v.kind].mp <= mpBudget) { usable.push(v); mpBudget -= VEHICLES[v.kind].mp; }
  }
  // 演目：舞台を★の多い順に。最大の演目で
  const shows = SHOW_ORDER.filter((s) => state.flags['show_' + s]);
  const spots = [...state.today.spots].filter((s) => reach.has(s.town)).sort((a, b) => b.crowd - a.crowd);
  const showPlan = [];
  for (const sp of spots) {
    if (opts.noShows) break;
    let pick = null;
    for (const s of [...shows].reverse()) if (SHOWS[s].mp <= mpBudget - (opts.showReserve || 0)) { pick = s; break; }
    if (!pick) continue;
    // いちばん時間の増えが少ない乗り物に
    let best = null;
    for (const v of usable) {
      const T = tables.get(vehicleSpeed(state, v.kind));
      const st = plans.get(v.id);
      const base = routeFeasible(st, T, VEHICLES[v.kind].cap);
      for (let i = 0; i <= st.length; i++) {
        const s2 = cloneStops(st);
        s2.splice(i, 0, { node: sp.town, show: pick, picks: [], drops: [] });
        const t = routeFeasible(s2, T, VEHICLES[v.kind].cap);
        if (t == null) continue;
        if (!best || t - base < best.dt) best = { v, stops: s2, dt: t - base };
      }
    }
    if (best) { plans.set(best.v.id, best.stops); mpBudget -= SHOWS[pick].mp; showPlan.push(sp.town); }
  }
  // 荷物：ねだん/時間 のよい順に入れる
  const left = [...reqs].filter((q) => reach.has(q.from) && reach.has(q.to));
  const lambda = opts.lambda ?? 6;
  for (;;) {
    let best = null;
    for (const q of left) {
      for (const v of usable) {
        const T = tables.get(vehicleSpeed(state, v.kind));
        const st = plans.get(v.id);
        if (q.kind === 'big' && VEHICLES[v.kind].cap < 2) continue;
        const ins = bestInsert(st, q, T, VEHICLES[v.kind].cap);
        if (!ins) continue;
        const val = (q.kind === 'final' ? 1e6 : q.reward) - lambda * ins.dt;
        if (val > 0 && (!best || val > best.val)) best = { val, v, q, stops: ins.stops };
      }
    }
    if (!best) break;
    plans.set(best.v.id, mergeSame(best.stops));
    left.splice(left.indexOf(best.q), 1);
  }
  // 順路を入れる
  for (const v of usable) {
    const st = plans.get(v.id);
    if (!st.length) continue;
    for (const s of st) {
      const r = addStop(state, v.id, s.node);
      if (r.ok) clicks++;
      if (s.show) { const r2 = setShow(state, v.id, v.route.length - 1, s.show); if (r2.ok) clicks++; }
    }
  }
  return clicks;
}

// 定期便：よく使う町を回る順路を、いちばん使われていない乗り物に
function setupRegular(state, mem) {
  let clicks = 0;
  const slots = regularSlots(state);
  const used = state.vehicles.filter((v) => v.regular).length;
  if (used >= slots) return 0;
  // その日の順路のうち、届けた数が多い乗り物を定期便にする（翌朝からそのまま）
  const cand = state.vehicles.filter((v) => !v.regular && v.route.length >= 2);
  if (!cand.length) return 0;
  const res = simulateDay(state);
  cand.sort((a, b) => {
    const da = res.vehicles.find((x) => x.id === a.id)?.money || 0;
    const db = res.vehicles.find((x) => x.id === b.id)?.money || 0;
    return db - da;
  });
  // 遅い・小さい乗り物を定期便にする（速い物は手で）
  cand.sort((a, b) => b.route.length - a.route.length || VEHICLES[a.kind].speed - VEHICLES[b.kind].speed);
  const r = setRegular(state, cand[0].id, true);
  if (r.ok) clicks++;
  return clicks;
}

// ---------- 夜の研究 ----------
const MONEY_ORDER = ['meal', 'town1', 'sign', 'eye', 'meal', 'town2', 'mic', 'sign', 'meal', 'town3', 'meal', 'mic', 'town4', 'meal', 'key', 'meal', 'mic', 'sign', 'meal', 'meal', 'meal', 'meal', 'meal'];
const MASTERY_ORDER = ['cart', 'butterfly', 'stone', 'jump', 'reg', 'starfall', 'carpet', 'sky', 'loop', 'ring', 'reg', 'aurora', 'wyvern', 'tune', 'reg', 'castleroad', 'tune', 'tune', 'tune', 'tune', 'tune', 'tune', 'tune'];

function bestVehicleKind(state) {
  const kinds = VEHICLE_ORDER.filter((k) => vehicleUnlocked(state, k) && vehicleRoom(state, k));
  return kinds[kinds.length - 1];
}

const power = (k) => VEHICLES[k].speed * VEHICLES[k].cap;
function nightVehicles(state) {
  let clicks = 0;
  for (let g = 0; g < 6; g++) {
    const kind = bestVehicleKind(state);
    const owned = state.vehicles.filter((v) => v.kind === kind).length;
    const price = vehiclePrice(kind, owned);
    if (state.money < price * 1.5 && !(state.vehicles.length < 3 && state.money >= price)) break;
    if (state.vehicles.length < MAX_VEHICLES) { buyVehicle(state, kind); clicks += 2; continue; }
    const slow = [...state.vehicles].sort((a, c) => power(a.kind) - power(c.kind))[0];
    if (power(slow.kind) >= power(kind)) break;
    swapVehicle(state, slow.id, kind); clicks += 2;
  }
  return clicks;
}

function nightResearch(state, mem, opts) {
  let clicks = 0;
  if (!mem.queues) mem.queues = { money: [...(opts.moneyOrder || MONEY_ORDER)], mastery: [...(opts.masteryOrder || MASTERY_ORDER)] };
  for (const tree of ['money', 'mastery']) {
    const q = mem.queues[tree];
    for (let guard = 0; guard < 40; guard++) {
      let bought = false;
      for (let i = 0; i < q.length; i++) {
        const id = q[i];
        if (id === 'vehicle') {
          if (state.vehicles.length >= MAX_VEHICLES) {
            // いちばん遅い乗り物を、いちばんよい種類に乗り換える
            const kind = bestVehicleKind(state);
            const slow = [...state.vehicles].sort((a, c) => VEHICLES[a.kind].speed * VEHICLES[a.kind].cap - VEHICLES[c.kind].speed * VEHICLES[c.kind].cap)[0];
            if (VEHICLES[slow.kind].speed * VEHICLES[slow.kind].cap >= VEHICLES[kind].speed * VEHICLES[kind].cap) { q.splice(i, 1); i--; continue; }
            const owned = state.vehicles.filter((v) => v.kind === kind).length;
            if (state.money >= vehiclePrice(kind, owned)) { swapVehicle(state, slow.id, kind); clicks += 2; q.splice(i, 1); bought = true; }
            break;
          }
          const kind = bestVehicleKind(state);
          const owned = state.vehicles.filter((v) => v.kind === kind).length;
          const price = vehiclePrice(kind, owned);
          if (state.money >= price) { buyVehicle(state, kind); clicks += 2; q.splice(i, 1); bought = true; }
          break;
        }
        const st = researchState(state, id);
        if (st.done) { q.splice(i, 1); i--; continue; }
        if (st.locked) continue;
        if (st.ok) { buyResearch(state, id); clicks += 1; q.splice(i, 1); bought = true; }
        break;
      }
      if (!bought) break;
    }
  }
  return clicks;
}

// ---------- 1日 ----------
export function botDay(state, mem, opts = {}) {
  let clicks = 0;
  if (!mem.roadUse) { mem.roadUse = {}; mem.townUse = {}; }
  clicks += buildRoads(state, mem, opts);
  clicks += planRoutes(state, opts);
  const res = simulateDay(state);
  for (const v of res.vehicles) for (const m of v.moves) mem.roadUse[m.road] = (mem.roadUse[m.road] || 0) + 1;
  for (const id of res.delivered) {
    const q = state.today.requests.find((x) => x.id === id);
    mem.townUse[q.from] = (mem.townUse[q.from] || 0) + 1;
    mem.townUse[q.to] = (mem.townUse[q.to] || 0) + 1;
  }
  if (!opts.noRegular) clicks += setupRegular(state, mem);
  const res2 = simulateDay(state);
  applyDay(state, res2);
  if (state.phase === 'end') return { clicks, res: res2 };
  clicks += nightVehicles(state);
  clicks += nightResearch(state, mem, opts);
  clicks += nightVehicles(state);
  nextDay(state);
  return { clicks, res: res2 };
}

// 画面の確かめ用：その日の道と順路だけ決める（走らせない）
export function botPlan(state, mem, opts = {}) {
  if (!mem.roadUse) { mem.roadUse = {}; mem.townUse = {}; }
  buildRoads(state, mem, opts);
  planRoutes(state, opts);
}
