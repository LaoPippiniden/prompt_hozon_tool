# Prompt Atelier — 画像生成AIプロンプト管理ツール

画像生成AI向けのプロンプトをブラウザで管理し、必要な要素だけを組み合わせてワンクリックでクリップボードへコピーできる静的Webアプリケーションです。

## 特徴

- **3つの編集領域**: メイン / キャラ / キャラの状態 を独立に編集・保存
- **領域単位のON/OFF**: コピー対象を都度切り替えて、必要な組み合わせだけをコピー
- **フォルダ階層管理**: 領域ごとにフォルダで整理。階層構造可
- **末尾カンマ自動付与**: 既存プロンプトの末尾に追記したい時に便利
- **txtインポート/エクスポート**: バックアップ・端末間移行用
- **ブラウザ内保存**: localStorageに自動保存。サーバ不要
- **インストール不要**: 静的HTML/CSS/JSのみ。GitHub Pagesで公開可

## ファイル構成

```
/
├── index.html       # メインHTML
├── style.css        # スタイル
├── app.js           # アプリケーションロジック
├── storage.js       # ストレージ管理
├── importExport.js  # txt 入出力
└── README.md
```

## 使い方

### ローカルでの動作確認

```bash
# このディレクトリで簡易サーバを起動
python3 -m http.server 8000
```

ブラウザで `http://localhost:8000` を開きます。

> file:// 直接オープンでも動作しますが、Clipboard API はブラウザにより制限される場合があるため、http サーバ経由を推奨します。

### GitHub Pages での公開

1. このディレクトリの内容をリポジトリのルートに配置
2. リポジトリの Settings → Pages → Branch を指定して有効化
3. 発行された URL でアクセス

## 基本操作

| 操作 | 方法 |
|---|---|
| 領域の切替 | 左ペイン上部のタブ (メイン/キャラ/状態) |
| フォルダ作成 | 左ペイン「フォルダ」ボタン |
| 新規保存 | 右ペイン「新規保存」 |
| 上書き保存 | 既存項目を読み込んだ後「上書き保存」 |
| コピー | 右ペイン「コピー」ボタン (Ctrl+Enter) |
| 削除 | ツリー項目右側の ✕、または右ペイン「削除」 |

### キーボードショートカット

- `Ctrl/Cmd + Enter`: 現在の設定でコピー
- `Ctrl/Cmd + S`: 上書き保存(対象未選択時は新規保存)
- `Esc`: モーダルを閉じる

## データ仕様

### 保存場所
ブラウザの `localStorage` に保存されます (キー: `promptAtelier.v1`)。

### txt エクスポート形式
INI 風のシンプルなテキスト形式で、人間が直接読み書きすることも可能です。

```txt
[APP]
version=1.0

[SETTINGS]
confirmOnDelete=true
appendTrailingComma=false

[LIBRARY:character]

[FOLDER]
id=f1
name=アイドルマスター
parentId=

[ITEM]
id=i1
folderId=f1
name=基本衣装
content=blue dress, idol costume, stage lighting
```

content フィールド内の改行は `\n` にエスケープされます。

## ブラウザ要件

モダンブラウザ (Chrome / Firefox / Edge / Safari の現行版)。Clipboard API、localStorage、ES2017+ の機能を使用しています。

## ライセンス

設計書に基づく実装。利用に制限はありません。
