/**
 * easyeda-gateway - 内嵌 DSH agent 的本地网关（M0）。
 *
 * 职责：
 *  1. boot() 加载 gateway/cordis.yml（dsh-base 核心组合，包从 profiles/node_modules 解析）
 *  2. 用 ctx.agents.create() 创建 root agent（provider/model 来自 settings 或默认）
 *  3. 暴露本地 WebSocket（端口 49620-49629 首个空闲），JSON-RPC 风格：
 *       client -> { id, method: 'ping' | 'session.create' | 'session.send' | 'session.cancel' }
 *       server -> { id, result } / { type: 'event', event } / { type: 'turn', state: 'end' | 'error', error? }
 *  4. 把 agent 会话事件流实时推给面板（assistant/chunk 流式文本、tool/* 工具调用等）
 */
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'
import { readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import http from 'node:http'

const __dirname = dirname(fileURLToPath(import.meta.url))
const GATEWAY_ROOT = join(__dirname, '..')
const CONFIG_PATH = join(GATEWAY_ROOT, 'cordis.yml')

// ---- 解析已安装的 DSH 包：$DSH_HOME（默认 ~/.dsh）下的 profiles/node_modules ----
// DeepSeek Harness 安装后会在此目录安装全部 @deepseek-ai/dsh-* 包；$DSH_HOME 可用环境变量覆盖。
const DSH_HOME = process.env.DSH_HOME || join(os.homedir(), '.dsh')
const PROFILES_NM = join(DSH_HOME, 'profiles', 'node_modules')
const require = createRequire(join(PROFILES_NM, 'x.js'))
const resolvePkg = (name) => pathToFileURL(require.resolve(name)).href

const { boot, loadEnv, resolveConfigPath } = await import(resolvePkg('@deepseek-ai/dsh-app-boot'))
const { createUserMessage } = await import(resolvePkg('@deepseek-ai/dsh-llm'))

// ---- 端口探测：49620-49629 ----
function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = http.createServer()
    srv.once('error', () => resolve(false))
    srv.once('listening', () => srv.close(() => resolve(true)))
    srv.listen(port, '127.0.0.1')
  })
}
async function pickPort() {
  // 优先 49621（49620 通常留给 easyeda-bridge），被占则扫描整个区间
  if (await isPortFree(49621)) return 49621
  for (let p = 49620; p <= 49629; p++) {
    if (p === 49621) continue
    if (await isPortFree(p)) return p
  }
  throw new Error('no free port in 49620-49629')
}

// ---- 主流程 ----
loadEnv('easyeda-gateway')
// bareModuleBaseUrl 指向 $DSH_HOME/profiles/node_modules：配置中的 bare 包名（@deepseek-ai/*）
// 从 DSH 安装位置解析，无需依赖任何本地 node_modules 链接，保证可移植。
const ctx = await boot(
  'easyeda-gateway',
  resolveConfigPath(CONFIG_PATH, undefined),
  undefined,
  undefined,
  pathToFileURL(PROFILES_NM + '/').href,
)
const port = await pickPort()

// 会话/agent 管理
const sessions = new Map() // sessionId -> { agent, listeners: Set<ws> }

// ================= EasyEDA 工具（经 bridge /execute 执行 EDA 代码） =================
let bridgePort = null
let bridgeProbeTime = 0
async function findBridge() {
  if (bridgePort && Date.now() - bridgeProbeTime < 30000) return bridgePort
  for (let p = 49620; p <= 49629; p++) {
    try {
      const r = await fetch(`http://127.0.0.1:${p}/health`)
      if (r.ok) {
        const j = await r.json()
        if (j.service === 'easyeda-bridge') {
          bridgePort = p
          bridgeProbeTime = Date.now()
          return p
        }
      }
    } catch { /* 下一个 */ }
  }
  bridgePort = null
  throw new Error('未找到 easyeda-bridge：请确认嘉立创EDA已打开且已加载 run-api-gateway 扩展')
}

