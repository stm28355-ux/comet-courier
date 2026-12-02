// 地図の描き方と押し方（canvas）。地図の単位 1000×640 を画面に合わせて描く
import { WORLD, TOWNS, TOWN, RIVER, LAKE, MOUNTAINS, CHASM, HOME, CASTLE } from '../data/map.js';
import { getNet, nodeById, roadCheck, snapPoint, waypointCheck } from '../core/network.js';
import { pointSegDist } from '../core/geom.js';
import { townSprite, houseSprite, vehicleSprite, partSprite, iconCanvas } from '../art/sprites.js';
import { rng } from '../core/rng.js';

export const VCOLORS = ['#ff9f1c', '#2ec4f0', '#ff5fa2', '#8ae04a', '#b38cff', '#ff5a4a'];

const ROAD_STYLE = {
  dirt: { w: 9, base: '#b07c48', edge: '#6e4a28', mid: '#c9975c' },
  stone: { w: 10, base: '#a8a6b4', edge: '#5c5a6e', mid: '#d6d4e0' },
  sky: { w: 9, base: 'rgba(110,230,255,0.85)', edge: 'rgba(40,120,200,0.9)', mid: 'rgba(230,255,255,0.95)' },
};

export class MapView {
  constructor(canvas, opts) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = opts; // { getState, onTap, overlay }
    this.scale = 1;
    this.ox = 0;
    this.oy = 0;
    this.hover = null;
    this.pointer = null;
    this.bg = null;
    this.drag = null;
    this.fitted = false;
    this.anim = null; // 走る間の描き物
    this.bind();
  }

  // ---------- 座標 ----------
  toWorld(sx, sy) { return { x: (sx - this.ox) / this.scale, y: (sy - this.oy) / this.scale }; }
  toScreen(wx, wy) { return { x: wx * this.scale + this.ox, y: wy * this.scale + this.oy }; }

  resize() {
    const r = this.cv.parentElement.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.max(200, r.width);
    this.h = Math.max(160, r.height);
    this.cv.width = Math.round(this.w * dpr);
    this.cv.height = Math.round(this.h * dpr);
    this.cv.style.width = this.w + 'px';
    this.cv.style.height = this.h + 'px';
    this.dpr = dpr;
    if (!this.fitted) this.fit();
    this.clamp();
    this.draw();
  }

  fit() {
    // 上の道具の帯のぶん、少し下げて収める
    const top = this.w >= 700 ? Math.min(92, this.h * 0.14) : 0;
    const s = Math.min((this.w - 8) / WORLD.w, (this.h - top - 8) / WORLD.h);
    const minS = this.w < 700 ? Math.max(0.62, (this.h - 2) / WORLD.h) : 0.3;
    this.scale = Math.max(s, minS);
    if (this.scale > s + 1e-6) {
      // 小さい画面：本店のあたりを真ん中に
      const c = TOWN[HOME];
      this.ox = this.w / 2 - c.x * this.scale - 120 * this.scale;
      this.oy = this.h / 2 - c.y * this.scale;
    } else {
      this.ox = (this.w - WORLD.w * this.scale) / 2;
      this.oy = top + (this.h - top - WORLD.h * this.scale) / 2;
    }
    this.fitted = true;
    this.clamp();
  }

  zoom(f, sx = this.w / 2, sy = this.h / 2) {
    const fitS = Math.min(this.w / WORLD.w, this.h / WORLD.h);
    const ns = Math.max(Math.min(fitS, 0.5), Math.min(2.2, this.scale * f));
    const wpt = this.toWorld(sx, sy);
    this.scale = ns;
    this.ox = sx - wpt.x * ns;
    this.oy = sy - wpt.y * ns;
    this.clamp();
    this.draw();
  }

  clamp() {
    const W = WORLD.w * this.scale, H = WORLD.h * this.scale;
    if (W <= this.w) this.ox = (this.w - W) / 2;
    else this.ox = Math.min(0, Math.max(this.w - W, this.ox));
    if (H <= this.h) this.oy = (this.h - H) / 2;
    else this.oy = Math.min(0, Math.max(this.h - H, this.oy));
  }

  // ---------- 押す ----------
  bind() {
    const cv = this.cv;
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      this.drag = { x: e.offsetX, y: e.offsetY, ox: this.ox, oy: this.oy, moved: false, button: e.button };
    });
    cv.addEventListener('pointermove', (e) => {
      const p = this.toWorld(e.offsetX, e.offsetY);
      this.pointer = p;
      if (this.drag) {
        const dx = e.offsetX - this.drag.x, dy = e.offsetY - this.drag.y;
        if (Math.hypot(dx, dy) > 6) this.drag.moved = true;
        if (this.drag.moved) {
          this.ox = this.drag.ox + dx;
          this.oy = this.drag.oy + dy;
          this.clamp();
        }
      }
      this.hover = this.hit(p);
      this.draw();
    });
    cv.addEventListener('pointerup', (e) => {
      const d = this.drag;
      this.drag = null;
      if (!d || d.moved) return;
      const p = this.toWorld(e.offsetX, e.offsetY);
      if (d.button === 2) { this.opts.onCancel?.(); return; }
      this.opts.onTap?.(this.hit(p), p);
    });
    cv.addEventListener('pointerleave', () => { this.pointer = null; this.hover = null; this.draw(); });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.offsetX, e.offsetY); }, { passive: false });
  }

  // 押した所に何があるか：町・道しるべ・道
  hit(p) {
    const s = this.opts.getState();
    if (!s) return null;
    let best = null, bd = Infinity;
    for (const n of s.nodes) {
      const r = (n.town ? 24 : 14) * Math.max(1, (this.w < 700 ? 1.2 : 1) * this.ts);
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d < r && d < bd) { best = { node: n }; bd = d; }
    }
    if (best) return best;
    const net = getNet(s);
    for (const r of net.roads.values()) {
      const d = pointSegDist(p, { x: r.ax, y: r.ay }, { x: r.bx, y: r.by });
      if (d < 10 * Math.max(1, (this.w < 700 ? 1.4 : 1) * this.ts) && d < bd) { best = { road: r }; bd = d; }
    }
    return best;
  }

  // ---------- 背景（一度だけ描く） ----------
  makeBg() {
    const k = 2;
    const cv = document.createElement('canvas');
    cv.width = WORLD.w * k;
    cv.height = WORLD.h * k;
    const c = cv.getContext('2d');
    c.scale(k, k);
    c.imageSmoothingEnabled = false;
    // 草地
    const grd = c.createLinearGradient(0, 0, 0, WORLD.h);
    grd.addColorStop(0, '#7fc36a');
    grd.addColorStop(1, '#6bb35c');
    c.fillStyle = grd;
    c.fillRect(0, 0, WORLD.w, WORLD.h);
    const r = rng('bg');
    for (let i = 0; i < 2600; i++) {
      const x = r() * WORLD.w, y = r() * WORLD.h;
      c.fillStyle = r() < 0.5 ? 'rgba(255,255,220,0.12)' : 'rgba(30,80,40,0.12)';
      c.fillRect(Math.floor(x), Math.floor(y), 2, 1);
    }
    // 東は少し荒れ地
    const east = c.createLinearGradient(700, 0, 1000, 0);
    east.addColorStop(0, 'rgba(160,120,80,0)');
    east.addColorStop(1, 'rgba(150,110,90,0.35)');
    c.fillStyle = east;
    c.fillRect(700, 0, 300, WORLD.h);
    // 海（左下）
    c.fillStyle = '#4c9ad8';
    c.beginPath();
    c.moveTo(0, 590); c.quadraticCurveTo(60, 600, 120, 640); c.lineTo(0, 640); c.closePath(); c.fill();
    c.fillStyle = '#e8d49a';
    c.beginPath(); c.moveTo(0, 578); c.quadraticCurveTo(70, 590, 134, 640); c.lineTo(120, 640); c.quadraticCurveTo(60, 600, 0, 590); c.closePath(); c.fill();
    // 麦畑
    for (let i = 0; i < 5; i++) {
      c.fillStyle = i % 2 ? '#e4c45a' : '#d8b44a';
      c.fillRect(205 + i * 18, 228, 14, 30);
    }
    // 花畑
    for (let i = 0; i < 70; i++) {
      const x = 410 + r() * 120, y = 590 + r() * 45;
      c.fillStyle = ['#f06a8a', '#ffd84a', '#b48cf0', '#ffffff'][i % 4];
      c.fillRect(Math.floor(x), Math.floor(y), 2, 2);
    }
    // 森
    for (let i = 0; i < 46; i++) {
      const x = 15 + r() * 190, y = 20 + r() * 190;
      if (Math.hypot(x - 75, y - 120) < 34 || Math.hypot(x - 140, y - 330) < 60) continue;
      this.drawTree(c, x, y, r() < 0.5 ? '#3f9a4a' : '#358a40');
    }
    for (let i = 0; i < 26; i++) {
      const x = 420 + r() * 300, y = 150 + r() * 120;
      if (Math.hypot(x - 505, y - 105) < 40 || Math.hypot(x - 675, y - 185) < 40 || Math.hypot(x - 515, y - 325) < 40) continue;
      this.drawTree(c, x, y, '#3f9a4a');
    }
    // 雪の峠のまわり
    c.fillStyle = 'rgba(240,248,255,0.65)';
    c.beginPath(); c.ellipse(890, 120, 110, 80, 0, 0, Math.PI * 2); c.fill();
    // 川
    this.strokeLine(c, RIVER, 30, '#3f86c8');
    this.strokeLine(c, RIVER, 22, '#58a6e0');
    this.strokeLine(c, RIVER, 6, 'rgba(200,236,255,0.6)');
    // 湖
    this.fillPoly(c, LAKE, '#3f86c8', 6);
    this.fillPoly(c, LAKE, '#58a6e0');
    c.fillStyle = 'rgba(220,245,255,0.7)';
    for (let i = 0; i < 8; i++) c.fillRect(570 + r() * 80, 410 + r() * 60, 8, 2);
    // 山
    this.fillPoly(c, MOUNTAINS, '#8a7a6a');
    for (let y = 10; y < 470; y += 34) {
      for (let x = 735; x < 830; x += 30) {
        const px = x + (y % 68 ? 12 : 0) + r() * 6, py = y + r() * 8;
        if (!inPolyXY(px, py + 18, MOUNTAINS)) continue;
        this.drawPeak(c, px, py);
      }
    }
    // 闇の谷
    const cg = c.createRadialGradient(932, 578, 20, 932, 578, 96);
    cg.addColorStop(0, '#120818');
    cg.addColorStop(0.75, '#2a1240');
    cg.addColorStop(1, 'rgba(90,40,120,0.0)');
    this.fillPoly(c, CHASM, cg);
    c.strokeStyle = 'rgba(200,90,255,0.35)';
    c.lineWidth = 2;
    c.beginPath();
    CHASM.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.stroke();
    // 地図の縁の飾り
    c.strokeStyle = 'rgba(60,40,20,0.35)';
    c.lineWidth = 6;
    c.strokeRect(3, 3, WORLD.w - 6, WORLD.h - 6);
    this.bg = cv;
  }
  drawTree(c, x, y, leaf) {
    c.fillStyle = '#6b4426'; c.fillRect(x - 1, y + 3, 3, 6);
    c.fillStyle = '#1d3a24'; c.beginPath(); c.arc(x + 0.5, y, 7, 0, Math.PI * 2); c.fill();
    c.fillStyle = leaf; c.beginPath(); c.arc(x, y - 0.5, 6, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,255,200,0.25)'; c.beginPath(); c.arc(x - 2, y - 2.5, 2.5, 0, Math.PI * 2); c.fill();
  }
  drawPeak(c, x, y) {
    c.fillStyle = '#5e5248';
    c.beginPath(); c.moveTo(x - 20, y + 22); c.lineTo(x, y - 8); c.lineTo(x + 20, y + 22); c.closePath(); c.fill();
    c.fillStyle = '#9a8a7a';
    c.beginPath(); c.moveTo(x - 20, y + 22); c.lineTo(x, y - 8); c.lineTo(x + 4, y + 22); c.closePath(); c.fill();
    c.fillStyle = '#f6fbff';
    c.beginPath(); c.moveTo(x - 6, y + 1); c.lineTo(x, y - 8); c.lineTo(x + 6, y + 1); c.lineTo(x + 2, y - 1); c.lineTo(x - 2, y + 2); c.closePath(); c.fill();
  }
  strokeLine(c, pts, w, col) {
    c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
  }
  fillPoly(c, pts, col, grow = 0) {
    c.fillStyle = col;
    c.beginPath();
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    pts.forEach(([x, y], i) => {
      const d = Math.hypot(x - cx, y - cy) || 1;
      const X = x + ((x - cx) / d) * grow, Y = y + ((y - cy) / d) * grow;
      i ? c.lineTo(X, Y) : c.moveTo(X, Y);
    });
    c.closePath();
    c.fill();
  }

  // 地図の外：星の夜空（画面に固定）
  drawSky(c) {
    if (!this.sky || this.sky.w !== this.w || this.sky.h !== this.h) {
      const cv = document.createElement('canvas');
      cv.width = Math.ceil(this.w); cv.height = Math.ceil(this.h);
      const g = cv.getContext('2d');
      const grd = g.createLinearGradient(0, 0, 0, this.h);
      grd.addColorStop(0, '#231d45'); grd.addColorStop(1, '#141028');
      g.fillStyle = grd; g.fillRect(0, 0, cv.width, cv.height);
      let seed = 7;
      const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < (this.w * this.h) / 1800; i++) {
        const x = r() * this.w, y = r() * this.h, b = r();
        g.fillStyle = b > 0.92 ? '#ffe98a' : b > 0.8 ? '#bfe4ff' : 'rgba(255,255,255,0.55)';
        const sz = b > 0.95 ? 2 : 1;
        g.fillRect(Math.floor(x), Math.floor(y), sz, sz);
      }
      this.sky = { w: this.w, h: this.h, cv };
    }
    c.drawImage(this.sky.cv, 0, 0, this.w, this.h);
  }

  // 縮めた地図でも、文字と乗り物が小さくなりすぎない倍率
  get ts() { return Math.max(1, 0.92 / this.scale); }

  // ---------- 描く ----------
  draw() {
    const s = this.opts.getState();
    const c = this.ctx;
    if (!this.w) return;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawSky(c);
    if (!s) return;
    if (!this.bg) this.makeBg();
    c.save();
    c.translate(this.ox, this.oy);
    c.scale(this.scale, this.scale);
    // 地図の縁：影と金の枠
    c.fillStyle = 'rgba(0,0,0,0.45)';
    c.fillRect(6, 10, WORLD.w, WORLD.h);
    c.fillStyle = '#e2b54e';
    c.fillRect(-5, -5, WORLD.w + 10, WORLD.h + 10);
    c.fillStyle = '#7a4a10';
    c.fillRect(-2, -2, WORLD.w + 4, WORLD.h + 4);
    c.imageSmoothingEnabled = true;
    c.drawImage(this.bg, 0, 0, WORLD.w, WORLD.h);
    c.imageSmoothingEnabled = false;
    const ov = this.opts.overlay ? this.opts.overlay() : {};
    this.drawRoads(c, s, ov);
    this.drawTowns(c, s, ov);
    if (ov.routes) this.drawRoutes(c, s, ov);
    if (ov.preview) this.drawPreview(c, s, ov.preview);
    if (this.anim) this.drawAnim(c, s, this.anim);
    c.restore();
  }

  drawRoads(c, s, ov) {
    const net = getNet(s);
    const roads = [...net.roads.values()];
    const hiRoad = ov.hiRoad;
    for (const r of roads) {
      const st = ROAD_STYLE[r.type];
      if (r.type === 'sky') {
        // 柱と影
        c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = st.w; c.lineCap = 'round';
        c.beginPath(); c.moveTo(r.ax + 6, r.ay + 10); c.lineTo(r.bx + 6, r.by + 10); c.stroke();
        const n = Math.max(1, Math.floor(r.len / 60));
        for (let i = 1; i < n; i++) {
          const f = i / n;
          const x = r.ax + (r.bx - r.ax) * f, y = r.ay + (r.by - r.ay) * f;
          c.fillStyle = 'rgba(200,240,255,0.7)'; c.fillRect(x - 1.5, y, 3, 10);
        }
      }
      c.lineCap = 'round';
      c.strokeStyle = r.id === hiRoad ? '#fff35a' : st.edge;
      c.lineWidth = st.w + (r.id === hiRoad ? 6 : 3);
      c.beginPath(); c.moveTo(r.ax, r.ay); c.lineTo(r.bx, r.by); c.stroke();
      c.strokeStyle = st.base; c.lineWidth = st.w;
      c.beginPath(); c.moveTo(r.ax, r.ay); c.lineTo(r.bx, r.by); c.stroke();
      c.setLineDash(r.type === 'stone' ? [4, 4] : r.type === 'sky' ? [10, 8] : [2, 7]);
      c.strokeStyle = st.mid; c.lineWidth = r.type === 'dirt' ? 2 : 3;
      c.beginPath(); c.moveTo(r.ax, r.ay); c.lineTo(r.bx, r.by); c.stroke();
      c.setLineDash([]);
      if (r.day === s.day && s.phase === 'plan') {
        c.strokeStyle = 'rgba(255,240,140,0.55)'; c.lineWidth = 2;
        c.setLineDash([3, 5]);
        c.beginPath(); c.moveTo(r.ax, r.ay); c.lineTo(r.bx, r.by); c.stroke();
        c.setLineDash([]);
      }
    }
    // 立体交差の印（後から作った道を上に）
    for (const x of net.crossings) {
      c.fillStyle = 'rgba(0,0,0,0.25)';
      c.beginPath(); c.arc(x.x + 1, x.y + 2, 6, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#fff7d0'; c.lineWidth = 1.5;
      c.beginPath(); c.arc(x.x, x.y, 5.5, 0, Math.PI * 2); c.stroke();
    }
    // 部品
    for (const r of roads) {
      if (!r.part) continue;
      const img = partSprite(r.part);
      const x = (r.ax + r.bx) / 2, y = (r.ay + r.by) / 2;
      c.drawImage(img, x - 12, y - 16, 24, 24);
    }
  }

  drawTowns(c, s, ov) {
    const sel = ov.selNode;
    // 道しるべ
    for (const n of s.nodes) {
      if (n.town) continue;
      c.fillStyle = '#3a2a1a'; c.fillRect(n.x - 1.5, n.y - 12, 3, 14);
      c.fillStyle = n.id === sel ? '#fff35a' : '#f2e0b0';
      c.beginPath(); c.moveTo(n.x - 1, n.y - 13); c.lineTo(n.x + 10, n.y - 10); c.lineTo(n.x - 1, n.y - 6); c.closePath(); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.beginPath(); c.ellipse(n.x, n.y + 2, 5, 2, 0, 0, Math.PI * 2); c.fill();
      if (this.hover?.node === n || n.id === sel) {
        c.strokeStyle = '#fff35a'; c.lineWidth = 2; c.beginPath(); c.arc(n.x, n.y - 4, 11, 0, Math.PI * 2); c.stroke();
      }
    }
    const today = s.today || { requests: [], spots: [] };
    for (const t of TOWNS) {
      const st = s.towns[t.id];
      const open = st.open;
      const img = townSprite(t.id);
      c.globalAlpha = open ? 1 : 0.45;
      // 家（Lv）
      if (open && t.id !== CASTLE) {
        const hs = houseSprite(t.color);
        const slots = [[-30, 4], [18, 6], [-24, -18], [14, -20]];
        for (let i = 0; i < st.level - 1 && i < slots.length; i++) c.drawImage(hs, t.x + slots[i][0], t.y + slots[i][1], 18, 18);
      }
      c.drawImage(img, t.x - 20, t.y - 30, 40, 40);
      c.globalAlpha = 1;
      // 押せる町の輪
      const isHover = this.hover?.node?.id === t.id;
      if (isHover || sel === t.id) {
        c.strokeStyle = '#fff35a'; c.lineWidth = 3;
        c.beginPath(); c.arc(t.x, t.y - 8, 26, 0, Math.PI * 2); c.stroke();
      }
      // 名前
      const label = t.name + (open && t.id !== CASTLE && t.id !== HOME ? ` Lv${st.level}` : '');
      const ts = this.ts;
      c.font = `bold ${12 * ts}px system-ui, sans-serif`;
      const w = c.measureText(label).width + 10 * ts;
      c.fillStyle = open ? 'rgba(29,26,43,0.82)' : 'rgba(29,26,43,0.55)';
      roundRect(c, t.x - w / 2, t.y + 12, w, 17 * ts, 5); c.fill();
      c.fillStyle = open ? '#fff6dc' : '#b8b0c8';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(label, t.x, t.y + 12 + 8.5 * ts);
      if (!open && t.id !== CASTLE) {
        c.drawImage(iconCanvas('key'), t.x + w / 2 - 6, t.y + 10, 14, 14);
      }
    }
    if (!s.today) return;
    // 舞台（★）
    for (const sp of today.spots) {
      const t = TOWN[sp.town];
      for (let i = 0; i < sp.crowd; i++) c.drawImage(iconCanvas('star'), t.x + 14 + i * 11, t.y - 42, 14, 14);
    }
    // 荷物：元の町に箱、数と行き先
    const byFrom = new Map();
    for (const q of today.requests) {
      if (!byFrom.has(q.from)) byFrom.set(q.from, []);
      byFrom.get(q.from).push(q);
    }
    const hiReq = ov.hiReq;
    for (const [from, list] of byFrom) {
      const t = TOWN[from];
      list.forEach((q, i) => {
        const ic = q.kind === 'fragile' ? 'fragile' : q.kind === 'big' ? 'big' : q.kind === 'final' ? 'final' : 'box';
        const x = t.x - 34 - (i % 4) * 13, y = t.y - 40 + Math.floor(i / 4) * 13;
        const done = ov.carried?.has(q.id);
        c.globalAlpha = done ? 0.35 : 1;
        c.drawImage(iconCanvas(ic), x, y, 14, 14);
        c.globalAlpha = 1;
        if (hiReq === q.id) { c.strokeStyle = '#fff35a'; c.lineWidth = 2; c.strokeRect(x - 1, y - 1, 16, 16); }
      });
    }
    // 選んだ依頼の矢印
    if (hiReq) {
      const q = today.requests.find((x) => x.id === hiReq);
      if (q) arrow(c, TOWN[q.from], TOWN[q.to], '#fff35a', 3);
    }
  }

  drawRoutes(c, s, ov) {
    this._slots = {};
    const res = ov.result;
    if (!res) return;
    res.vehicles.forEach((v) => {
      const idx = s.vehicles.findIndex((x) => x.id === v.id);
      const col = VCOLORS[idx % VCOLORS.length];
      const sel = ov.selVehicle === v.id;
      const off = (idx - 2.5) * 2.4;
      c.globalAlpha = sel || !ov.selVehicle ? 0.95 : 0.4;
      c.strokeStyle = col;
      c.lineWidth = sel ? 4 : 3;
      c.lineCap = 'round';
      c.setLineDash(v.regular ? [7, 5] : []);
      for (const m of v.moves) {
        const a = nodeById(s, m.from), b = nodeById(s, m.to);
        const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nx = -(b.y - a.y) / d * off, ny = (b.x - a.x) / d * off;
        c.beginPath(); c.moveTo(a.x + nx, a.y + ny); c.lineTo(b.x + nx, b.y + ny); c.stroke();
        if (m.t0 > 18) break;
      }
      c.setLineDash([]);
      // 寄る所の番号
      // 町のまわりに、台ごと・寄るごとに位置をずらして並べる（重ならない）
      const ts = this.ts;
      v.stops.forEach((st, i) => {
        if (i === 0) return;
        const n = nodeById(s, st.node);
        const slot = (this._slots[n.id] = (this._slots[n.id] || 0) + 1) - 1;
        const ang = -0.6 + slot * 0.75;
        const R = 26 * Math.max(1, ts * 0.9);
        const x = n.x + Math.cos(ang) * R, y = n.y - 8 + Math.sin(ang) * R;
        c.fillStyle = '#1d1a2b';
        c.beginPath(); c.arc(x, y, 8.5 * ts, 0, Math.PI * 2); c.fill();
        c.fillStyle = st.late ? '#8a8098' : col;
        c.beginPath(); c.arc(x, y, 7 * ts, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#1d1a2b';
        c.font = `bold ${10 * ts}px system-ui, sans-serif`;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(String(i), x, y + 0.5);
      });
      c.globalAlpha = 1;
    });
  }

  drawPreview(c, s, pv) {
    const { from, to, ok, label } = pv;
    c.strokeStyle = ok ? 'rgba(255,255,255,0.9)' : 'rgba(255,80,80,0.9)';
    c.lineWidth = 5;
    c.setLineDash([8, 6]);
    c.beginPath(); c.moveTo(from.x, from.y); c.lineTo(to.x, to.y); c.stroke();
    c.setLineDash([]);
    if (label) {
      c.font = 'bold 13px system-ui, sans-serif';
      const w = c.measureText(label).width + 12;
      const x = (from.x + to.x) / 2, y = (from.y + to.y) / 2 - 18;
      c.fillStyle = ok ? 'rgba(29,26,43,0.9)' : 'rgba(120,20,30,0.92)';
      roundRect(c, x - w / 2, y - 10, w, 20, 6); c.fill();
      c.fillStyle = '#fff6dc'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(label, x, y);
    }
  }

  // 走る間：乗り物と浮かぶ文字
  drawAnim(c, s, a) {
    const t = a.t;
    // 軌跡：少し前の場所に色の粒（目で追いやすく）
    a.res.vehicles.forEach((v) => {
      const idx = s.vehicles.findIndex((x) => x.id === v.id);
      const col = VCOLORS[idx % VCOLORS.length];
      for (let k = 6; k >= 1; k--) {
        const q = posAt(s, v, t - k * 0.06);
        const p0 = posAt(s, v, t);
        if (!q || !p0 || (Math.abs(q.x - p0.x) < 1 && Math.abs(q.y - p0.y) < 1)) continue;
        c.globalAlpha = 0.5 * (1 - k / 7);
        c.fillStyle = col;
        c.beginPath(); c.arc(q.x, q.y - 4 - (q.lift || 0) * 0.5, 5 - k * 0.5, 0, Math.PI * 2); c.fill();
      }
      c.globalAlpha = 1;
    });
    this.drawFx(c, a);
    a.res.vehicles.forEach((v) => {
      const idx = s.vehicles.findIndex((x) => x.id === v.id);
      const col = VCOLORS[idx % VCOLORS.length];
      const p = posAt(s, v, t);
      if (!p) return;
      // 影と色の輪
      c.fillStyle = 'rgba(0,0,0,0.3)';
      c.beginPath(); c.ellipse(p.x, p.y + 6, 13, 4, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = col; c.lineWidth = 3;
      c.beginPath(); c.ellipse(p.x, p.y + 6, 14, 5, 0, 0, Math.PI * 2); c.stroke();
      const img = vehicleSprite(v.kind);
      c.save();
      c.translate(p.x, p.y - 10 - (p.lift || 0));
      if (p.rot) c.rotate(p.rot);
      if (p.dx < 0) c.scale(-1, 1);
      const vs = 40 * this.ts;
      c.drawImage(img, -vs / 2, -vs / 2, vs, vs);
      c.restore();
    });
    for (const f of a.floats) {
      const age = (a.now - f.born) / 1000;
      if (age > 1.6) continue;
      c.globalAlpha = Math.max(0, 1 - age / 1.6);
      c.font = `bold ${(f.big ? 16 : 13) * this.ts}px system-ui, sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      const y0 = f.y - 26 - age * 22;
      const tw = c.measureText(f.text).width / 2 + 4;
      const lo = this.toWorld(0, 0), hi = this.toWorld(this.w, this.h);
      const x = Math.min(Math.max(f.x, lo.x + tw), hi.x - tw), y = Math.min(Math.max(y0, lo.y + 14 * this.ts), hi.y - 10);
      c.lineWidth = 4; c.strokeStyle = '#1d1a2b';
      c.strokeText(f.text, x, y);
      c.fillStyle = f.color;
      c.fillText(f.text, x, y);
      c.globalAlpha = 1;
    }
  }
}

// 演出：演目と見せ場の粒（その場で描く。結果には関わらない）
const FX_LIFE = { fireworks: 1.8, butterfly: 2.2, starfall: 2.0, aurora: 2.6, meet: 1.0, loop: 1.2, jump: 1.0, speed: 0.9, cross: 0.7, sky: 0.8, coin: 0.9, final: 3.5 };
const FW = ['#ff5a7a', '#ffd84a', '#5ee0ff', '#8ae04a', '#c88aff', '#ffffff'];
MapView.prototype.drawFx = function (c, a) {
  if (!a.fx) return;
  const now = a.now;
  a.fx = a.fx.filter((f) => (now - f.born) / 1000 < (FX_LIFE[f.kind] || 1));
  for (const f of a.fx) {
    const age = (now - f.born) / 1000, life = FX_LIFE[f.kind] || 1, u = age / life;
    const seed = f.seed;
    const rnd = (i) => { const x = Math.sin(seed * 97.1 + i * 12.9898) * 43758.5453; return x - Math.floor(x); };
    c.save();
    if (f.kind === 'fireworks' || f.kind === 'final') {
      const bursts = f.kind === 'final' ? 6 : 3;
      for (let b = 0; b < bursts; b++) {
        const delay = b * 0.25, g = (age - delay) / 1.2;
        if (g < 0 || g > 1) continue;
        const cx = f.x + (rnd(b) - 0.5) * 70, cy = f.y - 50 - rnd(b + 9) * 40;
        const col = FW[(b + Math.floor(seed)) % FW.length];
        c.globalAlpha = 1 - g;
        for (let i = 0; i < 14; i++) {
          const ang = (i / 14) * Math.PI * 2, r = 6 + g * 34;
          c.fillStyle = i % 2 ? col : '#fff6c8';
          c.fillRect(cx + Math.cos(ang) * r - 2, cy + Math.sin(ang) * r + g * g * 10 - 2, 4, 4);
        }
      }
    } else if (f.kind === 'butterfly') {
      for (let i = 0; i < 7; i++) {
        const x = f.x + (rnd(i) - 0.5) * 60 + Math.sin(age * 3 + i) * 10, y = f.y - 10 - age * 30 - rnd(i + 3) * 20;
        const flap = Math.abs(Math.sin(age * 14 + i)) * 5 + 1;
        c.globalAlpha = 1 - u;
        c.fillStyle = i % 2 ? '#ff8ad8' : '#7fd8ff';
        c.fillRect(x - flap - 1, y - 3, flap, 5); c.fillRect(x + 1, y - 3, flap, 5);
        c.fillStyle = '#3a2a4a'; c.fillRect(x - 0.5, y - 3, 1.5, 6);
      }
    } else if (f.kind === 'starfall') {
      for (let i = 0; i < 9; i++) {
        const d = i * 0.12, g = (age - d) / 0.9;
        if (g < 0 || g > 1) continue;
        const sx = f.x + (rnd(i) - 0.3) * 90, sy = f.y - 110;
        const x = sx - g * 50, y = sy + g * 100;
        c.globalAlpha = 1 - g * 0.6;
        const grd = c.createLinearGradient(x + 18, y - 36, x, y);
        grd.addColorStop(0, 'rgba(255,240,160,0)'); grd.addColorStop(1, '#fff6c8');
        c.strokeStyle = grd; c.lineWidth = 3;
        c.beginPath(); c.moveTo(x + 18, y - 36); c.lineTo(x, y); c.stroke();
        c.fillStyle = '#ffe98a'; c.fillRect(x - 3, y - 3, 6, 6);
      }
    } else if (f.kind === 'aurora') {
      c.globalAlpha = Math.sin(u * Math.PI) * 0.75;
      const cols = ['#5effc8', '#5ee0ff', '#c88aff'];
      for (let b = 0; b < 3; b++) {
        c.strokeStyle = cols[b]; c.lineWidth = 7 - b;
        c.beginPath();
        for (let i = 0; i <= 20; i++) {
          const x = f.x - 70 + i * 7, y = f.y - 60 - b * 12 + Math.sin(i * 0.6 + age * 4 + b) * 8;
          if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
        }
        c.stroke();
      }
    } else if (f.kind === 'coin') {
      for (let i = 0; i < 5; i++) {
        const ang = -Math.PI / 2 + (rnd(i) - 0.5) * 1.8, sp = 30 + rnd(i + 5) * 30;
        const x = f.x + Math.cos(ang) * sp * age * 1.4, y = f.y - 10 + Math.sin(ang) * sp * age * 1.4 + age * age * 60;
        c.globalAlpha = 1 - u;
        c.fillStyle = '#b87a10'; c.fillRect(x - 3.5, y - 3.5, 7, 7);
        c.fillStyle = '#ffd84a'; c.fillRect(x - 2.5, y - 2.5, 5, 5);
      }
    } else {
      // 見せ場：輪が広がる＋きらめき
      const col = f.kind === 'meet' ? '#ff5fa2' : f.kind === 'loop' ? '#c88aff' : f.kind === 'jump' ? '#ffd84a' : f.kind === 'speed' ? '#ff9f1c' : '#7ff0ff';
      c.globalAlpha = 1 - u;
      c.strokeStyle = col; c.lineWidth = 3;
      c.beginPath(); c.arc(f.x, f.y - 8, 8 + u * (f.kind === 'meet' ? 40 : 26), 0, Math.PI * 2); c.stroke();
      const n = f.kind === 'cross' || f.kind === 'sky' ? 3 : 6;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2 + seed, r = 10 + u * 30;
        const x = f.x + Math.cos(ang) * r, y = f.y - 8 + Math.sin(ang) * r;
        c.fillStyle = '#fff';
        c.fillRect(x - 1, y - 4, 2, 8); c.fillRect(x - 4, y - 1, 8, 2);
      }
    }
    c.restore();
  }
};

// その時刻の乗り物の場所
export function posAt(s, v, t) {
  if (t <= 6) { const h = nodeById(s, HOME); return { x: h.x, y: h.y, dx: 1 }; }
  let last = null;
  for (const m of v.moves) {
    if (m.t0 > 18.5) break;
    const a = nodeById(s, m.from), b = nodeById(s, m.to);
    if (t < m.t0) { if (!last) return { x: a.x, y: a.y, dx: b.x - a.x }; return last; }
    if (t <= m.t1) {
      let f = (t - m.t0) / (m.t1 - m.t0);
      let lift = 0, rot = 0;
      if (m.part === 'jump') lift = Math.sin(f * Math.PI) * 26;
      if (m.part === 'loop') {
        // 真ん中で縦に1回まわる
        if (f > 0.35 && f < 0.65) {
          const g = (f - 0.35) / 0.3;
          rot = g * Math.PI * 2 * (b.x >= a.x ? -1 : 1);
          lift = Math.sin(g * Math.PI) * 30;
          f = 0.5;
        } else f = f < 0.5 ? f / 0.7 : 0.5 + (f - 0.65) / 0.35 * 0.5;
      }
      if (m.type === 'sky') lift += 8;
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, dx: b.x - a.x, lift, rot };
    }
    last = { x: b.x, y: b.y, dx: b.x - a.x, lift: 0 };
  }
  return last || (() => { const h = nodeById(s, HOME); return { x: h.x, y: h.y, dx: 1 }; })();
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
function arrow(c, a, b, col, w) {
  const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / d, uy = (b.y - a.y) / d;
  const ax = a.x + ux * 22, ay = a.y + uy * 22, bx = b.x - ux * 26, by = b.y - uy * 26;
  c.strokeStyle = col; c.lineWidth = w; c.setLineDash([6, 5]);
  c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke();
  c.setLineDash([]);
  c.fillStyle = col;
  c.beginPath(); c.moveTo(bx + ux * 8, by + uy * 8); c.lineTo(bx - uy * 7, by + ux * 7); c.lineTo(bx + uy * 7, by - ux * 7); c.closePath(); c.fill();
}
function inPolyXY(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
