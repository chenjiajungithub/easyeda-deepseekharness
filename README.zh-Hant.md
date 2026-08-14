---

### **繁体中文版 (README.zh-Hant.md)**

```markdown
[简体中文](./README.md) | [English](./README.en.md) | [繁體中文](#) | [日本語](./README.ja.md) | [Русский](./README.ru.md)

# ai助手（deepseek-harness）

嘉立創EDA專業版（EasyEDA Pro）擴充：在 EDA 內接入 **DeepSeek Harness**，用自然語言驅動原理圖 / PCB 設計。
用戶輸入（如"搜尋 NE555 晶片並放到原理圖中間"）
│
▼
擴充面板（聊天介面）──WS──► 本地閘道（內嵌 DeepSeek Harness agent）
│ 工具呼叫（搜尋/放置/網路標識…）
▼
嘉立創EDA（經 API Gateway 橋接執行 eda.* API）

text

## 功能特性

- **自然語言操作 EDA**：讓 AI 搜尋器件、放置器件、加入電源/地網路標識、查看工程狀態
- **按工程選擇**：面板顯示目前操作的 EDA 工程，可下拉切換其他工程
- **檔案上傳**：支援上傳 txt / json / pdf 等檔案（PDF 自動提取文字），AI 可直接閱讀資料手冊內容
- **按規範放置**：內建原理圖設計規範（器件落在頁框內、電源上地在下、座標毫米制等）
- **會話持久化**：關閉面板再打開，歷史訊息與上下文自動恢復

---

## 一、前置依賴安裝

在安裝本擴充之前，需要先準備好以下環境：

### 1. Node.js（≥ 20）

DeepSeek Harness 與本地閘道均基於 Node.js 運行。

- 下載安裝：[https://nodejs.org/](https://nodejs.org/)（LTS 版本即可）
- 安裝完成後在命令列驗證：`node -v` 能輸出版本號

### 2. DeepSeek Harness（dsh）

本地閘道內嵌的 AI 引擎來自 DeepSeek Harness。

- 官方倉庫：[https://github.com/deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)
- 按官方文件安裝 `dsh` 命令列工具
- 安裝後**至少啟動一次**（如 `dsh web`），讓它在 `$DSH_HOME`（Windows 預設 `C:\Users\<你的使用者名稱>\.dsh`）下完成初始化、安裝所需的 `@deepseek-ai/dsh-*` 元件包
- 本擴充的閘道會自動從 `$DSH_HOME\profiles\node_modules` 載入這些元件；若你的 `$DSH_HOME` 不是預設位置，啟動閘道前設定環境變數 `DSH_HOME` 指向它即可

### 3. 設定 DeepSeek API Key

AI 對話需要呼叫 DeepSeek 大模型 API，需要有效憑證：

- 在 DeepSeek 開放平台申請 API Key（`sk-...`）
- 在 DeepSeek Harness 的設定中填寫（`$DSH_HOME\.credentials.yaml`，或執行 `dsh web` 後在設定頁設定模型憑證）
- 設定完成後，可用 `dsh web` 隨便發起一次對話驗證憑證是否有效

### 4. 嘉立創EDA專業版

- 下載安裝：[https://pro.lceda.cn/](https://pro.lceda.cn/)（版本 ≥ 3.2.0）

### 5. 需要取得的元件

| 元件 | 取得方式 | 作用 |
|---|---|---|
| **easyeda-deepseekharness**（本擴充） | **嘉立創官方擴充廣場**中搜尋取得 | AI 助手聊天面板 + 本地閘道對接 |
| **run-api-gateway**（API Gateway） | 嘉立創官方擴充廣場 | 在 EDA 內建立 WebSocket 橋接，讓外部程式執行 `eda.*` API |
| **easyeda-api Skill**（推薦） | 見下方安裝命令 | 提供 Bridge Server、EasyEDA API 文件、呼叫約定，以及 AI 與 EDA 之間的完整工作流程 |

> ⚠️ **提示**：**run-api-gateway 擴充需要配合 `easyeda-api` Skill 一起使用**。
>
> 推薦安裝命令（安裝到 OpenCode 的全域 Skill 目錄）：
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
> **用途**：該 Skill 提供 Bridge Server、EasyEDA API 文件、呼叫約定，以及 AI 與 EDA 之間的完整工作流程。

---

## 二、嘉立創 EDA 設定

### 開啟「外部交互權限」

擴充透過 `eda.sys_WebSocket` 與本地服務通訊，需要 EDA 允許擴充進行外部網路互動：

1. 開啟嘉立創EDA專業版
2. 進入「設定」→「擴充」相關頁面（不同版本選單位置略有差異，可搜尋"擴充"或"外部互動"）
3. 為 **run-api-gateway** 與本擴充開啟**外部交互權限**
4. 若找不到該選項，請查閱 EDA 官方擴充文件，或確認你的 EDA 版本支援擴充外部互動

> 提示：API Gateway（run-api-gateway）擴充載入後會自動連接本機橋接服務；本擴充面板右上角的 **Bridge** 狀態點會顯示橋接是否連通。

---

## 三、安裝步驟（擴充廣場方式）

1. **安裝 Node.js ≥ 20**，命令列驗證 `node -v`
2. **安裝 DeepSeek Harness（dsh）**，啟動一次完成初始化；設定 DeepSeek API Key 並驗證可對話
3. 開啟**嘉立創官方擴充廣場**，取得並安裝：
   - **easyeda-deepseekharness**（本擴充）
   - **run-api-gateway**（API Gateway）
4. （推薦）安裝 **easyeda-api Skill**（命令見上文第一節第 5 項）
5. 在嘉立創EDA中開啟擴充「外部交互權限」（見第二節）
6. **啟動本地閘道**（AI 引擎所在，保持視窗執行）：

   ```powershell
   node gateway/src/index.mjs
