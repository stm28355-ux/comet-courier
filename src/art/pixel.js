// ドット絵を、図形の組み合わせで描く小さな道具（Candy Conveyor・Gateway Garden の pixel.js と同じ作りに、影と光を足した物）。
// 描いた絵は SVG の文字列にする（ブラウザでもテストでも使える）。
export function grid(n = 32) {
  const px = Array.from({ length: n }, () => Array(n).fill(null));
  const inside = (x, y) => x >= 0 && y >= 0 && x < n && y < n;
  const set = (x, y, c) => { if (inside(x, y)) px[y][x] = c; };
  const get = (x, y) => (inside(x, y) ? px[y][x] : null);
  const g = {
    n, px, get,
    p(x, y, c) { set(x, y, c); return g; },
    rect(x0, y0, x1, y1, c) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, c); return g; },
    clear(x0, y0, x1, y1) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inside(x, y)) px[y][x] = null; return g; },
    ellipse(cx, cy, rx, ry, c) {
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const dx = (x - cx) / (rx + 0.35), dy = (y - cy) / (ry + 0.35);
          if (dx * dx + dy * dy <= 1) set(x, y, c);
        }
      }
      return g;
    },
    poly(pts, c) { // 点の並びで囲んだ形
      const ys = pts.map((q) => q[1]);
      for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
        for (let x = 0; x < n; x++) {
          let hit = false;
          for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            const [xi, yi] = pts[i], [xj, yj] = pts[j];
            if ((yi > y + 0.5) !== (yj > y + 0.5) && x + 0.5 < ((xj - xi) * (y + 0.5 - yi)) / (yj - yi) + xi) hit = !hit;
          }
          if (hit) set(x, y, c);
        }
      }
      return g;
    },
    line(x0, y0, x1, y1, c) {
      const s = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1;
      for (let i = 0; i <= s; i++) set(Math.round(x0 + ((x1 - x0) * i) / s), Math.round(y0 + ((y1 - y0) * i) / s), c);
      return g;
    },
    // 太い線（点の道を丸で太らせる）
    path(pts, r, c) {
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
        const s = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2 || 1;
        for (let k = 0; k <= s; k++) g.ellipse(x0 + ((x1 - x0) * k) / s, y0 + ((y1 - y0) * k) / s, r, r, c);
      }
      return g;
    },
    // 塗ってあるマスだけ色を変える（only があればその色だけ）
    tint(x0, y0, x1, y1, c, only = null) {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (inside(x, y) && px[y][x] && (!only || px[y][x] === only)) px[y][x] = c;
      return g;
    },
    // 影：base の色のうち、右か下が別の色のマスを dark に（右下に1マスの影）
    shade(base, dark) {
      const add = [];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (px[y][x] === base && (get(x + 1, y) !== base || get(x, y + 1) !== base)) add.push([x, y]);
      for (const [x, y] of add) px[y][x] = dark;
      return g;
    },
    // 光：base の色のうち、左か上が別の色のマスを lite に
    light(base, lite) {
      const add = [];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (px[y][x] === base && (get(x - 1, y) !== base || get(x, y - 1) !== base)) add.push([x, y]);
      for (const [x, y] of add) px[y][x] = lite;
      return g;
    },
    // 目（黒目 2×2 に左上の白い光）
    eye(x, y, ink = '#0d0b17', lite = '#ffffff') { g.rect(x, y, x + 1, y + 1, ink); set(x, y, lite); return g; },
    // 光る目（芯と、まわりの色）
    glow(x, y, core, halo) { set(x, y, core); [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => { if (get(x + dx, y + dy) !== core) set(x + dx, y + dy, halo); }); return g; },
    // 縁取り：塗ったマスに上下左右で接する空きマスを縁の色に
    outline(c = '#0d0b17') {
      const add = [];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        if (px[y][x]) continue;
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => get(x + dx, y + dy) && get(x + dx, y + dy) !== c)) add.push([x, y]);
      }
      for (const [x, y] of add) px[y][x] = c;
      return g;
    },
    // 左右を写す（左半分を描いて右へ）
    mirror() { for (let y = 0; y < n; y++) for (let x = 0; x < n / 2; x++) px[y][n - 1 - x] = px[y][x]; return g; },
  };
  return g;
}

// 横に続く同じ色をまとめて、小さな SVG にする
export function toSvg(g, cls = 'px') {
  let r = '';
  g.px.forEach((row, y) => {
    let x = 0;
    while (x < g.n) {
      const c = row[x];
      let w = 1;
      while (x + w < g.n && row[x + w] === c) w++;
      if (c) r += `<rect x="${x}" y="${y}" width="${w}" height="1" fill="${c}"/>`;
      x += w;
    }
  });
  return `<svg class="${cls}" viewBox="0 0 ${g.n} ${g.n}" shape-rendering="crispEdges" aria-hidden="true">${r}</svg>`;
}

// 描く関数から絵を作り、覚えておく
const cache = new Map();
export function sprite(key, n, draw, cls, ink = '#0d0b17') {
  const k = key + '|' + cls;
  if (!cache.has(k)) {
    const g = grid(n);
    const after = draw(g);
    g.outline(ink);
    if (typeof after === 'function') after(g); // 縁取りの後に描く物（外の光・火の粉）
    cache.set(k, toSvg(g, cls));
  }
  return cache.get(k);
}

// 同じ絵を何度も描くときは、ページに1度だけ置いた絵（symbol）を使い回す（盤は1手ごとに描き直すため）
const placed = new Set();
let defsEl = null;
export function useSprite(id, svgText, cls) {
  if (typeof document === 'undefined') return svgText.replace(/class="[^"]*"/, `class="${cls}"`);
  if (!placed.has(id)) {
    if (!defsEl) {
      defsEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      defsEl.setAttribute('aria-hidden', 'true');
      defsEl.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
      document.body.prepend(defsEl);
    }
    const vb = /viewBox="([^"]+)"/.exec(svgText)[1];
    const inner = svgText.slice(svgText.indexOf('>') + 1, svgText.lastIndexOf('</svg>'));
    defsEl.insertAdjacentHTML('beforeend', `<symbol id="${id}" viewBox="${vb}">${inner}</symbol>`);
    placed.add(id);
  }
  const vb = /viewBox="([^"]+)"/.exec(svgText)[1];
  return `<svg class="${cls}" viewBox="${vb}" shape-rendering="crispEdges" aria-hidden="true"><use href="#${id}"/></svg>`;
}

// キャンバス用：描いた絵を小さな canvas にする（地図に何度も描く物）
const canvasCache = new Map();
export function spriteCanvas(key, n, draw, ink = '#1d1a2b') {
  if (canvasCache.has(key)) return canvasCache.get(key);
  const g = grid(n);
  const after = draw(g);
  if (ink) g.outline(ink);
  if (typeof after === 'function') after(g);
  let cv = null;
  if (typeof document !== 'undefined') {
    cv = document.createElement('canvas');
    cv.width = n;
    cv.height = n;
    const c = cv.getContext('2d');
    g.px.forEach((row, y) => row.forEach((col, x) => { if (col) { c.fillStyle = col; c.fillRect(x, y, 1, 1); } }));
  }
  canvasCache.set(key, cv);
  return cv;
}
