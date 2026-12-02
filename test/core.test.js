import { test } from 'node:test';
import assert from 'node:assert/strict';
import { segX } from '../src/core/geom.js';
import { roadCheck, getNet, shortest } from '../src/core/network.js';
import {
  newGame, buildRoad, addStop, setShow, simulateDay, applyDay, nextDay, mpLeft, mpUsed, undoBuild, buildPart,
  serialize, deserialize, buyResearch, setRegular,
} from '../src/core/game.js';
import { TOWN } from '../src/data/map.js';
import { botDay } from '../src/bots/bot.js';

const node = (s, id) => ({ node: s.nodes.find((n) => n.id === id) });

test('線分の交差', () => {
  assert.ok(segX({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 }));
  assert.equal(segX({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 5 }, { x: 10, y: 5 }), null);
  // 端どうしは交差にしない
  assert.equal(segX({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }), null);
});

test('地形：湖は土の道で越えられず、川は橋の MP が要る', () => {
  const s = newGame(1);
  s.towns.lake.open = true;
  s.towns.star.open = true;
  const lake = roadCheck(s, TOWN.lake, TOWN.star, 'dirt', 'lake', 'star');
  assert.equal(lake.ok, false);
  s.flags.road_sky = true;
  assert.equal(roadCheck(s, TOWN.lake, TOWN.star, 'sky', 'lake', 'star').ok, true);
  const river = roadCheck(s, TOWN.wheat, TOWN.bell, 'dirt', 'wheat', 'bell');
  assert.equal(river.ok, true);
  assert.equal(river.bridges, 1);
  const sky = roadCheck(s, TOWN.wheat, TOWN.bell, 'sky', 'wheat', 'bell');
  assert.equal(sky.bridges, 0);
});

test('闇の谷は研究のあとだけ', () => {
  const s = newGame(1);
  s.flags.road_sky = true;
  s.towns.dragon.open = true;
  assert.equal(roadCheck(s, TOWN.dragon, TOWN.castle, 'sky', 'dragon', 'castle').ok, false);
  s.flags.castleOpen = true;
  assert.equal(roadCheck(s, TOWN.dragon, TOWN.castle, 'sky', 'dragon', 'castle').ok, true);
  assert.equal(roadCheck(s, TOWN.dragon, TOWN.castle, 'dirt', 'dragon', 'castle').ok, false);
});

test('1日目：道を作って順路を決めると届く。同じ状態なら同じ結果', () => {
  const s = newGame(7);
  assert.ok(buildRoad(s, node(s, 'home'), node(s, 'wheat'), 'dirt').ok);
  assert.ok(buildRoad(s, node(s, 'home'), node(s, 'mill'), 'dirt').ok);
  assert.ok(addStop(s, 'v1', 'wheat').ok);
  assert.ok(addStop(s, 'v1', 'mill').ok);
  assert.ok(setShow(s, 'v1', 0, 'fireworks').ok);
  const a = simulateDay(s), b = simulateDay(s);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
  assert.deepEqual(a.delivered.sort(), ['1-0', '1-2']);
  assert.equal(a.mastery, 1);
  assert.equal(a.maxMpGain, 1); // 初めての演目
  assert.equal(mpUsed(s), 4 + 4 + 1 + 2);
});

test('つながっていない町には寄れない／MP が足りないと作れない', () => {
  const s = newGame(7);
  assert.equal(addStop(s, 'v1', 'wheat').ok, false);
  s.maxMp = 3;
  assert.equal(buildRoad(s, node(s, 'home'), node(s, 'wheat'), 'dirt').ok, false);
});

test('取り消すと MP が戻り、その道を通る順路も消える', () => {
  const s = newGame(7);
  buildRoad(s, node(s, 'home'), node(s, 'wheat'), 'dirt');
  addStop(s, 'v1', 'wheat');
  const before = mpLeft(s);
  assert.ok(undoBuild(s));
  assert.equal(s.roads.length, 0);
  assert.equal(s.vehicles[0].route.length, 0);
  assert.ok(mpLeft(s) > before);
});

