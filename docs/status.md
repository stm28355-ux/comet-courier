# 今の状況（引き継ぎ用）

AI だけで作る回。人の確かめはない。毎時の予約 `solo-game3-hourly` が `_solo-run/run.md` の錠を見て、止まっていたらここから続ける。

## 今どこ（12/02 21:30）

- 0.3.0 を公開済み。1回目の確かめ（docs/review-0.1.0.md の26件）は直した（0.2.0）。game-ui の採点の直し（0.3.0、結果は scratchpad の ui-score.md）。
- ふり返り docs/retrospective.md の下書きを書いた（最後の確かめの件数と 1.0.0 の時刻を入れる）。
- 最後の確かめ（xhigh）を頼んだ。報告は docs/review-0.3.0.md に書かれる。

## 次にやること

1. docs/review-0.3.0.md を読んで直す（なければ Agent effort xhigh でもう一度。写真3枚まで）。
2. 1.0.0：src/version.js・package.json・README の版、タグ v1.0.0、ふり返りの数字を埋める。
3. メモリの ai-solo-game-challenge と route-logistics-memo に3回目の結果を足す。予約 solo-game3-hourly を止める（run.md の作業中を「いいえ」、状況に「完成」）。

## 写真の撮り方

- 内蔵ブラウザの画面は小さいので、実寸は画面なしの Chrome で撮る。
- 中継：`node ~/.claude/skills/game-ui/serve-measure.mjs 5299 --target http://localhost:5211 --specs <scratchpad>/specs`（ゲームは `node tools/serve.mjs 5211`）
- specs/shot.html はゲームを iframe で開き、クエリで場面を作る：`s=plan&days=25&plan&bot=flashy`・`s=run&...&ms=2500`（VT=3000）・`s=night&...&nt=money`・`s=dlg&d=help`・`s=end&bot=flashy`。
- 撮る：`chrome.exe --headless=new --disable-gpu --user-data-dir=<prof> --hide-scrollbars --window-size=W,H --virtual-time-budget=8000 --screenshot=<png> http://localhost:5299/__ui/spec/shot.html?...` を `| grep written` でつなぐ（つながないと待たずに終わる）。幅 375 は Chrome の最小幅で正しく撮れないので、スマホは内蔵ブラウザの mobile で見る。
- 前の会話の scratchpad に shot.sh と specs/shot.html がある：C:/Users/stmpr/AppData/Local/Temp/claude/b4d196715bde3d9e/5275a520-f2cb-4a5c-8b27-369c1dec84b9/scratchpad

## 使える量

- 5時間枠が早く減る（下請け xhigh が重い）。週の上限 90% を超えない。写真と大きなファイルの読みは少なめに。

## 毎回の決まり

- 「変えないこと」「入れないこと」は docs/plan.md の写しの通り。変えない。
- AI が決めたことは docs/decisions.md に1行ずつ足す。
- 版を上げるたびに src/version.js・package.json・README を合わせる。
- 釣り合いは `node tools/runsim.mjs --bot near|flashy --seeds 3` で測る。目安：最後の届け物まで 2〜4時間、派手な道の方が点が高い。
- 画面の確かめは 1366・1024・375 の幅。文字を読まなくても分かるか（色と形）。
- コミットのたびに `_solo-run/run.md` の「最後の更新」を今の時刻にする。

## 確かめ方

- `npm test`（node --test）
- `node tools/serve.mjs 5211` → http://localhost:5211/
- 公開：https://stm28355-ux.github.io/comet-courier/

## 毎回読む物

- docs/plan.md（工程と遅くともの時刻）
- docs/decisions.md
- このファイル
