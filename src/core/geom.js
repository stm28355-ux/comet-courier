// 形の計算（純粋な関数）
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// 線分 p1-p2 と q1-q2 の交点。端を含まない（端どうしの接しは交差としない）。{x,y,s,t} か null
export function segX(p1, p2, q1, q2, eps = 1e-6) {
  const rx = p2.x - p1.x, ry = p2.y - p1.y;
  const sx = q2.x - q1.x, sy = q2.y - q1.y;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const qpx = q1.x - p1.x, qpy = q1.y - p1.y;
  const s = (qpx * sy - qpy * sx) / den;
  const t = (qpx * ry - qpy * rx) / den;
  if (s <= eps || s >= 1 - eps || t <= eps || t >= 1 - eps) return null;
  return { x: p1.x + rx * s, y: p1.y + ry * s, s, t };
}

// 点が多角形の中か
export function inPoly(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt.y) !== (yj > pt.y) && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// 線分が多角形に入るか（辺と交わる、または端が中）
export function segHitsPoly(a, b, poly) {
  if (inPoly(a, poly) || inPoly(b, poly)) return true;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const p = { x: poly[j][0], y: poly[j][1] }, q = { x: poly[i][0], y: poly[i][1] };
    if (segX(a, b, p, q, 0)) return true;
  }
  // 途中の点も見る（多角形を貫くとき）
  for (let k = 1; k < 8; k++) {
    const f = k / 8;
    if (inPoly({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }, poly)) return true;
  }
  return false;
}

// 折れ線と線分の交わる回数
export function segCrossLine(a, b, line) {
  let n = 0;
  for (let i = 1; i < line.length; i++) {
    const p = { x: line[i - 1][0], y: line[i - 1][1] }, q = { x: line[i][0], y: line[i][1] };
    if (segX(a, b, p, q, 0)) n++;
  }
  return n;
}

// 点と線分の距離
export function pointSegDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const L = dx * dx + dy * dy;
  let t = L ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / L : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}
