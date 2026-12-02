// 中身の表：乗り物・道・部品・演目・荷物・研究。数字はボットで測って決める（docs/decisions.md）

export const DAY_START = 6; // 日の出
export const DAY_END = 18; // 日の入り
export const STOP_HOURS = 0.5; // 寄るだけ
export const SHOW_HOURS = 1; // 演目のぶん足す
export const START_MP = 12;

// 乗り物：speed＝1時間に進む地図の単位、cap＝積める数、mp＝走らせる日ごとの MP、price＝増やすお金（1台目）
export const VEHICLES = {
  broom: { id: 'broom', name: 'ほうき', speed: 62, cap: 1, mp: 1, price: 40, color: '#f2a93b' },
  cart: { id: 'cart', name: '荷馬車', speed: 44, cap: 4, mp: 2, price: 150, color: '#a0703c' },
  carpet: { id: 'carpet', name: '魔法の絨毯', speed: 98, cap: 2, mp: 3, price: 800, color: '#c0457a', max: 3 },
  wyvern: { id: 'wyvern', name: '飛竜', speed: 135, cap: 3, mp: 5, price: 4000, color: '#3c9b6e', max: 2 },
};
export const VEHICLE_ORDER = ['broom', 'cart', 'carpet', 'wyvern'];
export const MAX_VEHICLES = 6;

// 道：rate＝50単位ごとの MP、speed＝速さの倍率
export const ROADS = {
  dirt: { id: 'dirt', name: '土の道', rate: 1, speed: 1.0, ground: true },
  stone: { id: 'stone', name: '石畳', rate: 2, speed: 1.6, ground: true },
  sky: { id: 'sky', name: '空の道', rate: 3, speed: 1.9, ground: false },
};
export const ROAD_UNIT = 50;
export const BRIDGE_MP = 3;

// 部品：道に1つ
export const PARTS = {
  jump: { id: 'jump', name: 'ジャンプ台', mp: 3, hype: 6 },
  ring: { id: 'ring', name: '加速の輪', mp: 4, hype: 0, speed: 1.5 },
  loop: { id: 'loop', name: 'ループ', mp: 4, hype: 15, hours: 0.3 },
};

// 演目：mp、習熟（×★）、最大MP（その町でその演目が初めてのときだけ）、見せ場の点（×★）
export const SHOWS = {
  fireworks: { id: 'fireworks', name: '花火', mp: 2, mastery: 1, maxMp: 1, hype: 2 },
  butterfly: { id: 'butterfly', name: '光の蝶', mp: 4, mastery: 3, maxMp: 1, hype: 4 },
  starfall: { id: 'starfall', name: '星降り', mp: 7, mastery: 6, maxMp: 1, hype: 7 },
  aurora: { id: 'aurora', name: 'オーロラ', mp: 12, mastery: 12, maxMp: 2, hype: 12 },
};
export const SHOW_ORDER = ['fireworks', 'butterfly', 'starfall', 'aurora'];

// 荷物の種類
export const KINDS = {
  normal: { id: 'normal', name: 'ふつう', size: 1, mult: 1 },
  fragile: { id: 'fragile', name: '壊れ物', size: 1, mult: 2 },
  big: { id: 'big', name: '大荷物', size: 2, mult: 2.5 },
  final: { id: 'final', name: '最後の届け物', size: 1, mult: 0 },
};

// 見せ場の点
export const HYPE = {
  cross: 2, // 交差をくぐる
  meet: 10, // すれ違い
  speed: 4, // 最高速度（＋長さ/60）
  sky: 2, // 空の道を走る
};
export const SPEED_LINE = 140; // この速さ以上で
export const SPEED_LEN = 100; // この長さ以上の道
export const MEET_HOURS = 0.2; // 同じ交差をこの時間差以内で通るとすれ違い

// 町のにぎわい → Lv
export const LEVEL_AT = [0, 4, 12, 28, 55];
export const MAX_LEVEL = 5;
export const MAIL_PER_LEVEL = 4; // 定期便の手紙（Lv ごと）

// 配信
export const FAN_LATE_DAY = 90; // この日の後は、魔王城が開いていなくてもファンの増え方が日ごとに半分
export const FAN_RATE = 0.1; // 見せ場の点×倍率 のうち、ファンになる割合
export const VIEWER_DIV = 400; // お金の倍率 ＝ 1 ＋ 視聴者 ÷ 400

