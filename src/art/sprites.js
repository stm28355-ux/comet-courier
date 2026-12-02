// ドット絵の一覧。町は目じるしの建物＋Lv で増える家、乗り物は人が乗った姿（生き物には目）、物には顔なし
import { spriteCanvas, sprite } from './pixel.js';

const INK = '#1d1a2b';

// ---------- 小さな部品 ----------
function house(g, x, y, roof, wall = '#f3e3c3', w = 9) {
  const h = 6;
  g.rect(x, y + 4, x + w - 1, y + 4 + h - 1, wall);
  g.poly([[x - 1, y + 4.5], [x + w / 2, y - 0.5], [x + w + 0.2, y + 4.5]], roof);
  g.rect(x + Math.floor(w / 2) - 1, y + 7, x + Math.floor(w / 2), y + 9, '#7a4b2a');
  g.p(x + 1, y + 6, '#8fd0ff').p(x + w - 2, y + 6, '#8fd0ff');
  g.shade(wall, '#d9c39b');
  g.shade(roof, shadeOf(roof));
}
function shadeOf(c) {
  const n = parseInt(c.slice(1), 16);
  const r = Math.max(0, ((n >> 16) & 255) - 50), gg = Math.max(0, ((n >> 8) & 255) - 50), b = Math.max(0, (n & 255) - 40);
  return '#' + ((r << 16) | (gg << 8) | b).toString(16).padStart(6, '0');
}
function lightOf(c) {
  const n = parseInt(c.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) + 45), gg = Math.min(255, ((n >> 8) & 255) + 45), b = Math.min(255, (n & 255) + 45);
  return '#' + ((r << 16) | (gg << 8) | b).toString(16).padStart(6, '0');
}
function ground(g, c = '#7cbf5a') {
  g.ellipse(15.5, 28, 14, 3.2, c);
  g.shade(c, shadeOf(c));
}
function tree(g, x, y, leaf = '#3f9a4a') {
  g.rect(x, y + 5, x + 1, y + 8, '#7a4b2a');
  g.ellipse(x + 0.5, y + 2.5, 3.2, 3.6, leaf);
  g.light(leaf, lightOf(leaf));
}

