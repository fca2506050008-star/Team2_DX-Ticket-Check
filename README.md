# ゴール
- イベントのチケット確認をDX化する。

# 起動とメール送信の設定

メール送信にはResendを利用します。APIキーをブラウザーへ公開しないよう、Node.jsサーバーから送信します。

1. Resendでアカウントを作成し、送信元として使うドメインを認証します。
2. ResendのAPIキーを発行します。
3. Node.js 18以降を用意し、以下を設定して起動します。

```sh
RESEND_API_KEY=re_... EMAIL_FROM="ライブチケット <tickets@example.com>" npm start
```

`EMAIL_FROM`にはResendで認証済みのドメインを使ってください。Windows PowerShellでは、起動前に `$env:RESEND_API_KEY` と `$env:EMAIL_FROM` を設定します。

ブラウザーで `http://localhost:3000` を開き、チケット発行フォームに入力したメールアドレス宛にQRコード付きメールを送信します。メール送信にはインターネット接続が必要です。

# メンバー
- PO 吉田悠人
- SM 藤澤幸太郎
- 大坪暖佳
- 山口温大
