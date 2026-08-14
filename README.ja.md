---

### **日文版 (README.ja.md)**

```markdown
[简体中文](./README.md) | [English](./README.en.md) | [繁體中文](./README.zh-Hant.md) | [日本語](#) | [Русский](./README.ru.md)

# AIアシスタント（deepseek-harness）

嘉立創EDAプロフェッショナル版（EasyEDA Pro）拡張機能：EDAに **DeepSeek Harness** を統合し、自然言語で回路図 / PCB 設計をドライブします。
ユーザー入力（例：「NE555 チップを検索して回路図の中央に配置」）
│
▼
拡張パネル（チャットインターフェース）──WS──► ローカルゲートウェイ（DeepSeek Harness エージェントを内蔵）
│ ツール呼び出し（検索/配置/ネットラベル…）
▼
嘉立創EDA（API Gateway ブリッジ経由で eda.* API を実行）

text

## 機能

- **自然言語による EDA 操作**：AI に部品検索、配置、電源/グランドネットラベルの追加、プロジェクト状況の確認を実行させる
- **プロジェクト選択**：パネルに現在操作中の EDA プロジェクトを表示し、ドロップダウンで他のプロジェクトに切り替え可能
- **ファイルアップロード**：txt / json / pdf などのファイルをアップロード可能（PDF はテキストを自動抽出）、AI がデータシートの内容を直接読取可能
- **設計ルール準拠**：回路図設計基準を内蔵（部品をページ枠内に配置、電源は上・グランドは下、座標はミリメートル単位など）
- **セッション永続化**：パネルを閉じて再度開いても、履歴とコンテキストが自動復元

---

## I. 前提条件

この拡張機能をインストールする前に、以下の環境を準備してください：

### 1. Node.js（≥ 20）

DeepSeek Harness とローカルゲートウェイはどちらも Node.js 上で動作します。

- ダウンロードとインストール：[https://nodejs.org/](https://nodejs.org/)（LTS バージョンで可）
- インストール後、コマンドラインで `node -v` を実行しバージョンが表示されることを確認

### 2. DeepSeek Harness（dsh）

ローカルゲートウェイに組み込まれている AI エンジンは DeepSeek Harness に由来します。

- 公式リポジトリ：[https://github.com/deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)
- 公式ドキュメントに従って `dsh` CLI ツールをインストール
- インストール後、**少なくとも一度は実行**（例：`dsh web`）して `$DSH_HOME`（Windows デフォルト：`C:\Users\<ユーザー名>\.dsh`）で初期化を完了し、必要な `@deepseek-ai/dsh-*` パッケージをインストール
- 本拡張機能のゲートウェイは `$DSH_HOME\profiles\node_modules` からこれらのコンポーネントを自動ロードします。`$DSH_HOME` がデフォルト以外の場所にある場合は、ゲートウェイ起動前に環境変数 `DSH_HOME` でその場所を指定してください

### 3. DeepSeek API Key の設定

AI 会話には DeepSeek LLM API の呼び出しが必要で、有効な認証情報が必要です：

- DeepSeek オープンプラットフォームで API Key（`sk-...`）を申請
- DeepSeek Harness の設定（`$DSH_HOME\.credentials.yaml`、または `dsh web` 実行後の設定ページ）で入力
- 設定後、`dsh web` でテスト会話を実行し認証情報が有効であることを確認

### 4. 嘉立創EDAプロフェッショナル版（EasyEDA Pro）

- ダウンロードとインストール：[https://pro.lceda.cn/](https://pro.lceda.cn/)（バージョン ≥ 3.2.0）

### 5. 必要なコンポーネント

| コンポーネント | 入手方法 | 目的 |
|---|---|---|
| **easyeda-deepseekharness**（本拡張機能） | **嘉立創公式拡張マーケットプレイス**で検索 | AI アシスタントチャットパネル + ローカルゲートウェイ連携 |
| **run-api-gateway**（API Gateway） | 嘉立創公式拡張マーケットプレイス | EDA 内に WebSocket ブリッジを確立し、外部プログラムが `eda.*` API を実行できるようにする |
| **easyeda-api Skill**（推奨） | 下記インストールコマンド参照 | Bridge Server、EasyEDA API ドキュメント、呼び出し規約、および AI と EDA 間の完全なワークフローを提供 |

> ⚠️ **注意**：**run-api-gateway** 拡張機能は `easyeda-api` Skill と併用する必要があります。
>
> 推奨インストールコマンド（OpenCode のグローバル Skill ディレクトリにインストール）：
>
> **Windows PowerShell：**
> ```powershell
> npx clawhub@latest install easyeda-api --workdir "$HOME/.config/opencode" --dir skills
> ```
>
> **Windows cmd：**
> ```cmd
> npx clawhub@latest install easyeda-api --workdir "%USERPROFILE%\.config\opencode" --dir skills
> ```
>
> **macOS / Linux：**
> ```bash
> npx clawhub@latest install easyeda-api --workdir "$HOME/.config/opencode" --dir skills
> ```
>
> **目的**：この Skill は Bridge Server、EasyEDA API ドキュメント、呼び出し規約、および AI と EDA 間の完全なワークフローを提供します。

---

## II. 嘉立創 EDA の設定

### 「外部連携権限」を有効にする

拡張機能は `eda.sys_WebSocket` を介してローカルサービスと通信するため、EDA で拡張機能による外部ネットワーク連携を許可する必要があります：

1. 嘉立創EDAプロフェッショナル版を開く
2. 「設定」→「拡張機能」関連ページへ（バージョンによってメニュー位置が若干異なる場合があります。「拡張機能」や「外部連携」で検索してください）
3. **run-api-gateway** と本拡張機能に対して**外部連携権限**を有効にする
4. オプションが見つからない場合は、EDA 公式拡張機能ドキュメントを参照するか、お使いの EDA バージョンが拡張機能の外部連携をサポートしていることを確認してください

> ヒント：API Gateway（run-api-gateway）拡張機能はロード後に自動的にローカルブリッジサービスに接続します。本拡張機能パネルの右上隅にある **Bridge** ステータスインジケーターでブリッジ接続状況を確認できます。

---

## III. インストール手順（拡張マーケットプレイス経由）

1. **Node.js ≥ 20 をインストール**し、コマンドラインで `node -v` を確認
2. **DeepSeek Harness（dsh）をインストール**し、一度実行して初期化を完了。DeepSeek API Key を設定し、会話ができることを確認
3. **嘉立創公式拡張マーケットプレイス**を開き、以下を入手してインストール：
   - **easyeda-deepseekharness**（本拡張機能）
   - **run-api-gateway**（API Gateway）
4. （推奨）**easyeda-api Skill** をインストール（コマンドは上記 I-5 を参照）
5. 嘉立創EDAで拡張機能の「外部連携権限」を有効にする（II を参照）
6. **ローカルゲートウェイを起動**（AI エンジン、ウィンドウは実行したままにします）：

   ```powershell
   node gateway/src/index.mjs