// ---------- 町の目じるし（32×32） ----------
const LANDMARK = {
  home(g) {
    ground(g, '#8cc865');
    g.rect(5, 14, 26, 27, '#f6e7c8');
    g.poly([[3, 15], [16, 5], [29, 15]], '#e0773a');
    g.rect(13, 20, 18, 27, '#6b3f22');
    g.rect(7, 18, 10, 21, '#8fd0ff');
    g.rect(21, 18, 24, 21, '#8fd0ff');
    g.rect(8, 23, 11, 24, '#c98b3a');
    g.shade('#f6e7c8', '#dcc59c');
    g.shade('#e0773a', '#a84f22');
    g.light('#e0773a', '#f39a5c');
    // ほうき星の看板
    g.ellipse(16, 4, 3, 3, '#ffd84a');
    g.line(19, 3, 26, 0, '#ffe98a').line(19, 5, 27, 3, '#ffe98a').line(19, 4, 28, 1, '#fff6c8');
    g.p(16, 4, '#fff6c8');
  },
  wheat(g) {
    ground(g, '#d8c05a');
    g.poly([[11, 27], [13, 11], [19, 11], [21, 27]], '#efe2c6');
    g.poly([[11, 12], [16, 6], [21, 12]], '#c45a3a');
    g.rect(15, 21, 17, 27, '#6b3f22');
    g.p(16, 15, '#8fd0ff');
    g.shade('#efe2c6', '#cbb894');
    // 羽根
    g.line(16, 10, 5, 2, '#8a5a32').line(16, 10, 27, 2, '#8a5a32').line(16, 10, 6, 19, '#8a5a32').line(16, 10, 26, 19, '#8a5a32');
    g.poly([[6, 2], [9, 1], [12, 6], [9, 7]], '#f5f0e0').poly([[26, 2], [23, 1], [20, 6], [23, 7]], '#f5f0e0');
    g.poly([[6, 18], [9, 19], [12, 14], [9, 13]], '#f5f0e0').poly([[26, 18], [23, 19], [20, 14], [23, 13]], '#f5f0e0');
    g.ellipse(16, 10, 1.2, 1.2, '#5a3a20');
    for (const x of [4, 7, 25, 28]) { g.line(x, 22, x, 27, '#e8b830'); g.p(x, 21, '#f6d65a'); g.p(x - 1, 23, '#e8b830'); }
  },
  mill(g) {
    ground(g, '#78b8e0');
    g.rect(4, 15, 18, 27, '#efe2c6');
    g.poly([[2, 16], [11, 8], [20, 16]], '#3d7cc4');
    g.rect(9, 21, 12, 27, '#6b3f22');
    g.rect(5, 18, 7, 20, '#8fd0ff');
    g.rect(14, 18, 16, 20, '#8fd0ff');
    g.shade('#efe2c6', '#cbb894');
    g.shade('#3d7cc4', '#28558f');
    g.light('#3d7cc4', '#6aa3e0');
    // 水車
    g.ellipse(23, 21, 7, 7, '#9a6a3a');
    g.ellipse(23, 21, 5, 5, null);
    g.clear(0, 0, 0, 0);
    g.ellipse(23, 21, 4.6, 4.6, '#6fb6e8');
    g.line(23, 14, 23, 28, '#7a4b2a').line(16, 21, 30, 21, '#7a4b2a').line(18, 16, 28, 26, '#7a4b2a').line(18, 26, 28, 16, '#7a4b2a');
    g.ellipse(23, 21, 1.4, 1.4, '#5a3a20');
    g.rect(17, 27, 30, 28, '#4c9ad8');
    g.p(20, 27, '#bfe6ff').p(26, 28, '#bfe6ff');
  },
  forest(g) {
    ground(g, '#5aa64a');
    g.rect(13, 15, 19, 28, '#7a4b2a');
    g.rect(15, 21, 17, 27, '#3a2414');
    g.p(14, 18, '#f6d65a');
    g.shade('#7a4b2a', '#58341c');
    g.ellipse(16, 9, 12, 8, '#3f9a4a');
    g.ellipse(9, 13, 5, 4, '#3f9a4a');
    g.ellipse(23, 13, 5, 4, '#3f9a4a');
    g.shade('#3f9a4a', '#2c7238');
    g.light('#3f9a4a', '#6cc46a');
    g.p(11, 7, '#e85a6a').p(21, 9, '#e85a6a').p(16, 4, '#e85a6a');
    tree(g, 4, 18, '#4fae58');
    tree(g, 27, 18, '#4fae58');
  },
  port(g) {
    ground(g, '#e8d49a');
    g.rect(0, 26, 31, 29, '#4c9ad8');
    g.p(3, 27, '#bfe6ff').p(12, 28, '#bfe6ff').p(27, 27, '#bfe6ff');
    g.poly([[12, 26], [14, 8], [19, 8], [21, 26]], '#f5f0e0');
    for (const y of [11, 17, 23]) g.rect(12, y, 21, y + 2, '#d64a4a');
    g.clear(0, 0, 11, 25); g.clear(22, 0, 31, 25);
    g.poly([[12, 26], [14, 8], [19, 8], [21, 26]], null);
    g.rect(13, 4, 20, 8, '#3a3a52');
    g.rect(14, 5, 19, 7, '#ffe066');
    g.poly([[12, 4], [16.5, 0], [21, 4]], '#d64a4a');
    g.shade('#f5f0e0', '#cfc6b0');
    // 光
    g.line(21, 6, 30, 3, '#fff6a8').line(21, 6, 30, 8, '#fff6a8');
    // 小舟
    g.poly([[2, 24], [10, 24], [8, 26], [4, 26]], '#8a5a32');
    g.line(6, 18, 6, 24, '#5a3a20');
    g.poly([[6, 18], [10, 22], [6, 22]], '#f5f0e0');
  },
  bell(g) {
    ground(g, '#8cc865');
    g.rect(10, 9, 21, 27, '#c9b89a');
    g.rect(12, 12, 19, 18, '#3a2e3e');
    g.poly([[9, 10], [15.5, 2], [22, 10]], '#4a7ab8');
    g.shade('#c9b89a', '#a08e70');
    g.light('#c9b89a', '#e4d6ba');
    g.shade('#4a7ab8', '#2f5488');
    // 鐘
    g.poly([[13, 17], [14, 13], [17, 13], [18, 17]], '#f2c14e');
    g.p(15, 18, '#f2c14e').p(16, 18, '#f2c14e');
    g.light('#f2c14e', '#ffe48a');
    g.rect(14, 21, 17, 27, '#6b3f22');
    house(g, 1, 17, '#d07a4a');
    house(g, 23, 18, '#d07a4a', '#f3e3c3', 8);
  },
  lake(g) {
    ground(g, '#78c8d8');
    g.rect(2, 25, 29, 28, '#4cb0d0');
    g.p(5, 26, '#c4f0ff').p(17, 27, '#c4f0ff').p(25, 26, '#c4f0ff');
    g.rect(6, 13, 25, 23, '#e9dcc0');
    g.poly([[4, 14], [15.5, 6], [27, 14]], '#2f9fb8');
    g.rect(13, 17, 18, 23, '#3a6a80');
    g.rect(8, 16, 10, 18, '#8fd0ff');
    g.rect(21, 16, 23, 18, '#8fd0ff');
    g.shade('#e9dcc0', '#c9b894');
    g.shade('#2f9fb8', '#1f7088');
    g.light('#2f9fb8', '#5cc4d8');
    for (let x = 4; x < 28; x += 3) g.line(x, 23, x, 26, '#8a5a32');
    g.rect(3, 23, 28, 23, '#a8743e');
  },
  flower(g) {
    ground(g, '#9ad46a');
    g.rect(7, 16, 24, 27, '#f8eef0');
    g.ellipse(15.5, 14, 9, 8, '#e07fa6');
    g.rect(6, 15, 25, 16, '#f8eef0');
    g.clear(0, 17, 31, 31);
    g.rect(7, 16, 24, 27, '#f8eef0');
    g.rect(13, 20, 18, 27, '#8a4a6a');
    g.rect(9, 19, 11, 22, '#ffd0e0');
    g.rect(20, 19, 22, 22, '#ffd0e0');
    g.shade('#f8eef0', '#dccad0');
    g.shade('#e07fa6', '#b4577e');
    g.light('#e07fa6', '#f6a8c8');
    g.p(15, 5, '#f2c14e').p(16, 5, '#f2c14e').p(15, 4, '#ffe48a');
    for (const [x, c] of [[2, '#f06a8a'], [5, '#ffd84a'], [26, '#b48cf0'], [29, '#f06a8a']]) { g.line(x, 24, x, 27, '#3f9a4a'); g.ellipse(x, 23, 1.2, 1.2, c); }
  },
  quarry(g) {
    ground(g, '#b8b098');
    g.rect(4, 12, 9, 27, '#a09a92');
    g.rect(12, 6, 18, 27, '#b4ada4');
    g.rect(21, 15, 27, 27, '#9a948c');
    for (const c of ['#a09a92', '#b4ada4', '#9a948c']) { g.shade(c, '#6f6a64'); g.light(c, '#d4cec6'); }
    g.line(12, 12, 18, 12, '#6f6a64').line(4, 18, 9, 18, '#6f6a64').line(21, 21, 27, 21, '#6f6a64');
    // つるはし
    g.line(24, 4, 30, 10, '#7a4b2a');
    g.poly([[21, 5], [24, 2], [28, 3], [25, 5]], '#c8ccd8');
    g.rect(14, 22, 17, 27, '#5a4a3a');
  },
  star(g) {
    ground(g, '#a49ad8');
    g.rect(9, 14, 22, 27, '#d8d0f0');
    g.ellipse(15.5, 12, 8, 7, '#6a58c0');
    g.clear(0, 13, 31, 31);
    g.rect(9, 13, 22, 27, '#d8d0f0');
    g.rect(13, 19, 18, 27, '#4a3a7a');
    g.shade('#d8d0f0', '#b0a6d0');
    g.shade('#6a58c0', '#463890');
    g.light('#6a58c0', '#9484e0');
    // 望遠鏡
    g.line(18, 8, 26, 2, '#e0c060').line(19, 8, 27, 3, '#e0c060').line(18, 9, 26, 3, '#b89040');
    g.p(27, 2, '#fff6a8');
    g.p(3, 4, '#fff6a8').p(6, 9, '#ffe066').p(28, 12, '#fff6a8').p(25, 8, '#ffe066');
  },
  snow(g) {
    ground(g, '#eef4fa');
    g.rect(6, 15, 23, 27, '#b07a4a');
    g.poly([[3, 16], [14.5, 5], [26, 16]], '#f6fbff');
    g.rect(12, 20, 16, 27, '#5a3a20');
    g.rect(18, 18, 21, 21, '#ffe08a');
    g.rect(8, 18, 10, 21, '#ffe08a');
    g.shade('#b07a4a', '#82552e');
    g.shade('#f6fbff', '#c6d6e8');
    g.p(7, 16, '#d6ecff').p(11, 16, '#d6ecff').p(19, 16, '#d6ecff');
    // もみの木
    g.poly([[27, 26], [24, 26], [27.5, 16], [31, 26]], '#2f7a5a');
    g.poly([[25, 20], [27.5, 15], [30, 20]], '#f6fbff');
    g.rect(27, 26, 28, 28, '#5a3a20');
  },
  dragon(g) {
    ground(g, '#c88a5a');
    g.ellipse(15.5, 20, 14, 10, '#8a6a58');
    g.ellipse(15.5, 24, 6, 6, '#2a1a1a');
    g.clear(0, 28, 31, 31);
    g.shade('#8a6a58', '#5e463a');
    g.light('#8a6a58', '#b0907a');
    // 竜の頭の像
    g.poly([[9, 10], [15, 4], [22, 6], [25, 10], [20, 12], [14, 12]], '#d0603e');
    g.poly([[16, 4], [14, 0], [18, 3]], '#f2c14e');
    g.poly([[21, 5], [22, 1], [23, 6]], '#f2c14e');
    g.shade('#d0603e', '#9a3a22');
    g.p(19, 7, '#ffe066').p(20, 7, '#ffe066');
    g.p(24, 10, '#ff9a3a').p(26, 11, '#ffcf5a');
  },
  castle(g) {
    g.ellipse(15.5, 28, 15, 3.5, '#2a1830');
    g.rect(5, 12, 26, 28, '#4a3460');
    g.rect(2, 8, 7, 28, '#3e2a52');
    g.rect(24, 8, 29, 28, '#3e2a52');
    g.rect(12, 4, 19, 28, '#56407a');
    g.poly([[1, 9], [4.5, 1], [8, 9]], '#7a2a4a');
    g.poly([[23, 9], [26.5, 1], [30, 9]], '#7a2a4a');
    g.poly([[11, 5], [15.5, -2], [20, 5]], '#9a2a4a');
    for (const c of ['#4a3460', '#3e2a52', '#56407a']) { g.shade(c, '#2a1c3a'); g.light(c, '#6a5490'); }
    g.rect(13, 20, 18, 28, '#1a0e1e');
    g.poly([[13, 20], [15.5, 17], [18, 20]], '#1a0e1e');
    for (const [x, y] of [[4, 12], [26, 12], [15, 8], [8, 17], [22, 17], [4, 19], [26, 19]]) g.p(x, y, '#ff4a6a');
  },
};

