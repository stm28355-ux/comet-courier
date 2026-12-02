// 地図（1000×640）。町・地形。座標は地図の単位（道の長さもこの単位）
export const WORLD = { w: 1000, h: 640 };

// tier：開く値段の段。0 は始めから開いている
export const TOWNS = [
  { id: 'home', name: '本店', short: '本店', x: 140, y: 330, tier: -1, color: '#f2c14e' },
  { id: 'wheat', name: '麦畑の村', short: '麦畑', x: 285, y: 195, tier: 0, color: '#e9b949' },
  { id: 'mill', name: '水車の町', short: '水車', x: 265, y: 465, tier: 0, color: '#5fa8d3' },
  { id: 'forest', name: '森の町', short: '森', x: 75, y: 120, tier: 1, color: '#4f9d5d' },
  { id: 'port', name: '港町', short: '港', x: 95, y: 560, tier: 1, color: '#3f7cc4' },
  { id: 'bell', name: '鐘の町', short: '鐘', x: 505, y: 105, tier: 2, color: '#d9a13b' },
  { id: 'lake', name: '湖畔の町', short: '湖畔', x: 515, y: 325, tier: 2, color: '#59b7c9' },
  { id: 'flower', name: '花の都', short: '花', x: 470, y: 565, tier: 2, color: '#e07fa6' },
  { id: 'quarry', name: '石切りの里', short: '石切り', x: 675, y: 185, tier: 3, color: '#9a8f86' },
  { id: 'star', name: '星見の塔', short: '星見', x: 700, y: 565, tier: 3, color: '#8a6fd1' },
  { id: 'snow', name: '雪の峠', short: '雪', x: 885, y: 120, tier: 4, color: '#c9dcee' },
  { id: 'dragon', name: '竜の谷', short: '竜', x: 875, y: 385, tier: 4, color: '#d0603e' },
  { id: 'castle', name: '魔王城', short: '魔王城', x: 932, y: 578, tier: 9, color: '#6b3d8f' },
];
export const TOWN = Object.fromEntries(TOWNS.map((t) => [t.id, t]));
export const HOME = 'home';
export const CASTLE = 'castle';

// 川：折れ線。土・石の道が横切ると橋の MP が要る
export const RIVER = [
  [358, -10], [380, 110], [364, 240], [396, 360], [374, 480], [402, 650],
];

// 通れない地形（土・石の道）。多角形
const ellipse = (cx, cy, rx, ry, n = 18) =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry)];
  });

export const LAKE = ellipse(612, 440, 78, 56);
export const MOUNTAINS = [
  [752, -10], [822, -10], [832, 120], [816, 250], [802, 380], [792, 472], [762, 486], [744, 380], [734, 250], [740, 120],
];
// 闇の谷：魔王城のまわり。「魔王城への道」のあとだけ空の道で越えられる
export const CHASM = ellipse(932, 578, 92, 74, 20);

export const BLOCKERS = [
  { id: 'lake', name: '湖', poly: LAKE, sky: true },
  { id: 'mountain', name: '山', poly: MOUNTAINS, sky: true },
  { id: 'chasm', name: '闇の谷', poly: CHASM, sky: false },
];
