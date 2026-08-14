/**
 * 网关 WS 测试客户端：session.create -> session.send -> 收集事件直到 turn/end。
 * 用法: node gateway/scripts/test-client.mjs [port] [text]
 */
import { createRequire } from 'node:module'
import { join } from 'node:path'
import os from 'node:os'

// $DSH_HOME（默认 ~/.dsh）下的 profiles/node_modules（DeepSeek Harness 安装位置）
const DSH_HOME = process.env.DSH_HOME || join(os.homedir(), '.dsh')
const PROFILES_NM = join(DSH_HOME, 'profiles', 'node_modules')
const require = createRequire(join(PROFILES_NM, 'x.js'))
const port = Number(process.argv[2] ?? 49621)
const text = process.argv[3] ?? '你好，请用一句话自我介绍。'

const WebSocket = require('ws')
const ws = new WebSocket(`ws://127.0.0.1:${port}`)

const pending = new Map()
let seq = 0
function rpc(method, params) {
  return new Promise((resolve, reject) => {
    const id = String(++seq)
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })
}

const textChunks = []
let turnEnded = false

ws.on('message', (raw) => {
  const msg = JSON.parse(String(raw))
  if (msg.id !== undefined && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id)
    pending.delete(msg.id)
    if (msg.error) reject(new Error(msg.error))
    else resolve(msg.result)
    return
  }
  if (msg.type === 'event') {
    const e = msg.event
    if (e.type === 'assistant/chunk' && e.data?.chunk?.type === 'text') {
      textChunks.push(e.data.chunk.text)
      process.stdout.write(e.data.chunk.text)
    } else if (e.type === 'assistant/message') {
      // 完整消息事件（含 usage）
      const blocks = e.data?.message?.content ?? []
      const t = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('')
      if (t && textChunks.length === 0) process.stdout.write(t)
    }
    return
  }
  if (msg.type === 'turn') {
    turnEnded = true
    console.log(`\n[turn ${msg.state}]${msg.error ? ' error: ' + msg.error : ''}`)
  }
})

ws.on('open', async () => {
  try {
    const pong = await rpc('ping')
    console.log(`[ping] ${JSON.stringify(pong)}`)
    const { sessionId } = await rpc('session.create')
    console.log(`[session] ${sessionId}`)
    console.log(`[send] ${text}\n--- assistant ---`)
    await rpc('session.send', { text })
    // 等待 turn/end
    const deadline = Date.now() + 120000
    while (!turnEnded && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200))
    if (!turnEnded) console.log('\n[turn timeout]')
    console.log(`--- done (${textChunks.length} chunks) ---`)
    process.exit(0)
  } catch (err) {
    console.error('\n[error]', err.message)
    process.exit(1)
  }
})
ws.on('error', (err) => {
  console.error('[ws error]', err.message)
  process.exit(1)
})
