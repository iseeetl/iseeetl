# Frontend scripts

`pdf-assets.cjs`はVite開発サーバーとビルドにPDF.jsのCMap・標準フォント・WASMとライセンスを同梱する。Vite設定から自動実行し、外部CDNは使わない。[仕様と試験](../../docs/spec/frontend/native-media-picker.md)。

## フロア別の本番ビルド

frontend で公開対象のタグとコミットを指定し、版ごとに未使用の番号を割り当てる。

```fish
npm run build:production -- --release-tag $tag --release-commit $commit --edition l1
npm run build:production -- --release-tag $tag --release-commit $commit --edition s1
```

最新版は l、安定版は s の後ろに1〜8桁の正整数を付ける。出力先は `dist-editions/<版番号>`。同じ番号を再利用せず、各版のファイルと SHA-256 付きのマニフェストを一緒に保管する。配信先のオリジンは全版で同一とする。版指定を省略すると通常のビルドを行う。

[配信設定](../../backend/middlewares/README.md)と[タブごとの移動処理](../src/features/README.md)も参照。