async function executeOnEda(code) {
  const port = await findBridge()
  const res = await fetch(`http://127.0.0.1:${port}/execute`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code }),
  })
  const j = await res.json()
  if (!j.success) throw new Error(j.error || 'EDA 执行失败')
  return j.result
}

// ---- 附件处理：文本文件直读、PDF 用 pdfjs-dist 提取文本 ----
const WORKSPACE_ROOT = join(GATEWAY_ROOT, '..')
const requireWs = createRequire(join(WORKSPACE_ROOT, 'node_modules', 'x.js'))
let pdfjs = null
async function extractPdfText(base64) {
  if (!pdfjs) {
    pdfjs = await import(pathToFileURL(requireWs.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href)
  }
  const data = new Uint8Array(Buffer.from(base64, 'base64'))
  const pdf = await pdfjs.getDocument({ data, disableWorker: true, isEvalSupported: false }).promise
  let text = ''
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const tc = await page.getTextContent()
    text += tc.items.map((it) => it.str).join(' ') + '\n'
  }
  return text
}
const MAX_FILE_TEXT = 120000 // 单文件最多注入模型 120k 字符

const LIST_PROJECTS_CODE = `return (async () => {
  const teams = await eda.dmt_Team.getAllTeamsInfo();
  const seen = new Set(); const out = [];
  for (const team of teams || []) {
    const t = team.uuid;
    const projects = await eda.dmt_Project.getAllProjectsUuid(t);
    for (const uuid of projects || []) {
      if (seen.has(uuid)) continue; seen.add(uuid);
      const info = await eda.dmt_Project.getProjectInfo(uuid);
      out.push({ uuid, name: (info && (info.friendlyName || info.name)) || uuid, team: team.name || '' });
    }
    const folders = await eda.dmt_Folder.getAllFoldersUuid(t);
    for (const folderUuid of folders || []) {
      const fp = await eda.dmt_Project.getAllProjectsUuid(t, folderUuid);
      for (const uuid of fp || []) {
        if (seen.has(uuid)) continue; seen.add(uuid);
        const info = await eda.dmt_Project.getProjectInfo(uuid);
        out.push({ uuid, name: (info && (info.friendlyName || info.name)) || uuid, team: team.name || '' });
      }
    }
  }
  return { projects: out };
})()`

const { defineTool } = await import(resolvePkg('@deepseek-ai/dsh-tools'))
const textOut = (value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }]
const objOut = { schema: { type: 'object', properties: {}, additionalProperties: true }, render: (a, v) => textOut(v) }
// 坐标：mm -> 原理图单位（0.01inch = 0.254mm）
const mm = (v) => Math.round(Number(v) / 0.254)

