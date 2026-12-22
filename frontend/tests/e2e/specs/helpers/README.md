# タイムラインの操作を確認するE2Eテスト

[専用環境の準備と実行手順](../../../../../docs/testing/e2e-testing.md)に従い、coreプロファイルで次のファイルを個別に指定する。パスは `frontend/tests/e2e/specs/flows/` からの相対パス。

- `timeline/filter.e2e.js` では投稿時のタグ設定を含む5組のラジオボタンを名前で確認し、各組の見出しを検査する。
- `timeline/reaction.e2e.js` では自分が付けた「いいね」1件を解除する。`timeline-helpers.js` の `toggleReactionByExisting(browser, text)` は本文で投稿を選ぶ。
- `roles/role-story-post-reply-supplement-reaction.e2e.js` では、投稿や返信などの表示を待ってから `toggleReactionByXpath(browser, xpath, reactionName, label)` に対象を一意に選ぶXPath、リアクション名、操作の説明を渡す。投稿と返信の削除は対象の「その他」から行う。

`timelineAccount(mail, password)` はE2E環境から受け取ったテスト用アカウントをログイン関数に渡す。

解除するボタンは読み上げ名、押下状態、表示件数で確認する。装飾画像は代替テキストが空で、読み上げ対象から除外されていることも検査する。