export function townSprite(id) {
  return spriteCanvas('town-' + id, 32, (g) => LANDMARK[id](g), INK);
}
export function townIcon(id, cls = 'ic') {
  return sprite('town-' + id, 32, (g) => LANDMARK[id](g), cls, INK);
}

// Lv で増える家（16×16）
export function houseSprite(roof) {
  return spriteCanvas('house-' + roof, 16, (g) => { house(g, 3, 4, roof); }, INK);
}

// ---------- 乗り物（32×32、右向き） ----------
const VEH = {
  broom(g) {
    // ほうき
    g.line(3, 22, 26, 19, '#8a5a32').line(3, 23, 26, 20, '#6b4426');
    g.poly([[0, 20], [6, 19], [7, 25], [0, 27]], '#e8c060');
    g.line(1, 21, 6, 21, '#c89a40').line(1, 24, 6, 23, '#c89a40');
    // 運び屋（帽子・マント）
    g.poly([[12, 20], [14, 12], [20, 12], [21, 20]], '#3a5aa8');
    g.shade('#3a5aa8', '#28407a');
    g.ellipse(17, 10, 3.2, 3.2, '#ffd8b8');
    g.eye(18, 9, '#1d1a2b', '#ffffff');
    g.p(16, 12, '#f0a090');
    g.poly([[11, 8], [24, 7], [22, 5], [18, 1], [16, 6], [13, 6]], '#5a3a9a');
    g.line(13, 7, 22, 6, '#f2c14e');
    g.rect(14, 11, 15, 14, '#e05a3a');
    // 足と荷物
    g.rect(19, 19, 21, 21, '#5a3a20');
    g.rect(22, 14, 27, 18, '#c98b3a');
    g.line(22, 16, 27, 16, '#8a5a32');
    g.shade('#c98b3a', '#9a6a2a');
  },
  cart(g) {
    // 馬（魔法の白い馬）
    g.ellipse(23, 15, 5, 3.4, '#f4f0ff');
    g.rect(19, 17, 20, 22, '#e0dcf0').rect(25, 17, 26, 22, '#e0dcf0');
    g.poly([[26, 14], [29, 7], [31, 9], [29, 15]], '#f4f0ff');
    g.poly([[27, 8], [26, 5], [28, 6]], '#f4f0ff');
    g.line(25, 8, 25, 14, '#7ab8ff').line(26, 7, 24, 13, '#9ad0ff');
    g.line(18, 13, 16, 19, '#9ad0ff');
    g.shade('#f4f0ff', '#c4c0dc');
    g.eye(29, 9, '#1d1a2b', '#ffffff');
    // 荷車
    g.rect(2, 13, 15, 19, '#a0703c');
    g.rect(3, 8, 7, 12, '#d9a85a').rect(8, 9, 13, 12, '#c98b3a').rect(5, 5, 10, 8, '#e8c070');
    g.line(15, 16, 19, 16, '#6b4426');
    g.shade('#a0703c', '#6f4a24');
    g.light('#a0703c', '#c08a50');
    g.ellipse(6, 21, 3, 3, '#5a3a20');
    g.ellipse(6, 21, 1, 1, '#c8a070');
  },
  carpet(g) {
    // 絨毯
    g.poly([[2, 21], [28, 19], [30, 23], [4, 25]], '#c0457a');
    g.line(4, 22, 28, 20, '#f2c14e').line(5, 24, 29, 22, '#f2c14e');
    g.shade('#c0457a', '#8a2a54');
    for (const x of [1, 30]) { g.p(x, 22, '#f2c14e'); g.p(x, 24, '#f2c14e'); }
    // 乗る人（ターバン）
    g.poly([[11, 20], [12, 12], [19, 12], [20, 20]], '#3aa8a0');
    g.shade('#3aa8a0', '#267a74');
    g.ellipse(15.5, 9, 3.2, 3.2, '#e8b890');
    g.eye(17, 8, '#1d1a2b', '#ffffff');
    g.ellipse(15.5, 6, 4, 2.4, '#f5f0e0');
    g.p(15, 3, '#e05a3a');
    g.rect(21, 15, 26, 19, '#c98b3a');
    g.line(21, 17, 26, 17, '#8a5a32');
    g.p(8, 27, '#ffe48a').p(24, 27, '#ffe48a').p(14, 28, '#fff6c8');
  },
  wyvern(g) {
    // 翼
    g.poly([[9, 14], [14, 2], [19, 4], [17, 14]], '#2f8a5e');
    g.line(14, 2, 12, 13, '#1f6a44').line(17, 3, 15, 13, '#1f6a44');
    g.light('#2f8a5e', '#4fb07e');
    // 体
    g.ellipse(15, 17, 8, 4, '#3c9b6e');
    g.poly([[7, 17], [0, 22], [1, 24], [8, 20]], '#3c9b6e');
    g.poly([[21, 15], [27, 9], [31, 11], [29, 14], [24, 17]], '#3c9b6e');
    g.poly([[27, 9], [26, 6], [29, 8]], '#f2c14e');
    g.shade('#3c9b6e', '#256a48');
    g.light('#3c9b6e', '#5cc08e');
    g.ellipse(15, 19, 5, 1.6, '#e8d890');
    g.eye(28, 10, '#1d1a2b', '#ffe066');
    g.rect(12, 21, 13, 24, '#256a48').rect(18, 21, 19, 24, '#256a48');
    // 乗る人
    g.ellipse(16, 10, 2.2, 2.2, '#ffd8b8');
    g.rect(15, 12, 17, 14, '#3a5aa8');
    g.poly([[14, 9], [18, 9], [16, 6]], '#5a3a9a');
  },
};