const EDA_TOOLS = [
  defineTool({
    name: 'eda_get_state',
    description: '读取当前 EDA 状态：打开的工程、当前文档类型（原理图/PCB）、当前图页。任何 EDA 操作前应先调用此工具确认环境。',
    parameters: {},
    output: objOut,
    isConcurrencySafe: () => true,
    execute: async () => executeOnEda(`return (async () => { const p = await eda.dmt_Project.getCurrentProjectInfo(); const d = await eda.dmt_SelectControl.getCurrentDocumentInfo(); const sp = d ? await eda.dmt_Schematic.getCurrentSchematicPageInfo().catch(() => null) : null; return { project: p ? { uuid: p.uuid, name: p.friendlyName || p.name } : null, document: d ? { documentType: d.documentType, uuid: d.uuid } : null, schematicPage: sp ? { uuid: sp.uuid, name: sp.name || '' } : null }; })()`),
  }),
  defineTool({
    name: 'eda_search_device',
    description: '在嘉立创综合库中按关键字搜索器件，返回候选列表（名称、器件UUID、库UUID、封装、描述）。已知立创C编号时用 eda_get_device_by_lcsc。',
    parameters: {
      keyword: { type: 'string', description: '搜索关键字，如 NE555、LM358、10k 电阻', required: true },
      limit: { type: 'integer', description: '返回数量上限，默认 8，最大 20' },
    },
    output: objOut,
    isConcurrencySafe: () => true,
    execute: async (args) => {
      const keyword = String(args.keyword ?? '')
      const limit = Math.min(Math.max(Number(args.limit) || 8, 1), 20)
      return executeOnEda(`return (async () => { const list = await eda.lib_Device.search(${JSON.stringify(keyword)}, undefined, undefined, undefined, ${limit}, 1); return { devices: (list || []).map(x => ({ name: x.name, uuid: x.uuid, libraryUuid: x.libraryUuid, description: x.description || '', footprintName: x.footprintName || '', manufacturer: x.manufacturer || '', classification: Array.isArray(x.classification) ? x.classification.join('/') : '' })) }; })()`)
    },
  }),
  defineTool({
    name: 'eda_get_device_by_lcsc',
    description: '使用立创商城 C 编号（如 C2690480）精确查找器件，返回其名称、UUID、库UUID、封装。',
    parameters: {
      cNumber: { type: 'string', description: '立创 C 编号', required: true },
    },
    output: objOut,
    isConcurrencySafe: () => true,
    execute: async (args) => executeOnEda(`return (async () => { const list = await eda.lib_Device.getByLcscIds(${JSON.stringify(String(args.cNumber ?? ''))}, undefined, false); const hit = Array.isArray(list) ? list[0] : list; if (!hit) return { error: '未找到该C编号器件' }; const full = (hit.libraryUuid && hit.name) ? hit : await eda.lib_Device.get(hit.uuid).catch(() => null); const f = full || hit; return { name: f.name || '', uuid: f.uuid, libraryUuid: f.libraryUuid || '', footprintName: f.footprintName || '', description: f.description || '' }; })()`),
  }),
  defineTool({
    name: 'eda_place_component',
    description: '在原理图中放置器件。坐标单位为毫米(mm)，必须落在原理图页框内（A4 纵向约 0-297mm x 0-210mm）。需先通过 eda_search_device / eda_get_device_by_lcsc 获取 libraryUuid 与 uuid。',
    parameters: {
      libraryUuid: { type: 'string', description: '器件所属库 UUID', required: true },
      uuid: { type: 'string', description: '器件 UUID', required: true },
      x_mm: { type: 'number', description: '放置 X 坐标（毫米）', required: true },
      y_mm: { type: 'number', description: '放置 Y 坐标（毫米）', required: true },
      rotation: { type: 'number', description: '旋转角度（度，默认 0）' },
    },
    output: objOut,
    execute: async (args) => {
      const ux = mm(args.x_mm)
      const uy = mm(args.y_mm)
      const rot = Number(args.rotation) || 0
      return executeOnEda(`return (async () => { const c = await eda.sch_PrimitiveComponent.create({ libraryUuid: ${JSON.stringify(args.libraryUuid)}, uuid: ${JSON.stringify(args.uuid)} }, ${ux}, ${uy}, '', ${rot}, false, true, true); return c ? { ok: true, id: (c.getState ? c.getState_PrimitiveId() : undefined) || c.uuid || null } : { ok: false, error: '放置失败：请确认已打开原理图图页' }; })()`)
    },
  }),
  defineTool({
    name: 'eda_add_net_flag',
    description: '在原理图中添加电源/地网络标识（Power/Ground/AnalogGround/ProtectGround），坐标为毫米。原理图按网络名连通，标识网络名即可完成连接语义。',
    parameters: {
      type: { type: 'string', description: '标识类型', enum: ['Power', 'Ground', 'AnalogGround', 'ProtectGround'], required: true },
      net: { type: 'string', description: '网络名称，如 VCC、GND', required: true },
      x_mm: { type: 'number', description: 'X 坐标（毫米）', required: true },
      y_mm: { type: 'number', description: 'Y 坐标（毫米）', required: true },
    },
    output: objOut,
    execute: async (args) => {
      const ux = mm(args.x_mm)
      const uy = mm(args.y_mm)
      return executeOnEda(`return (async () => { const c = await eda.sch_PrimitiveComponent.createNetFlag(${JSON.stringify(args.type)}, ${JSON.stringify(args.net)}, ${ux}, ${uy}); return c ? { ok: true } : { ok: false, error: '创建网络标识失败' }; })()`)
    },
  }),
  defineTool({
    name: 'eda_add_net_port',
    description: '在原理图中添加网络端口（IN/OUT/BI），坐标为毫米。用于跨页信号连接。',
    parameters: {
      direction: { type: 'string', description: '端口方向', enum: ['IN', 'OUT', 'BI'], required: true },
      net: { type: 'string', description: '网络名称', required: true },
      x_mm: { type: 'number', description: 'X 坐标（毫米）', required: true },
      y_mm: { type: 'number', description: 'Y 坐标（毫米）', required: true },
    },
    output: objOut,
    execute: async (args) => {
      const ux = mm(args.x_mm)
      const uy = mm(args.y_mm)
      return executeOnEda(`return (async () => { const c = await eda.sch_PrimitiveComponent.createNetPort(${JSON.stringify(args.direction)}, ${JSON.stringify(args.net)}, ${ux}, ${uy}); return c ? { ok: true } : { ok: false, error: '创建网络端口失败' }; })()`)
    },
  }),
]

