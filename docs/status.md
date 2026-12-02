# 今の状況（引き継ぎ用）

AI だけで作る回。人の確かめはない。毎時の予約 `solo-game3-hourly` が `_solo-run/run.md` の錠を見て、止まっていたらここから続ける。

## 今どこ

- 工程3（試作の画面 0.1.0）の途中。中身の計算（src/core）・ボット（src/bots）・テスト 13本は済。
- 画面（index.html・style.css・src/ui/*・src/art/*）を書いたところ。まだ一度も動かしていない。

## 次にやること

1. 画面を動かして、こわれている所を直す（console のエラー・配置・絵の見え方）。
2. `npm test` を通して 0.1.0 をコミット・push。Pages で開けるか確かめる。
3. 下請け（Agent、effort xhigh）に確かめてもらう → 直す。
4. 工程4〜8 は docs/plan.md の表の通り。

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