出現 [gateway] boot ok. ws://127.0.0.1:49620 即成功。

提示：閘道是 DeepSeek Harness 的本地執行元件，依賴第一節第 2 項安裝的 Harness 環境；
需在擴充原始碼根目錄下執行上述命令（原始碼取得見「四、從原始碼安裝」）。
若使用原始碼包，雙擊 gateway\start.bat 亦可一鍵啟動。

在 EDA 選單列找到 「AI 助手」→「開啟 AI 助手...」，開啟聊天面板即可使用

四、從原始碼安裝（可選，本地建構）
需要自行取得原始碼（git clone 或下載原始碼包）的開發者，按以下步驟操作；擴充廣場已發佈時可直接使用第 6 步建構產物或跳過本節。

取得擴充原始碼，進入專案根目錄執行：

powershell
npm install
安裝閘道依賴（PDF 解析等）。同時產生閘道組合設定：

powershell
node gateway/scripts/gen-cordis.mjs
啟動本地閘道（保持視窗執行，關閉視窗即停止）：

powershell
# 方式一：雙擊執行
gateway\start.bat

# 方式二：命令列
node gateway/src/index.mjs
出現 [gateway] boot ok. ws://127.0.0.1:49620 即成功。

建構擴充包（若使用擴充廣場發佈版可跳過）：

powershell
npm run build
產物在 build/dist/easyeda-deepseekharness_v1.0.0.eext

在 EDA 中安裝擴充：

安裝 run-api-gateway 擴充（擴充廣場取得）

安裝 easyeda-deepseekharness_v1.0.0.eext（EDA → 設定 → 擴充 → 從本地安裝）

開啟擴充「外部交互權限」（見第二節），即可使用

五、使用方法
啟動
每次使用前確保：本地閘道已啟動（gateway\start.bat）、EDA 已開啟且 API Gateway 擴充已連線

開啟面板後，右上角兩個狀態點應為綠色：

Harness: 已連線（DeepSeek Harness 閘道）

Bridge: 已連線（EDA 橋接）

主要功能
功能	說明
對話	在輸入框輸入指令，按下 Enter 傳送；「停止」按鈕可中止目前生成
工程選擇	工程條（📁 目前工程名 ▾）下拉切換操作的 EDA 工程
檔案上傳	點擊 📎 上傳 txt / pdf / json 等檔案，AI 自動閱讀
EDA 操作	AI 可呼叫工具完成器件搜尋、放置、電源/地標識、查看工程狀態
典型範例
搜尋 NE555 晶片，列出型號和封裝

把 C2690480 放到原理圖 (150, 105)mm

給 U1 的 VCC 加入電源標識，GND 接地

上傳器件資料手冊 PDF，說：根據這份手冊，搜尋合適的晶片並放到原理圖

六、常見問題
1. 面板顯示「未連線」/ Harness 狀態為紅色
閘道未啟動：在擴充原始碼根目錄執行 node gateway/src/index.mjs（或雙擊 gateway\start.bat），看到 [gateway] boot ok 字樣

閘道啟動報錯：確認 DeepSeek Harness 已安裝且初始化過（$DSH_HOME\profiles\node_modules 存在）、DSH_HOME 環境變數正確

面板會自動掃描 49620-49629 連接埠尋找閘道，無需手動指定

2. Bridge 狀態為紅色 / EDA 操作失敗提示"未找到 easyeda-bridge"
確認 EDA 內已安裝並載入 run-api-gateway 擴充

確認已安裝 easyeda-api Skill（見第一節第 5 項）

確認已在 EDA 設定中開啟外部交互權限

重啟 EDA 讓擴充重新連線

3. 傳送訊息後無回應
確認 DeepSeek API Key 已設定且有效（可先用 dsh web 驗證）

點「停止」後重試；查看閘道視窗是否有報錯日誌

4. 搜尋器件報錯或結果為空
確認 EDA 已開啟並處於原理圖頁面

搜尋關鍵字換更通用的型號（如 555 而不是 NE555）

5. PDF 上傳後 AI 說無法讀取
僅支援帶文字層的 PDF；掃描版/圖片型 PDF 需先 OCR 或轉成文字

專案結構
text
├─ extension.json          擴充清單（名稱/版本/選單）
├─ src/index.ts            擴充進入點（開啟面板）
├─ iframe/index.html       AI 助手聊天面板
├─ gateway/                本地閘道（內嵌 DeepSeek Harness agent）
│  ├─ src/index.mjs        閘道主程式（WS 服務 + agent + EDA 工具）
│  ├─ cordis.yml           閘道組合設定（由 gen-cordis.mjs 生成）
│  ├─ start.bat            一鍵啟動腳本
│  └─ scripts/             設定生成與測試腳本
└─ build/dist/*.eext       建構產物（EDA 安裝用）
開源網址
https://github.com/chenjiajungithub/easyeda-deepseekharness

授權條款
Apache-2.0