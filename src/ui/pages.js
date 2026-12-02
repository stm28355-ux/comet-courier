// 遊び方と図鑑（どの画面からでも開ける窓の中身）
import { VEHICLES, VEHICLE_ORDER, ROADS, PARTS, SHOWS, SHOW_ORDER, KINDS, HYPE, VIEWER_DIV, BRIDGE_MP } from '../data/content.js';
import { TOWNS } from '../data/map.js';
import { icon, vehicleIcon, partIcon, townIcon } from '../art/sprites.js';

export function helpHtml() {
  return `
  <div class="flow">
    <div class="fstep"><b>朝</b>${icon('box')}${icon('star')}<span>今日の依頼と舞台が出る。明日の予告も1つ</span></div><i class="farr">→</i>
    <div class="fstep"><b>計画</b>${icon('mp')}<span>時間は止まっている。MPで道を作り、乗り物の順路を決める</span></div><i class="farr">→</i>
    <div class="fstep"><b>出発</b>${vehicleIcon('broom')}<span>見るだけ。荷物を積んで届け、舞台で演じる</span></div><i class="farr">→</i>
    <div class="fstep"><b>夜</b>${icon('coin')}${icon('mastery')}<span>お金と習熟で研究する。次の日へ</span></div>
  </div>
  <div class="helpgrid">
    <section><h4>${icon('mp')} MP は1日の元手</h4><p>毎朝満タンに戻る。<b>道・部品を作る</b>／<b>乗り物を走らせる</b>／<b>演目</b>で取り合う。道と部品は残る。</p></section>
    <section><h4>${icon('map')} 順路を決める</h4><p>右の欄で乗り物を選び、地図の町を<b>寄る順に押す</b>。順路に「元の町 → 行き先」がこの順で入っていれば、荷物は勝手に積んで届く。6:00 に本店を出て、18:00 の日の入りまでに着いた所だけ寄れる。</p></section>
    <section><h4><i class="sw road-dirt"></i> 道を作る</h4><p>「道」を押し、町か道しるべを押してから、行き先を押す。何もない所を押すと<b>道しるべ</b>（曲がり角）になる。川は橋で MP ＋${BRIDGE_MP}。湖と山は空の道だけ。道どうしが交わる所は立体交差で、つながらない。</p></section>
    <section><h4>${icon('star')} 舞台と演目</h4><p>★の町に寄ると演目ができる。<b>習熟 ＝ 演目 × ★の数</b>。その町で初めての演目なら<b>最大MPも増える</b>。</p></section>
    <section><h4>${icon('eye')} 配信（途中から）</h4><p>お金の研究「空の目」で始まる。<b>見せ場</b>（すれ違い・ループ・ジャンプ・最高速度・交差くぐり・空の道・演目）の点で視聴者が増え、<b>お金 ×（1＋視聴者÷${VIEWER_DIV}）</b>。見せ場の点は走る前に乗り物ごとに見える。</p></section>
    <section><h4>${icon('reg')} 定期便</h4><p>習熟の研究で枠が開く。順路を決めた乗り物を定期便にすると、毎朝そのまま走る（MP 半分・町から手紙のお金）。手は新しい町へ。</p></section>
    <section><h4>${townIcon('castle')} ゴール</h4><p>「魔王城の門の鍵」（お金）と「魔王城への道」（習熟）で、闇の谷に空の道が引ける。魔王城へ<b>最後の届け物</b>を届けた日の視聴者数が点。</p></section>
    <section><h4>${icon('gear')} 操作</h4><p>押す：選ぶ・置く。ドラッグ：地図を動かす。ホイール・＋−：大きさ。右クリック・Esc：道を引くのをやめる。キー 1・2・3：順路・道・部品、Z：戻す。</p></section>
  </div>`;
}

// 日ごとの記録：お金（金）と視聴者（水色）の棒
export function historyHtml(state) {
  const h = state.history || [];
  if (!h.length) return '<p class="muted small">まだ記録がない（1日走ると出る）</p>';
  const W = 640, H = 120, n = h.length, bw = W / n;
  const maxM = Math.max(1, ...h.map((d) => d.money)), maxV = Math.max(1, ...h.map((d) => d.viewers || 0));
  const bars = h.map((d, i) => {
    const mh = (d.money / maxM) * (H - 14), vh = ((d.viewers || 0) / maxV) * (H - 14);
    return `<rect x="${(i * bw).toFixed(1)}" y="${(H - mh).toFixed(1)}" width="${Math.max(1, bw * 0.55).toFixed(1)}" height="${mh.toFixed(1)}" fill="#e0a838"><title>${d.day}日目 お金 ${d.money}</title></rect>` +
      (d.viewers ? `<rect x="${(i * bw + bw * 0.55).toFixed(1)}" y="${(H - vh).toFixed(1)}" width="${Math.max(1, bw * 0.4).toFixed(1)}" height="${vh.toFixed(1)}" fill="#5ec8f0"><title>${d.day}日目 視聴者 ${d.viewers}</title></rect>` : '');
  }).join('');
  const tot = h.reduce((a, d) => a + d.delivered, 0);
  const best = h.reduce((a, d) => (d.money > a.money ? d : a), h[0]);
  return `<div class="hist"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg"><line x1="0" y1="${H - 0.5}" x2="${W}" y2="${H - 0.5}" stroke="#c9a868"/>${bars}</svg>
    <div class="histkey"><span><i style="background:#e0a838"></i>お金</span><span><i style="background:#5ec8f0"></i>視聴者</span><span>${icon('box')}届けた荷物 ${tot}</span><span>${icon('coin')}一番の日 ${best.day}日目（${best.money.toLocaleString('ja-JP')}）</span></div></div>`;
}