[gateway] boot ok. ws://127.0.0.1:49620 と表示されれば成功です。

ヒント：ゲートウェイは DeepSeek Harness のローカル実行コンポーネントであり、I-2 でインストールした Harness 環境に依存します。
上記コマンドは拡張機能のソースルートディレクトリで実行する必要があります（ソースの取得方法は「IV. ソースからのインストール」を参照）。
ソースパッケージを使用する場合は、gateway\start.bat をダブルクリックしてワンクリック起動することもできます。

EDA メニューバーで 「AI アシスタント」→「AI アシスタントを開く...」 を見つけ、チャットパネルを開いて使用を開始します。

IV. ソースからのインストール（オプション、ローカルビルド）
ソースコードを自身で取得（git clone またはソースパッケージのダウンロード）する開発者は、以下の手順に従ってください。拡張機能がマーケットプレイスに公開されている場合は、ステップ 6 のビルド成果物を直接使用するか、このセクションをスキップしてください。

拡張機能のソースコードを取得し、プロジェクトルートに移動して実行：

powershell
npm install
ゲートウェイの依存関係（PDF 解析など）をインストールします。同時にゲートウェイの合成設定を生成します：

powershell
node gateway/scripts/gen-cordis.mjs
ローカルゲートウェイを起動（ウィンドウを実行したままにします。閉じると停止します）：

powershell
# 方法1：ダブルクリックで実行
gateway\start.bat

# 方法2：コマンドライン
node gateway/src/index.mjs
[gateway] boot ok. ws://127.0.0.1:49620 と表示されれば成功です。