// 研究。tree: money / mastery。levels: 段ごとの値段と効果。req: 先に要る研究
export const RESEARCH = [
  // お金の研究
  { id: 'meal', tree: 'money', name: '食事', icon: 'meal', kind: 'repeat',
    names: ['パンとスープ', '焼き魚の定食', 'きのこ鍋', '星屑のパイ', '雲の綿菓子', '竜のステーキ', '月光のフルコース', '女神の朝ごはん', '星座の宴', '王様のごちそう'],
    costs: [30, 80, 180, 400, 800, 1500, 2800, 5000, 9000, 16000], effect: { maxMp: 2 }, desc: '最大MP ＋2' },
  { id: 'town1', tree: 'money', name: '森の町と港町', icon: 'town', costs: [80], effect: { open: ['forest', 'port'] }, desc: '町を2つ開く' },
  { id: 'town2', tree: 'money', name: '川向こうの町', icon: 'town', costs: [400], req: ['town1'], effect: { open: ['bell', 'lake', 'flower'] }, desc: '鐘の町・湖畔の町・花の都を開く' },
  { id: 'town3', tree: 'money', name: '石切りの里と星見の塔', icon: 'town', costs: [2500], req: ['town2'], effect: { open: ['quarry', 'star'] }, desc: '町を2つ開く' },
  { id: 'town4', tree: 'money', name: '山の向こうの町', icon: 'town', costs: [12000], req: ['town3'], effect: { open: ['snow', 'dragon'] }, desc: '雪の峠・竜の谷を開く' },
  { id: 'vehicle', tree: 'money', name: '乗り物を増やす', icon: 'vehicle', kind: 'buy', desc: '乗り物を1台増やす（6台まで）' },
  { id: 'sign', tree: 'money', name: '看板', icon: 'sign', costs: [120, 800, 5000], effect: { reward: 0.25 }, desc: '荷物の報酬 ＋25%' },
  { id: 'eye', tree: 'money', name: '空の目（配信）', icon: 'eye', costs: [500], req: ['town1'], effect: { broadcast: true }, desc: '配信が始まる。視聴者が多いほどお金が増える' },
  { id: 'mic', tree: 'money', name: '実況席', icon: 'mic', costs: [1500, 6000, 20000], req: ['eye'], effect: { cam: 0.5 }, desc: '見せ場の点 ×1.5 → ×2 → ×2.5' },
  { id: 'key', tree: 'money', name: '魔王城の門の鍵', icon: 'key', costs: [100000], req: ['town4'], effect: { key: true }, desc: '魔王城への道に要る（もう1つは習熟の研究）' },
  // 習熟の研究
  { id: 'stone', tree: 'mastery', name: '石畳', icon: 'stone', costs: [16], effect: { road: 'stone' }, desc: '速い道（×1.6）。土の道を石畳にもできる' },
  { id: 'jump', tree: 'mastery', name: 'ジャンプ台', icon: 'jump', costs: [12], effect: { part: 'jump' }, desc: '道で跳ぶ見せ場。壊れ物は通れない' },
  { id: 'cart', tree: 'mastery', name: '荷馬車', icon: 'cart', costs: [10], effect: { vehicle: 'cart' }, desc: '遅いが4つ積める' },
  { id: 'butterfly', tree: 'mastery', name: '光の蝶', icon: 'butterfly', costs: [12], effect: { show: 'butterfly' }, desc: '演目。最大MP ＋1' },
  { id: 'ring', tree: 'mastery', name: '加速の輪', icon: 'ring', costs: [44], req: ['stone'], effect: { part: 'ring' }, desc: 'その道の速さ ×1.5' },
  { id: 'carpet', tree: 'mastery', name: '魔法の絨毯', icon: 'carpet', costs: [56], req: ['cart'], effect: { vehicle: 'carpet' }, desc: '速くて2つ積める' },
  { id: 'starfall', tree: 'mastery', name: '星降り', icon: 'starfall', costs: [60], req: ['butterfly'], effect: { show: 'starfall' }, desc: '演目。大きい' },
  { id: 'sky', tree: 'mastery', name: '空の道', icon: 'sky', costs: [80], req: ['stone'], effect: { road: 'sky' }, desc: '湖と山の上を通る、いちばん速い道' },
  { id: 'loop', tree: 'mastery', name: 'ループ', icon: 'loop', costs: [36], req: ['jump'], reqFlag: 'broadcast', effect: { part: 'loop' }, desc: '縦に1回まわる。大きな見せ場' },
  { id: 'reg', tree: 'mastery', name: '定期便', icon: 'reg', costs: [40, 140, 360], effect: { regular: 1 }, desc: '順路を毎日そのまま走らせる枠 ＋1' },
  { id: 'wyvern', tree: 'mastery', name: '飛竜', icon: 'wyvern', costs: [220], req: ['carpet'], effect: { vehicle: 'wyvern' }, desc: 'とても速い。3つ積める' },
  { id: 'aurora', tree: 'mastery', name: 'オーロラ', icon: 'aurora', costs: [180], req: ['starfall'], effect: { show: 'aurora' }, desc: '演目。いちばん大きい' },
  { id: 'tune', tree: 'mastery', name: '乗り物の手入れ', icon: 'tune', kind: 'repeat', costs: [50, 100, 200, 350, 550, 800, 1100, 1500], effect: { speed: 0.05 }, desc: 'すべての乗り物の速さ ＋5%' },
  { id: 'castleroad', tree: 'mastery', name: '魔王城への道', icon: 'castle', costs: [360], req: ['sky'], effect: { castle: true }, desc: '闇の谷に空の道を引ける（門の鍵も要る）' },
];
// 値段の倍率：通しの時間を 2〜4時間に合わせる（ボットで測った。docs/decisions.md）
export const COST_SCALE = { money: 1.5, mastery: 1.3 };
const nice = (n) => { const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(n)) - 1)); return Math.round(n / p) * p; };
for (const r of RESEARCH) if (r.costs) r.costs = r.costs.map((c) => nice(c * COST_SCALE[r.tree]));
export const RESEARCH_BY_ID = Object.fromEntries(RESEARCH.map((r) => [r.id, r]));

// 乗り物を増やす値段：その種類の price × (1 + 0.6 × 今の台数)
// 手入れのぶん速くなる
export const vehicleSpeed = (state, kind) => VEHICLES[kind].speed * (1 + 0.05 * (state.research.tune || 0));

export const vehiclePrice = (kind, owned) => Math.round(VEHICLES[kind].price * (1 + 0.6 * owned));