function registerEdaTools(ctx) {
  const tools = ctx.get('tools') ?? ctx.tools
  if (!tools) throw new Error('tools service not available')
  for (const def of EDA_TOOLS) {
    tools.register(def)
    console.log('[gateway] tool registered:', def.name)
  }
}

// ================= 模型设置（读/写 $DSH_HOME/settings.yaml 的 agent-default-model） =================
const yamlMod = await import(resolvePkg('js-yaml'))
const requireYaml = yamlMod.default ?? yamlMod
const SETTINGS_PATH = join(DSH_HOME, 'settings.yaml')
const DEFAULT_MODEL = { provider: 'deepseek-official', model: 'deepseek-v4-flash' }

function readSettings() {
  let doc = {}
  try {
    const s = readFileSync(SETTINGS_PATH, 'utf8')
    const parsed = requireYaml.load(s)
    if (parsed && typeof parsed === 'object') doc = parsed
  } catch { /* 使用默认 */ }
  return doc
}
function readDefaultModel() {
  const m = readSettings()?.['agent-default-model']
  if (m && typeof m?.provider === 'string' && typeof m?.model === 'string') {
    return { provider: m.provider, model: m.model }
  }
  return { ...DEFAULT_MODEL }
}
function listModels() {
  const doc = readSettings()
  const models = []
  const ds = doc?.['llm-deepseek']?.models
  if (Array.isArray(ds)) {
    for (const m of ds) models.push({ provider: 'deepseek-official', model: m?.id, name: m?.name || m?.id })
  }
  const provs = doc?.['llm-pi-ai']?.providers
  if (provs && typeof provs === 'object') {
    for (const [route, cfg] of Object.entries(provs)) {
      const ms = cfg?.models
      if (Array.isArray(ms)) {
        for (const m of ms) models.push({ provider: route, model: m?.id, name: (route === 'deepseek-official' ? '' : '') + (m?.name || m?.id), vendor: route })
      }
    }
  }
  if (models.length === 0) models.push({ ...DEFAULT_MODEL, name: DEFAULT_MODEL.model })
  return { current: readDefaultModel(), models }
}
function setModel(provider, model) {
  const doc = readSettings()
  const prev = doc?.['agent-default-model'] ?? {}
  doc['agent-default-model'] = {
    provider: String(provider),
    model: String(model),
    ...(typeof prev?.reasoningEffort === 'string' ? { reasoningEffort: prev.reasoningEffort } : {}),
  }
  writeFileSync(SETTINGS_PATH, requireYaml.dump(doc))
  return { provider: String(provider), model: String(model) }
}