export function vehicleSprite(kind) {
  return spriteCanvas('veh-' + kind, 32, (g) => VEH[kind](g), INK);
}
export function vehicleIcon(kind, cls = 'ic') {
  return sprite('veh-' + kind, 32, (g) => VEH[kind](g), cls, INK);
}

// ---------- 道の部品（20×20） ----------
const PART = {
  jump(g) {
    g.poly([[1, 17], [17, 17], [17, 6]], '#c98b3a');
    g.line(4, 16, 16, 8, '#8a5a32');
    g.rect(15, 7, 17, 17, '#8a5a32');
    g.shade('#c98b3a', '#9a6a2a');
    g.light('#c98b3a', '#e8b060');
    g.poly([[7, 3], [8, 1], [9, 3], [11, 3], [9.5, 4.5], [10, 7], [8, 5.5], [6, 7], [6.5, 4.5], [5, 3]], '#ffd84a');
  },
  ring(g) {
    g.ellipse(9.5, 10, 6, 8.5, '#5ee0ff');
    g.ellipse(9.5, 10, 3.4, 6, null);
    g.clear(0, 0, 0, 0);
    for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) {
      const dx = (x - 9.5) / 4.2, dy = (y - 10) / 6.8;
      if (dx * dx + dy * dy < 1) g.p(x, y, null);
    }
    g.light('#5ee0ff', '#d0f8ff');
    g.p(17, 2, '#ffffff').p(2, 17, '#bff4ff');
  },
  loop(g) {
    g.ellipse(9.5, 9, 8, 8, '#e0a040');
    for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) {
      const dx = (x - 9.5) / 5.6, dy = (y - 9) / 5.6;
      if (dx * dx + dy * dy < 1) g.p(x, y, null);
    }
    g.rect(0, 17, 19, 18, '#a0703c');
    g.light('#e0a040', '#ffd27a');
    g.shade('#e0a040', '#a8701e');
  },
};
export function partSprite(id) {
  return spriteCanvas('part-' + id, 20, (g) => PART[id](g), INK);
}
export function partIcon(id, cls = 'ic') {
  return sprite('part-' + id, 20, (g) => PART[id](g), cls, INK);
}

