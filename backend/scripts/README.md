# フロアの配信先の切替と復旧

[配信構成](../middlewares/README.md)の `ISEEETL_UI_ROOT` を設定し、backend で実行する。対象フロアと版を照合した設定ファイルを公開領域の外に用意し、現行ファイルのコピーと SHA-256 を保存する。

```fish
node scripts/activate-editions.js next.json initial
node scripts/activate-editions.js next.json $current_sha256
node scripts/activate-editions.js approved.json $current_sha256 --change-stable
```

上から初回、最新版だけの更新、合意済みの安定版または個別指定の変更。成功時は新しい設定の SHA-256 を出力する。並行実行、確認時点との不一致、版やファイルの検証失敗時は適用を中止する。異常終了でロックが残った場合は実行中の操作と設定を点検してから復旧する。

切り戻す場合は、現在の SHA-256 と復旧先の設定を渡す。別のフロアに新しい変更があれば保持する。配布済みの版は残す。DB全体を巻き戻さず、更新後の投稿や返信を照合する。

初回導入で旧サーバーに戻す場合は、既に開いたタブが追加のファイルを読めるよう、次のコマンドで対象版の静的資産を未使用の絶対パスへ書き出す。

```fish
node scripts/export-edition-assets.js $new_directory s1 l1 l2
```

完了した出力だけを監査し、復旧用の単一版の `DIST_PATH/__ui` に配置する。旧サーバーでは再訪時に従来の画面になる。版別配信に対応したサーバー同士なら旧資産を保持し、対応表を戻す。