async function createAgent(sessionId) {
  const dm = readDefaultModel()
  const handle = await ctx.agents.create({
    sessionId,
    agentOptions: { provider: dm.provider, model: dm.model },
    meta: { cwd: process.cwd() },
  })
  return handle.agent
}

async function resumeAgent(sessionId) {
  // 恢复持久化会话（$DSH_HOME/sessions 下的 JSONL）
  const dm = readDefaultModel()
  const handle = await ctx.agents.resume({
    resumeSessionId: sessionId,
    agentOptions: { provider: dm.provider, model: dm.model },
  })
  return handle.agent
}

// 全局事件订阅 -> 推给对应会话的已连接客户端
ctx.on('session/event', (session, event) => {
  const entry = sessions.get(session.id)
  if (!entry) return
  const payload = JSON.stringify({ type: 'event', event })
  for (const ws of entry.listeners) {
    if (ws.readyState === 1) ws.send(payload)
  }
})

async function handleSend(entry, ws, params) {
  const { text, files } = params ?? {}
  const parts = []
  if (Array.isArray(files) && files.length > 0) {
    parts.push('用户上传了以下文件，文件内容已完整内联在此消息中，直接阅读即可，不要调用文件系统/读取类工具去寻找这些文件：')
    for (const f of files.slice(0, 5)) {
      const name = String(f?.name ?? 'file')
      let content = ''
      try {
        if (f?.kind === 'pdf' && typeof f?.content === 'string') {
          content = await extractPdfText(f.content)
        } else if (typeof f?.content === 'string') {
          content = f.content
        }
      } catch (err) {
        content = `[文件解析失败: ${String(err?.message ?? err)}]`
      }
      content = content.slice(0, MAX_FILE_TEXT)
      parts.push(`[用户上传文件: ${name}]\n${content}\n[文件内容结束]`)
    }
  }
  if (typeof text === 'string' && text.trim() !== '') parts.push(text)
  if (parts.length === 0) throw new Error('text or files is required')
  const fullText = parts.join('\n\n')
  const agent = entry.agent
  await agent.whenIdle()
  const message = createUserMessage({
    content: [{ type: 'text', text: fullText }],
    source: { kind: 'user' },
  })
  agent.followup(message)
  // 异步等待整轮结束，然后向该 ws 发 turn/end（或 cancelled）
  agent.whenIdle().then(() => {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify({ type: 'turn', state: ws.__cancelled ? 'cancelled' : 'end' }))
    }
  }).catch((err) => {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify({ type: 'turn', state: 'error', error: String(err?.message ?? err) }))
    }
  })
  return { accepted: true, fileCount: Array.isArray(files) ? files.length : 0 }
}

// ---- WS server ----
const wsMod = await import(resolvePkg('ws'))
const { WebSocketServer } = wsMod.default
const wss = new WebSocketServer({ host: '127.0.0.1', port })