export function bookHtml(state) {
  const veh = VEHICLE_ORDER.map((k) => {
    const V = VEHICLES[k];
    return `<div class="bcard" style="--vc:${V.color}">${vehicleIcon(k, 'ic b')}<div><b>${V.name}</b><span>${icon('box')}積める ${V.cap}　速さ ${V.speed}　${icon('mp')}${V.mp}/日${V.max ? `　${V.max}台まで` : ''}</span><small>${VEH_NOTE[k]}</small></div></div>`;
  }).join('');
  const roads = Object.values(ROADS).map((R) => `<div class="bcard"><i class="sw big road-${R.id}"></i><div><b>${R.name}</b><span>50ごとに ${icon('mp')}${R.rate}　速さ ×${R.speed}</span><small>${ROAD_NOTE[R.id]}</small></div></div>`).join('');
  const parts = Object.values(PARTS).map((P) => `<div class="bcard">${partIcon(P.id, 'ic b')}<div><b>${P.name}</b><span>${icon('mp')}${P.mp}${P.hype ? `　見せ場 ${P.hype}` : ''}</span><small>${PART_NOTE[P.id]}</small></div></div>`).join('');
  const shows = SHOW_ORDER.map((id) => { const S = SHOWS[id]; return `<div class="bcard">${icon(SHOW_IC[id], 'ic b')}<div><b>${S.name}</b><span>${icon('mp')}${S.mp}　習熟 ${S.mastery}×★　見せ場 ${S.hype}×★</span><small>その町で初めてなら 最大MP ＋${S.maxMp}</small></div></div>`; }).join('');
  const kinds = ['normal', 'fragile', 'big'].map((k) => `<div class="bcard">${icon(k === 'normal' ? 'box' : k, 'ic b')}<div><b>${KINDS[k].name}</b><span>報酬 ×${KINDS[k].mult}　大きさ ${KINDS[k].size}</span><small>${KIND_NOTE[k]}</small></div></div>`).join('');
  const hl = [['meet', 'すれ違い', HYPE.meet, '2台が同じ道を逆向きに、または同じ交差を近い時刻に通る'], ['loop', 'ループ', PARTS.loop.hype, 'ループの道を通る'], ['jump', 'ジャンプ', PARTS.jump.hype, 'ジャンプ台の道を通る'], ['speed', '最高速度', `${HYPE.speed}＋長さ÷60`, '時速140以上で長さ100以上の道を走る'], ['cross', '交差くぐり', HYPE.cross, '立体交差を通る'], ['sky', '空の道', HYPE.sky, '空の道を走る']]
    .map(([, n, p, d]) => `<div class="bcard small"><div><b>${n}</b><span>${icon('eye')}${p}</span><small>${d}</small></div></div>`).join('');
  const towns = TOWNS.map((t) => `<div class="bcard small">${townIcon(t.id, 'ic b')}<div><b>${t.name}</b><small>${TOWN_NOTE[t.id] || ''}</small></div></div>`).join('');
  return `<h4>日ごとの記録</h4>${historyHtml(state)}
    <h4>乗り物</h4><div class="bgrid">${veh}</div>
    <h4>道</h4><div class="bgrid">${roads}</div>
    <h4>部品</h4><div class="bgrid">${parts}</div>
    <h4>演目</h4><div class="bgrid">${shows}</div>
    <h4>荷物</h4><div class="bgrid">${kinds}</div>
    <h4>見せ場（配信の点）</h4><div class="bgrid">${hl}</div>
    <h4>町</h4><div class="bgrid">${towns}</div>`;
}

const VEH_NOTE = {
  broom: '安くて軽い。1つずつ運ぶ。定期便なら MP 1',
  cart: '遅いが4つ積める。近い町をまとめて回る',
  carpet: '速くて2つ積める。遠い町へ',
  wyvern: 'いちばん速い。最高速度の見せ場が出やすい',
};
const ROAD_NOTE = { dirt: 'いちばん安い。川は橋が要る', stone: '速い。土の道を石畳にもできる', sky: 'いちばん速い。湖と山の上を通れる。橋は要らない' };
const PART_NOTE = { jump: '道の真ん中で跳ぶ。安い見せ場。壊れ物は通れない', ring: 'その道を ×1.5 で走る。最高速度の見せ場が出やすい', loop: '縦に1回まわる（＋0.3時間）。大きな見せ場。壊れ物は通れない' };
const SHOW_IC = { fireworks: 'star', butterfly: 'butterfly', starfall: 'starfall', aurora: 'aurora' };
const KIND_NOTE = { normal: 'ふつうの荷物', fragile: 'ループ・ジャンプ台を通る順路では積まない', big: '2つぶんの場所をとる。ほうきでは運べない' };
const TOWN_NOTE = {
  home: 'ほうき星運送の店。乗り物は毎朝ここから出る', wheat: '風車の村', mill: '水車の町', forest: '大きな木の町', port: '灯台の港', bell: '川向こうの鐘の町', lake: '湖のほとり', flower: '花の都',
  quarry: '石を切り出す里', star: '星を見る塔', snow: '山の向こうの峠', dragon: '竜の谷', castle: '闇の谷の向こう。最後の届け物の行き先',
};
