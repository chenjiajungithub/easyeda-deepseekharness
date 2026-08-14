# easyeda-gateway — 内嵌 DeepSeek Harness 的本地网关

`ai助手（deepseek-harness）`扩展的本地网关：内嵌 DeepSeek Harness agent，桥接 EDA 面板与 EDA 操作。

```
扩展 iframe 面板 ──WS(JSON-RPC)──▶ gateway ──▶ 内嵌 DSH agent（dsh-base 组合）
                                          └──▶ DeepSeek API（凭证复用 $DSH_HOME/.credentials.yaml）
```

## 启动

```powershell
gateway\start.bat        # 或
node gateway/src/index.mjs
```

启动后输出（端口在 49620-49629 中自动探测，优先 49621，被 bridge 占用则顺延）：

```
[gateway] tool registered: eda_get_state ...
[gateway] boot ok. ws://127.0.0.1:49620  health: http://127.0.0.1:50620/health
```

## 依赖说明（可移植性）

- **DSH 包**：运行时从 `$DSH_HOME\profiles\node_modules` 加载全部 `@deepseek-ai/dsh-*` 包
  （`$DSH_HOME` 默认 `~/.dsh`，可用环境变量覆盖；DeepSeek Harness 安装并初始化后自动存在）。
- **npm 依赖**：`pdfjs-dist`（PDF 文本提取）、`ws`。在项目根目录执行 `npm install` 安装
  （依赖已在 `package.json` 与 `gateway/package.json` 中声明）。
- **凭证**：复用 `$DSH_HOME` 下的 `.credentials.yaml` 与 `settings.yaml`，无需重复配置 API Key；
  模型默认 `deepseek-official / deepseek-v4-flash`（可被 settings 覆盖）。
- `gateway/cordis.yml` 由 `gateway/scripts/gen-cordis.mjs` 从已安装的
  `@deepseek-ai/dsh-base` 包的 `cordis.patch.yml` 生成（含 EasyEDA 规范 persona），
  升级 DSH 后重新执行 `node gateway/scripts/gen-cordis.mjs` 即可。
- 网关不含任何开发机专属路径；换电脑后只要装好 DSH + `npm install` 即可运行。

## WS 协议（JSON-RPC 风格）

客户端 → 服务端：

| method | params | 返回 |
|---|---|---|
| `ping` | — | `{ pong: true, port }` |
| `session.create` | `{ sessionId? }` | `{ sessionId }` |
| `session.resume` | `{ sessionId }` | `{ sessionId, resumed: true }`（恢复持久化会话） |
| `session.send` | `{ text, files? }` | `{ accepted: true }`（随后推送事件流；files 支持 txt/pdf 等） |
| `session.cancel` | — | `{ cancelled: true }` |
| `eda.current_project` | — | 当前打开的 EDA 工程 |
| `eda.list_projects` | — | 全部工程列表 |
| `eda.open_project` | `{ projectUuid }` | `{ opened: bool }` |

服务端推送：

| type | 说明 |
|---|---|
| `hello` | 连接建立时服务身份广播（`service: "easyeda-gateway"`） |
| `event` | DSH 会话事件（`assistant/chunk` 流式文本、`assistant/message` 完整消息、`tool/call`、`tool/result`） |
| `turn` | `{ state: 'end' \| 'cancelled' \| 'error', error? }` 一轮结束 |

## EDA 工具（agent 可用）

`eda_get_state`、`eda_search_device`、`eda_get_device_by_lcsc`、`eda_place_component`、
`eda_add_net_flag`、`eda_add_net_port` —— 通过 API Gateway（easyeda-bridge）在 EDA 内执行
`eda.*` API；坐标统一使用毫米（mm）。

## 测试

```powershell
node gateway/scripts/test-client.mjs 49620 "你好，请用一句话自我介绍。"
```

## 扩展包

构建：项目根 `npm run build` → `build/dist/easyeda-deepseekharness_v1.0.0.eext`。
在嘉立创EDA专业版中安装该 .eext（并安装 run-api-gateway 扩展、开启外部交互权限），
菜单「AI 助手 → 打开 AI 助手...」打开聊天面板。详见根目录 README.md。