test('壊れ物はジャンプ台を通る順路では積まない', () => {
  const s = newGame(7);
  s.maxMp = 40;
  s.flags.part_jump = true;
  buildRoad(s, node(s, 'home'), node(s, 'wheat'), 'dirt');
  s.today.requests = [{ id: 'f', from: 'home', to: 'wheat', kind: 'fragile', reward: 50 }];
  addStop(s, 'v1', 'wheat');
  assert.deepEqual(simulateDay(s).delivered, ['f']);
  buildPart(s, s.roads[0].id, 'jump');
  const r = simulateDay(s);
  assert.deepEqual(r.delivered, []);
  assert.deepEqual(r.vehicles[0].skipped, ['f']);
});

test('積める数を越えない（ほうきは1つ）', () => {
  const s = newGame(7);
  buildRoad(s, node(s, 'home'), node(s, 'wheat'), 'dirt');
  s.today.requests = [
    { id: 'a', from: 'home', to: 'wheat', kind: 'normal', reward: 10 },
    { id: 'b', from: 'home', to: 'wheat', kind: 'normal', reward: 20 },
  ];
  addStop(s, 'v1', 'wheat');
  assert.deepEqual(simulateDay(s).delivered, ['b']);
});

test('すれ違いと交差は配信の見せ場になる', () => {
  const s = newGame(7);
  s.maxMp = 99;
  s.flags.broadcast = true;
  s.vehicles.push({ id: 'v2', kind: 'broom', route: [], shows: {}, regular: false });
  buildRoad(s, node(s, 'home'), node(s, 'wheat'), 'dirt');
  // v1：本店→麦畑、v2：麦畑へ行って戻る → 本店→麦畑の道で出会う
  addStop(s, 'v1', 'wheat');
  addStop(s, 'v1', 'home');
  addStop(s, 'v2', 'wheat');
  const r = simulateDay(s);
  assert.equal(r.hl.meet, 0); // 同じ向き・同じ時刻は出会わない
  // 遅い荷馬車が麦畑へ向かう間に、ほうきが麦畑から戻ってくる
  s.vehicles[0].kind = 'cart';
  s.vehicles[0].route = ['wheat'];
  s.vehicles[1].route = ['wheat', 'home'];
  const r2 = simulateDay(s);
  assert.ok(r2.hl.meet >= 10);
  assert.ok(r2.viewers > 0);
});

test('定期便は順路を持ち越し、MP 半分で手紙が入る', () => {
  const s = newGame(7);
  s.research.reg = 1;
  s.vehicles[0].kind = 'cart';
  buildRoad(s, node(s, 'home'), node(s, 'wheat'), 'dirt');
  addStop(s, 'v1', 'wheat');
  assert.ok(setRegular(s, 'v1', true).ok);
  assert.equal(mpUsed(s), 4 + 1);
  const r = simulateDay(s);
  assert.ok(r.mail > 0);
  applyDay(s, r);
  nextDay(s);
  assert.deepEqual(s.vehicles[0].route, ['wheat']);
});

test('研究で町が開き、門の鍵と魔王城への道で魔王城が開く', () => {
  const s = newGame(7);
  s.money = 1e7;
  s.mastery = 1e5;
  for (const id of ['town1', 'town2', 'town3', 'town4', 'key', 'stone', 'sky']) assert.ok(buyResearch(s, id).ok, id);
  assert.equal(s.towns.castle.open, false);
  assert.ok(buyResearch(s, 'castleroad').ok);
  assert.equal(s.towns.castle.open, true);
});

test('保存して読み直せる', () => {
  const s = newGame(9);
  buildRoad(s, node(s, 'home'), node(s, 'mill'), 'dirt');
  const t = deserialize(serialize(s));
  assert.deepEqual(t, JSON.parse(JSON.stringify(s)));
});

test('ボットが最初の日から魔王城の最後の届け物まで通しで遊べる', () => {
  const s = newGame(1001);
  const mem = {};
  while (s.phase !== 'end' && s.day < 150) botDay(s, mem, { flashy: true });
  assert.equal(s.phase, 'end');
  assert.ok(s.ended.viewers > 0);
  assert.ok(s.day >= 45 && s.day <= 110, `日数 ${s.day}`);
});
