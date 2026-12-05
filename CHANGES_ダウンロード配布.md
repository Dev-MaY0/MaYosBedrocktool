# ダウンロード配布（download.m-ayosaba.com）

まよ鯖のアドオン・マップなどを配るページ。投稿は **m-ayosaba.com/setup/** の「📦 ダウンロード配布」から（管理者だけ）。

## やること（Cloudflare・1 回だけ）
1. いつもどおり GitHub に上げてデプロイ
2. Workers & Pages →「mayosbedrocktool」→「設定」→「ドメインとルート」→「追加」→「カスタムドメイン」で **`download.m-ayosaba.com`** を追加
3. 数分でひらけます（それまでは `tool.m-ayosaba.com/_dl/` でも同じページを見られます）

## 投稿のしかた（/setup/）
- 種類・名前・バージョン・ひとこと・対応バージョン・説明（https:// はリンクになる）・サムネ・ファイルを入れて「投稿する」
- ファイルは 1MB ずつに分けて送ります（とちゅうで止まっても「更新する」でファイルだけ送りなおせます）。90MB まで
- 使えるファイル: .mcaddon・.mcpack・.mcworld・.mctemplate・.zip・.7z・画像・.pdf・.txt
- 編集・公開 / 下書き・おすすめ・消す ができます。ダウンロード数も見られます
- サイトに出るのは「ファイルが入っていて、公開」のものだけ

## ページ
- 背景は、もらった画像をぼかして使っています（`public/_dl/img/bg.webp`）
- さがす・種類でしぼる・くわしく（`?id=〜` で共有できる）・リンクをコピー

## ファイル
| ファイル | 中身 |
|---|---|
| `src/downloads.js` | 保存（設定の部屋 "__config__"。作品と同じ場所）・チェック・ファイルの部品・ダウンロード |
| `src/index.js` | `/api/downloads`・`/api/downloads/img/<ID>`・`/api/downloads/file/<ID>/<名前>`・`/api/admin/downloads`（`/chunk`）、download.m-ayosaba.com のトップ |
| `src/guild.js` | 設定の部屋の中の `/dl/〜` |
| `wrangler.toml` | `DL_HOST = "download.m-ayosaba.com"` |
| `public/_dl/` | ダウンロードのページ |
| `public/_admin/setup/index.html` | 「📦 ダウンロード配布」の投稿フォーム |

## 注意
- ファイルは Durable Object（SQLite）に保存します。無料プランだと保存できる量に上限があるので、大きなファイルをたくさん置くときは Cloudflare の使用量を見てください
- VPS 版（vps-server.sh）には入れていません