// ---------- 画面のアイコン（16×16） ----------
const ICON = {
  coin(g) { g.ellipse(7.5, 7.5, 6, 6, '#f2c14e'); g.ellipse(7.5, 7.5, 3.5, 3.5, '#e0a838'); g.light('#f2c14e', '#ffe48a'); g.rect(7, 5, 8, 10, '#ffe48a'); },
  mp(g) { g.poly([[7.5, 0], [13, 6], [7.5, 15], [2, 6]], '#4aa8ff'); g.poly([[7.5, 0], [10, 6], [7.5, 15]], '#2a78d8'); g.light('#4aa8ff', '#bfe4ff'); },
  mastery(g) { g.ellipse(7.5, 8, 6.5, 6.5, '#8a5ad8'); g.light('#8a5ad8', '#b896f0'); g.poly([[7.5, 3], [9, 6.5], [12, 7], [9.8, 9], [10.5, 12.5], [7.5, 10.8], [4.5, 12.5], [5.2, 9], [3, 7], [6, 6.5]], '#ffe066'); },
  fan(g) { g.ellipse(4.5, 5.5, 3.5, 3.5, '#f0608a'); g.ellipse(10.5, 5.5, 3.5, 3.5, '#f0608a'); g.poly([[1, 6], [14, 6], [7.5, 14]], '#f0608a'); g.light('#f0608a', '#ff9ab8'); },
  eye(g) { g.ellipse(7.5, 7.5, 7, 4.5, '#f5f0ff'); g.ellipse(7.5, 7.5, 3, 3, '#6a58c0'); g.ellipse(7.5, 7.5, 1.2, 1.2, '#1d1a2b'); g.p(6, 6, '#ffffff'); },
  box(g) { g.rect(2, 4, 13, 13, '#c98b3a'); g.rect(7, 4, 8, 13, '#f2dca0'); g.shade('#c98b3a', '#9a6a2a'); g.light('#c98b3a', '#e8b060'); },
  fragile(g) { g.poly([[5, 1], [10, 1], [10, 4], [13, 8], [12, 14], [3, 14], [2, 8], [5, 4]], '#7fe0e8'); g.light('#7fe0e8', '#e0fcff'); g.shade('#7fe0e8', '#3fa8b8'); g.rect(7, 6, 8, 9, '#e0405a'); g.rect(7, 11, 8, 12, '#e0405a'); },
  big(g) { g.rect(0, 3, 15, 14, '#a0703c'); g.line(0, 3, 15, 14, '#6f4a24'); g.line(0, 14, 15, 3, '#6f4a24'); g.rect(0, 3, 15, 4, '#c08a50'); g.shade('#a0703c', '#6f4a24'); },
  final(g) { g.rect(1, 4, 14, 13, '#2a1c3a'); g.line(1, 4, 7.5, 9, '#56407a'); g.line(14, 4, 7.5, 9, '#56407a'); g.ellipse(7.5, 9, 2, 2, '#e0405a'); g.p(7, 8, '#ff8aa0'); },
  star(g) { g.poly([[7.5, 0], [9.5, 5], [15, 5.5], [10.8, 9], [12.2, 14.5], [7.5, 11.5], [2.8, 14.5], [4.2, 9], [0, 5.5], [5.5, 5]], '#ffd84a'); g.light('#ffd84a', '#fff4b0'); g.shade('#ffd84a', '#e0a020'); },
  clock(g) { g.ellipse(7.5, 7.5, 6.5, 6.5, '#f5f0e0'); g.line(7.5, 7.5, 7.5, 3, '#1d1a2b'); g.line(7.5, 7.5, 10.5, 9, '#1d1a2b'); g.shade('#f5f0e0', '#cfc6b0'); },
  meal(g) { g.ellipse(7.5, 9, 7, 4.5, '#f5f0e0'); g.rect(0, 5, 15, 8, null); g.ellipse(7.5, 8, 6, 2, '#e8a040'); g.rect(1, 9, 14, 11, '#e06a4a'); g.shade('#e06a4a', '#a8442a'); g.line(5, 1, 4, 4, '#ffffff'); g.line(9, 0, 10, 4, '#ffffff'); },
  sign(g) { g.rect(2, 2, 13, 9, '#c98b3a'); g.rect(4, 4, 11, 7, '#f2dca0'); g.rect(7, 10, 8, 15, '#7a4b2a'); g.shade('#c98b3a', '#8a5a32'); },
  mic(g) { g.ellipse(7.5, 4.5, 3.5, 4, '#c8ccd8'); g.light('#c8ccd8', '#ffffff'); g.rect(7, 9, 8, 14, '#5a5a6a'); g.rect(4, 14, 11, 15, '#5a5a6a'); g.p(3, 2, '#ff4a6a').p(12, 2, '#ff4a6a'); },
  key(g) { g.ellipse(4.5, 5, 3.5, 3.5, '#f2c14e'); g.ellipse(4.5, 5, 1.2, 1.2, null); g.rect(7, 4, 15, 5, '#f2c14e'); g.rect(12, 6, 13, 8, '#f2c14e'); g.rect(14, 6, 15, 9, '#f2c14e'); g.light('#f2c14e', '#ffe48a'); },
  stone(g) { g.rect(0, 3, 15, 13, '#a8a29a'); g.line(0, 8, 15, 8, '#6f6a64'); g.line(5, 3, 5, 8, '#6f6a64'); g.line(11, 3, 11, 8, '#6f6a64'); g.line(8, 8, 8, 13, '#6f6a64'); g.light('#a8a29a', '#d4cec6'); },
  butterfly(g) { g.ellipse(4, 5, 3.5, 4, '#9a8aff'); g.ellipse(11, 5, 3.5, 4, '#9a8aff'); g.ellipse(4.5, 11, 2.5, 3, '#c0b4ff'); g.ellipse(10.5, 11, 2.5, 3, '#c0b4ff'); g.rect(7, 3, 8, 13, '#3a2e5a'); g.light('#9a8aff', '#e8e0ff'); },
  starfall(g) { for (const [x, y] of [[3, 3], [10, 1], [12, 9], [5, 11]]) { g.line(x - 3, y - 3, x, y, '#bfe4ff'); g.ellipse(x, y, 1.5, 1.5, '#ffe066'); } },
  aurora(g) { g.path([[0, 6], [5, 3], [10, 7], [15, 3]], 1.4, '#5ef0b0'); g.path([[0, 11], [5, 8], [10, 12], [15, 8]], 1.4, '#b48cff'); g.p(3, 14, '#ffffff').p(12, 14, '#ffffff'); },
  sky(g) { g.ellipse(4, 9, 3.5, 3, '#ffffff'); g.ellipse(9, 7, 4.5, 4, '#ffffff'); g.ellipse(12, 10, 3, 2.5, '#ffffff'); g.shade('#ffffff', '#c8dcf0'); g.rect(0, 13, 15, 14, '#5ee0ff'); },
  reg(g) { g.rect(1, 2, 14, 14, '#f5f0e0'); g.rect(1, 2, 14, 5, '#e05a3a'); g.path([[4, 10], [7, 7], [11, 8], [11, 11], [7, 12]], 0.6, '#3a8a5a'); g.shade('#f5f0e0', '#cfc6b0'); },
  tune(g) { g.path([[2, 13], [10, 5]], 1.2, '#c8ccd8'); g.ellipse(11.5, 3.5, 3.2, 3.2, '#c8ccd8'); g.ellipse(12.5, 2.5, 1.2, 1.2, null); g.light('#c8ccd8', '#ffffff'); },
  town(g) { house(g, 3, 3, '#e0773a'); },
  eyecam(g) { g.ellipse(7.5, 7.5, 6.5, 6.5, '#6a58c0'); g.ellipse(7.5, 7.5, 4, 4, '#bfe4ff'); g.ellipse(7.5, 7.5, 1.8, 1.8, '#1d1a2b'); g.p(6, 5, '#ffffff'); g.light('#6a58c0', '#9484e0'); },
  map(g) { g.poly([[0, 3], [5, 1], [10, 3], [15, 1], [15, 13], [10, 15], [5, 13], [0, 15]], '#e8d49a'); g.line(5, 1, 5, 13, '#b8a470'); g.line(10, 3, 10, 15, '#b8a470'); g.p(3, 7, '#e05a3a').p(12, 9, '#e05a3a'); },
  book(g) { g.rect(1, 2, 14, 14, '#3a6ac0'); g.rect(3, 3, 13, 13, '#f5f0e0'); g.rect(1, 2, 2, 14, '#28407a'); g.line(5, 6, 11, 6, '#9a8e7a'); g.line(5, 9, 11, 9, '#9a8e7a'); },
  gear(g) { g.ellipse(7.5, 7.5, 6, 6, '#a8a29a'); for (const [x, y] of [[7, 0], [7, 14], [0, 7], [14, 7]]) g.rect(x, y, x + 1, y + 1, '#a8a29a'); g.ellipse(7.5, 7.5, 2, 2, '#4a4458'); g.light('#a8a29a', '#d4cec6'); },
};
export function icon(id, cls = 'ic') {
  return sprite('icon-' + id, 16, (g) => ICON[id](g), cls, INK);
}
export function iconCanvas(id) {
  return spriteCanvas('icon-' + id, 16, (g) => ICON[id](g), INK);
}

// 研究のアイコン（研究ごと）
export function researchIcon(r, cls = 'ic') {
  const map = { meal: 'meal', sign: 'sign', eye: 'eyecam', mic: 'mic', key: 'key', stone: 'stone', butterfly: 'butterfly', starfall: 'starfall', aurora: 'aurora', sky: 'sky', reg: 'reg', tune: 'tune', town: 'town' };
  if (['jump', 'ring', 'loop'].includes(r.icon)) return partIcon(r.icon, cls);
  if (['cart', 'carpet', 'wyvern'].includes(r.icon)) return vehicleIcon(r.icon, cls);
  if (r.icon === 'vehicle') return vehicleIcon('broom', cls);
  if (r.icon === 'castle') return townIcon('castle', cls);
  return icon(map[r.icon] || 'star', cls);
}
