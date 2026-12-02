// 通しのボット：node tools/runsim.mjs [--bot near|flashy] [--seeds 3] [--days 200] [--log]
import { newGame } from '../src/core/game.js';
import { botDay } from '../src/bots/bot.js';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const bot = opt('bot', 'near');
const seeds = Number(opt('seeds', 3));
const maxDays = Number(opt('days', 200));
const log = args.includes('--log');

const fmt = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(0) + 'k' : String(Math.round(n)));
const out = [];
let lateClicks = 0, lateDays = 0;
for (let s = 1; s <= seeds; s++) {
  const st = newGame(1000 + s);
  const mem = {};
  let clicks = 0;
  const marks = {};
  const t0 = Date.now();
  while (st.phase !== 'end' && st.day <= maxDays) {
    const day = st.day;
    const r = botDay(st, mem, { flashy: bot === 'flashy', noRegular: args.includes('--noreg') });
    if (day > 30) lateClicks = (lateClicks || 0) + r.clicks, lateDays = (lateDays || 0) + 1;
    clicks += r.clicks;
    for (const [k, v] of Object.entries(st.research)) if (!marks[k + v]) marks[k + v] = day;
    if (log && (day % 5 === 0 || st.phase === 'end')) {
      console.log(`d${day} money ${fmt(st.money)} +${fmt(r.res.money)} mast ${st.mastery}(+${r.res.mastery}) mp ${st.maxMp} veh ${st.vehicles.map((v) => v.kind[0] + (v.regular ? '*' : '')).join('')} del ${r.res.delivered.length}/${st.today ? st.today.requests.length : '-'} H ${r.res.hype} V ${fmt(r.res.viewers)} fans ${fmt(st.fans)} roads ${st.roads.length} clicks ${r.clicks}`);
    }
  }
  const days = st.day;
  const mins = (days * 60 + clicks * 4) / 60; // 1日 60秒（読む・見る・夜）＋押す1回 4秒
  out.push({ seed: 1000 + s, days, end: !!st.ended, score: st.ended ? st.ended.viewers : 0, clicks, mins: Math.round(mins), ms: Date.now() - t0, marks, stats: st.stats, vehicles: st.vehicles.map((v) => v.kind) });
}
console.log(`31日目から：1日あたりの押す数 ${(lateClicks / Math.max(1, lateDays)).toFixed(1)}`);
for (const o of out) {
  console.log(`seed ${o.seed}: ${o.end ? '完走' : '未完'} 日数 ${o.days} 点(視聴者) ${fmt(o.score)} 押す数 ${o.clicks} 目安 ${o.mins}分 計算 ${o.ms}ms`);
  const m = o.marks;
  console.log('  研究の日：', Object.entries(m).map(([k, d]) => `${k}@${d}`).join(' '));
  console.log('  見せ場：', JSON.stringify(o.stats.highlights), '部品：', JSON.stringify(o.stats.partsBuilt), '道：', JSON.stringify(o.stats.roadsBuilt));
  console.log('  演目：', JSON.stringify(o.stats.showsDone), '乗り物の日：', JSON.stringify(o.stats.vehicleDays), '乗り物：', o.vehicles.join(','));
}