wss.on('connection', (ws, req) => {
  // 服务身份广播：客户端据此区分 easyeda-gateway 与同端口区间内的其它服务（如 easyeda-bridge）
  ws.send(JSON.stringify({ type: 'hello', service: 'easyeda-gateway', port }))
  const peer = req.socket.remoteAddress ?? 'unknown'
  console.log(`[gateway] ws client connected (${peer})`)
  let entry
  ws.on('message', async (raw) => {
    let msg
    try {
      msg = JSON.parse(String(raw))
    } catch {
      ws.send(JSON.stringify({ id: null, error: 'invalid JSON' }))
      return
    }
    const { id, method, params } = msg ?? {}
    try {
      if (method === 'ping') {
        ws.send(JSON.stringify({ id, result: { pong: true, port } }))
        return
      }
      if (method === 'session.create') {
        const sessionId = params?.sessionId ?? `gw-${randomUUID()}`
        if (sessions.has(sessionId)) throw new Error(`session exists: ${sessionId}`)
        const agent = await createAgent(sessionId)
        entry = { sessionId, agent, listeners: new Set([ws]) }
        sessions.set(sessionId, entry)
        ws.send(JSON.stringify({ id, result: { sessionId } }))
        return
      }
      if (method === 'session.resume') {
        const sessionId = params?.sessionId
        if (typeof sessionId !== 'string' || sessionId === '') throw new Error('sessionId is required')
        if (sessions.has(sessionId)) {
          entry = sessions.get(sessionId)
          entry.listeners.add(ws)
          ws.send(JSON.stringify({ id, result: { sessionId, resumed: true } }))
          return
        }
        const agent = await resumeAgent(sessionId)
        entry = { sessionId, agent, listeners: new Set([ws]) }
        sessions.set(sessionId, entry)
        ws.send(JSON.stringify({ id, result: { sessionId, resumed: true } }))
        return
      }
      if (method === 'session.send') {
        if (!entry) throw new Error('no session; call session.create first')
        const result = await handleSend(entry, ws, params)
        ws.send(JSON.stringify({ id, result }))
        return
      }
      if (method === 'session.cancel') {
        if (entry) {
          ws.__cancelled = true
          entry.agent.cancel({ kind: 'user' })
        }
        ws.send(JSON.stringify({ id, result: { cancelled: true } }))
        return
      }
      if (method === 'eda.current_project') {
        const r = await executeOnEda(`return (async () => { const p = await eda.dmt_Project.getCurrentProjectInfo(); return p ? { uuid: p.uuid, name: p.friendlyName || p.name } : null })()`)
        ws.send(JSON.stringify({ id, result: { project: r } }))
        return
      }
      if (method === 'eda.list_projects') {
        const r = await executeOnEda(LIST_PROJECTS_CODE)
        ws.send(JSON.stringify({ id, result: r }))
        return
      }
      if (method === 'eda.open_project') {
        const uuid = params?.projectUuid
        if (typeof uuid !== 'string' || uuid === '') throw new Error('projectUuid is required')
        const ok = await executeOnEda(`return await eda.dmt_Project.openProject(${JSON.stringify(uuid)})`)
        ws.send(JSON.stringify({ id, result: { opened: ok } }))
        return
      }
      if (method === 'model.list') {
        ws.send(JSON.stringify({ id, result: listModels() }))
        return
      }
      if (method === 'model.set') {
        const { provider, model } = params ?? {}
        if (typeof provider !== 'string' || provider === '' || typeof model !== 'string' || model === '') {
          throw new Error('provider and model are required')
        }
        const r = setModel(provider, model)
        ws.send(JSON.stringify({ id, result: { saved: true, ...r }, note: '新对话将使用所选模型' }))
        return
      }
      ws.send(JSON.stringify({ id, error: `unknown method: ${method}` }))
    } catch (err) {
      ws.send(JSON.stringify({ id, error: String(err?.message ?? err) }))
    }
  })
  ws.on('close', () => {
    if (entry) entry.listeners.delete(ws)
  })
})

// ---- HTTP 健康检查（供面板/扩展探测）----
const httpServer = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' })
  res.end(JSON.stringify({ service: 'easyeda-gateway', ok: true, port, agentCount: sessions.size }))
})
httpServer.listen(port + 1000, '127.0.0.1') // 与 WS 错开端口，避免占用区间

// 注册 EDA 工具（在 agent 创建前完成，agent 组装时即可见）
registerEdaTools(ctx)

console.log(`[gateway] boot ok. ws://127.0.0.1:${port}  health: http://127.0.0.1:${port + 1000}/health`)

// 退出清理
const shutdown = async () => {
  try { await ctx.fiber.dispose() } catch { /* noop */ }
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
