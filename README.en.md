[简体中文](./README.md) | [English](#) | [繁體中文](./README.zh-Hant.md) | [日本語](./README.ja.md) | [Русский](./README.ru.md)

# ai-assistant (deepseek-harness)

EasyEDA Pro Extension: Integrate **DeepSeek Harness** into EDA, driving schematic / PCB design with natural language.
User input (e.g., "Search for NE555 chip and place it in the center of the schematic")
│
▼
Extension Panel (Chat Interface) ──WS──► Local Gateway (Embedded DeepSeek Harness agent)
│ Tool Calls (search/place/net labels…)
▼
EasyEDA Pro (executes eda.* API via API Gateway bridge)

text

## Features

- **Natural Language EDA Operations**: Let AI search for components, place components, add power/ground net labels, and view project status
- **Project Selection**: Panel displays the currently active EDA project; dropdown allows switching to other projects
- **File Upload**: Supports uploading txt / json / pdf files (PDF text extracted automatically), AI can directly read datasheet contents
- **Design Rule Compliance**: Built-in schematic design standards (components within page frame, power on top and ground on bottom, millimeter coordinate system, etc.)
- **Session Persistence**: Close and reopen the panel; chat history and context are automatically restored

---

## I. Prerequisites

Before installing this extension, ensure the following environments are ready:

### 1. Node.js (≥ 20)

DeepSeek Harness and the local gateway both run on Node.js.

- Download and install: [https://nodejs.org/](https://nodejs.org/) (LTS version is fine)
- Verify installation in terminal: `node -v` should output the version number

### 2. DeepSeek Harness (dsh)

The AI engine embedded in the local gateway comes from DeepSeek Harness.

- Official repository: [https://github.com/deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)
- Follow the official documentation to install the `dsh` CLI tool
- After installation, **run it at least once** (e.g., `dsh web`) to let it initialize under `$DSH_HOME` (Windows default: `C:\Users\<YourUsername>\.dsh`) and install required `@deepseek-ai/dsh-*` packages
- The extension's gateway will automatically load these components from `$DSH_HOME\profiles\node_modules`; if your `$DSH_HOME` is not at the default location, set the environment variable `DSH_HOME` to point to it before starting the gateway

### 3. Configure DeepSeek API Key

AI conversations require calling the DeepSeek LLM API, which needs valid credentials:

- Apply for an API Key (`sk-...`) from the DeepSeek Open Platform
- Fill it in DeepSeek Harness configuration (`$DSH_HOME\.credentials.yaml`, or configure model credentials in the settings page after running `dsh web`)
- After configuration, start a test conversation via `dsh web` to verify the credentials work

### 4. EasyEDA Pro

- Download and install: [https://pro.lceda.cn/](https://pro.lceda.cn/) (version ≥ 3.2.0)

### 5. Required Components

| Component | How to Get | Purpose |
|---|---|---|
| **easyeda-deepseekharness** (this extension) | Search in the **Official EasyEDA Extension Marketplace** | AI Assistant chat panel + local gateway integration |
| **run-api-gateway** (API Gateway) | Official EasyEDA Extension Marketplace | Establish a WebSocket bridge inside EDA, allowing external programs to execute `eda.*` APIs |
| **easyeda-api Skill** (recommended) | See installation commands below | Provides Bridge Server, EasyEDA API documentation, calling conventions, and the complete workflow between AI and EDA |

> ⚠️ **Note**: The **run-api-gateway** extension must be used together with the `easyeda-api` Skill.
>
> Recommended installation command (installs to OpenCode's global Skill directory):
>
> **Windows PowerShell:**
> ```powershell
> npx clawhub@latest install easyeda-api --workdir "$HOME/.config/opencode" --dir skills
> ```
>
> **Windows cmd:**
> ```cmd
> npx clawhub@latest install easyeda-api --workdir "%USERPROFILE%\.config\opencode" --dir skills
> ```
>
> **macOS / Linux:**
> ```bash
> npx clawhub@latest install easyeda-api --workdir "$HOME/.config/opencode" --dir skills
> ```
>
> **Purpose**: This Skill provides the Bridge Server, EasyEDA API documentation, calling conventions, and the complete workflow between AI and EDA.

---

## II. EasyEDA Settings

### Enable "External Interaction Permission"

The extension communicates with the local service via `eda.sys_WebSocket`, requiring EDA to allow external network interaction for extensions:

1. Open EasyEDA Pro
2. Go to "Settings" → "Extensions" related page (menu location may vary by version; search for "Extensions" or "External Interaction")
3. Enable **External Interaction Permission** for both **run-api-gateway** and this extension
4. If the option is not found, refer to EDA's official extension documentation or verify your EDA version supports external interaction for extensions

> Tip: The API Gateway (run-api-gateway) extension will automatically connect to the local bridge service after loading; the **Bridge** status indicator in the top-right corner of this extension's panel shows whether the bridge is connected.

---

## III. Installation Steps (via Extension Marketplace)

1. **Install Node.js ≥ 20** and verify with `node -v` in the terminal
2. **Install DeepSeek Harness (dsh)**, run it once to complete initialization; configure DeepSeek API Key and verify conversations work
3. Open the **Official EasyEDA Extension Marketplace**, get and install:
   - **easyeda-deepseekharness** (this extension)
   - **run-api-gateway** (API Gateway)
4. (Recommended) Install the **easyeda-api Skill** (see commands in Section I, Item 5)
5. Enable "External Interaction Permission" in EasyEDA (see Section II)
6. **Start the local gateway** (the AI engine, keep the window running):

   ```powershell
   node gateway/src/index.mjs
Success is indicated by: [gateway] boot ok. ws://127.0.0.1:49620

Tip: The gateway is a local runtime component of DeepSeek Harness and depends on the Harness environment installed in Section I, Item 2;
The above command must be executed in the extension source root directory (see "IV. Installing from Source" for source acquisition).
If using the source package, double-click gateway\start.bat for one-click startup.

In the EDA menu bar, find "AI Assistant" → "Open AI Assistant..." to open the chat panel and start using it.

IV. Installing from Source (Optional, Local Build)
Developers who need to obtain the source code themselves (git clone or download source package) should follow the steps below; if the extension is already published in the Marketplace, you can directly use the build artifact from Step 6 or skip this section.

Get the extension source code, navigate to the project root and run:

powershell
npm install
Installs gateway dependencies (PDF parsing, etc.). Also generates the gateway composition config:

powershell
node gateway/scripts/gen-cordis.mjs
Start the local gateway (keep the window running; closing it stops the service):

powershell
# Option 1: Double-click to run
gateway\start.bat

# Option 2: Command line
node gateway/src/index.mjs
Success is indicated by: [gateway] boot ok. ws://127.0.0.1:49620

Build the extension package (skip if using the Marketplace release):

powershell
npm run build
The output is at build/dist/easyeda-deepseekharness_v1.0.0.eext

Install the extension in EDA:

Install the run-api-gateway extension (from the Marketplace)

Install easyeda-deepseekharness_v1.0.0.eext (EDA → Settings → Extensions → Install from local)

Enable "External Interaction Permission" (see Section II) and start using it.

V. Usage
Startup
Before each use, ensure: the local gateway is running (gateway\start.bat), EDA is open, and the API Gateway extension is connected

After opening the panel, the two status indicators in the top-right corner should be green:

Harness: Connected (DeepSeek Harness gateway)

Bridge: Connected (EDA bridge)

Main Features
Feature	Description
Chat	Type instructions in the input box, press Enter to send; the "Stop" button can abort the current generation
Project Selection	Project bar (📁 Current Project Name ▾) dropdown to switch EDA projects
File Upload	Click 📎 to upload txt / pdf / json files; AI reads them automatically
EDA Operations	AI can call tools to search for components, place components, add power/ground labels, and check project status
Typical Examples
Search for NE555 chip, list models and packages

Place C2690480 at (150, 105)mm on the schematic

Add a power label to VCC of U1, and ground GND

Upload a component datasheet PDF and say: Based on this datasheet, find a suitable chip and place it on the schematic

VI. FAQ
1. Panel shows "Disconnected" / Harness status is red
Gateway not started: Run node gateway/src/index.mjs in the extension source root (or double-click gateway\start.bat) and look for [gateway] boot ok

Gateway startup error: Verify DeepSeek Harness is installed and initialized ($DSH_HOME\profiles\node_modules exists) and the DSH_HOME environment variable is correct

The panel automatically scans ports 49620-49629 to find the gateway; no manual configuration needed

2. Bridge status is red / EDA operation fails with "easyeda-bridge not found"
Confirm run-api-gateway extension is installed and loaded in EDA

Confirm easyeda-api Skill is installed (see Section I, Item 5)

Confirm External Interaction Permission is enabled in EDA settings

Restart EDA to allow extensions to reconnect

3. No response after sending a message
Confirm DeepSeek API Key is configured and valid (test with dsh web first)

Click "Stop" and retry; check the gateway window for error logs

4. Component search fails or returns no results
Confirm EDA is open and on the schematic page

Try more generic search keywords (e.g., 555 instead of NE555)

5. After uploading PDF, AI says it cannot read it
Only PDFs with text layers are supported; scanned/image-based PDFs require OCR or conversion to text first

Project Structure
text
├─ extension.json          Extension manifest (name/version/menus)
├─ src/index.ts            Extension entry point (opens panel)
├─ iframe/index.html       AI Assistant chat panel
├─ gateway/                Local gateway (embedded DeepSeek Harness agent)
│  ├─ src/index.mjs        Gateway main program (WS service + agent + EDA tools)
│  ├─ cordis.yml           Gateway composition config (generated by gen-cordis.mjs)
│  ├─ start.bat            One-click startup script
│  └─ scripts/             Configuration generation and test scripts
└─ build/dist/*.eext       Build artifacts (for EDA installation)
Open Source URL
https://github.com/chenjiajungithub/easyeda-deepseekharness

License
Apache-2.0