拡張機能パッケージをビルド（マーケットプレイスリリースを使用する場合はスキップ可）：

powershell
npm run build
成果物は build/dist/easyeda-deepseekharness_v1.0.0.eext に出力されます。

EDA に拡張機能をインストール：

run-api-gateway 拡張機能をインストール（マーケットプレイスから取得）

easyeda-deepseekharness_v1.0.0.eext をインストール（EDA → 設定 → 拡張機能 → ローカルからインストール）

「外部連携権限」を有効にし（II を参照）、使用を開始します。

V. 使用方法
起動
使用前に以下を確認：ローカルゲートウェイが起動している（gateway\start.bat）、EDA が開いている、API Gateway 拡張機能が接続されている

パネルを開いた後、右上隅の 2 つのステータスインジケーターが緑色であることを確認：

Harness: 接続済み（DeepSeek Harness ゲートウェイ）

Bridge: 接続済み（EDA ブリッジ）

主な機能
機能	説明
チャット	入力ボックスに指示を入力し Enter で送信。「停止」ボタンで現在の生成を中止可能
プロジェクト選択	プロジェクトバー（📁 現在のプロジェクト名 ▾）ドロップダウンで操作する EDA プロジェクトを切り替え
ファイルアップロード	📎 をクリックして txt / pdf / json などのファイルをアップロード。AI が自動的に読み取り
EDA 操作	AI がツールを呼び出して部品検索、配置、電源/グランドラベルの追加、プロジェクト状況の確認を実行
典型的な例
NE555 チップを検索し、型番とパッケージをリストアップ

C2690480 を回路図の (150, 105)mm に配置

U1 の VCC に電源ラベルを追加し、GND を接地

部品データシート PDF をアップロードし、次のように指示：このデータシートに基づいて、適切なチップを検索し回路図に配置

VI. よくある質問（FAQ）
1. パネルに「未接続」と表示される / Harness ステータスが赤色
ゲートウェイが起動していない：拡張機能ソースルートで node gateway/src/index.mjs を実行（または gateway\start.bat をダブルクリック）、[gateway] boot ok が表示されることを確認

ゲートウェイ起動エラー：DeepSeek Harness がインストールされ初期化されていること（$DSH_HOME\profiles\node_modules が存在すること）と DSH_HOME 環境変数が正しいことを確認

パネルは自動的にポート 49620-49629 をスキャンしてゲートウェイを探すため、手動指定は不要

2. Bridge ステータスが赤色 / EDA 操作が失敗し「easyeda-bridge が見つかりません」と表示
EDA 内に run-api-gateway 拡張機能がインストールされロードされていることを確認

easyeda-api Skill がインストールされていることを確認（I-5 参照）

EDA 設定で外部連携権限が有効になっていることを確認

EDA を再起動して拡張機能を再接続させる

3. メッセージ送信後に応答がない
DeepSeek API Key が設定され有効であることを確認（先に dsh web でテスト可能）

「停止」をクリックして再試行。ゲートウェイウィンドウにエラーログがないか確認

4. 部品検索でエラーが発生するか結果が空
EDA が開いており回路図ページにあることを確認

より一般的な検索キーワードを試す（例：NE555 ではなく 555）

5. PDF アップロード後に AI が読み取れないと言う
テキストレイヤーを含む PDF のみサポート。スキャン/画像ベースの PDF は事前に OCR またはテキスト変換が必要

プロジェクト構造
text
├─ extension.json          拡張機能マニフェスト（名前/バージョン/メニュー）
├─ src/index.ts            拡張機能エントリポイント（パネルを開く）
├─ iframe/index.html       AI アシスタントチャットパネル
├─ gateway/                ローカルゲートウェイ（DeepSeek Harness エージェントを内蔵）
│  ├─ src/index.mjs        ゲートウェイメインプログラム（WS サービス + エージェント + EDA ツール）
│  ├─ cordis.yml           ゲートウェイ合成設定（gen-cordis.mjs が生成）
│  ├─ start.bat            ワンクリック起動スクリプト
│  └─ scripts/             設定生成とテストスクリプト
└─ build/dist/*.eext       ビルド成果物（EDA インストール用）
オープンソース URL
https://github.com/chenjiajungithub/easyeda-deepseekharness

ライセンス
Apache-2.0