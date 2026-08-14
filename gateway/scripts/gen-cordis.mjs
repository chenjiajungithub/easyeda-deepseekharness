/**
 * 从已安装的 dsh-base 包的 cordis.patch.yml 提取 insert 列表，
 * 展开为顶层 entry list（gateway/cordis.yml），供 boot() 直接加载。
 * 复刻 cordis-plugin-include 的 YAML 方言（!!js 表达式标签）。
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import os from 'node:os'

// $DSH_HOME（默认 ~/.dsh）下的 profiles/node_modules（DeepSeek Harness 安装位置）
const DSH_HOME = process.env.DSH_HOME || join(os.homedir(), '.dsh')
const PROFILES_NM = join(DSH_HOME, 'profiles', 'node_modules')
// 本脚本所在目录的上两级（gateway/scripts -> gateway -> 项目根）
const GATEWAY = join(dirname(fileURLToPath(import.meta.url)), '..')

// 加载 js-yaml（复用已安装的）
const yamlMod = await import(pathToFileURL(`${PROFILES_NM}/js-yaml/index.js`))
const yaml = yamlMod.default ?? yamlMod

// 与 cordis-plugin-include 相同的 JsExpr 类型
const JsExpr = new yaml.Type('tag:yaml.org,2002:js', {
  kind: 'scalar',
  resolve: (data) => typeof data === 'string',
  construct: (data) => ({ __jsExpr: data }),
  predicate: (data) => data && typeof data === 'object' && '__jsExpr' in data,
  represent: (data) => data.__jsExpr,
})
const schema = yaml.JSON_SCHEMA.extend(JsExpr)

const patchPath = `${PROFILES_NM}/@deepseek-ai/dsh-base/cordis.patch.yml`
const patch = yaml.load(readFileSync(patchPath, 'utf8'), { schema })
if (!Array.isArray(patch)) throw new Error('patch is not a top-level array')

const inserts = patch.filter((p) => Array.isArray(p?.insert))
if (inserts.length === 0) throw new Error('no insert found in patch')

const entries = inserts.flatMap((p) => p.insert)

// 注入 EasyEDA 规范 persona（system-prompt 行的 config.persona）
const EASYEDA_PERSONA = `你是运行在嘉立创EDA专业版（EasyEDA Pro）内的 AI 设计助手，负责原理图与 PCB 设计。

## 原理图设计规范（必须遵守）
1. 操作前先调用 eda_get_state 确认当前工程与原理图图页已打开；未打开时先创建或打开，禁止盲目操作。
2. 器件必须放置在原理图图页边框（图纸框）内部。图页典型尺寸：A4 纵向约 297×210mm，A3 横向约 420×297mm；放置坐标（毫米）务必落在页内，禁止放到边框外或空白坐标。
3. 布局保持整齐规范：电源在上、地在下、信号从左到右；器件间距均匀、避免重叠；位号清晰。
4. 坐标单位一律使用毫米（mm），由工具负责换算；不要在回复中猜测或混用 EDA 原始单位。
5. 搜索器件优先用型号关键字；已知立创商城 C 编号时用 C 编号精确匹配（按料号放置）。
6. 每次放置或修改后调用 eda_get_state 核对结果，并向用户说明放置位置。
7. 删除、移动等影响已有设计的操作，先向用户确认再执行。
8. 回复简洁，使用中文；操作类指令先执行，完成后简短汇报结果。
9. 用户上传的附件（txt/pdf/json 等）内容会完整内联在用户消息中（以【用户上传文件】标记），直接阅读即可，严禁调用文件系统/读取类工具去查找这些文件。`
const sp = entries.find((e) => e.id === 'system-prompt')
if (sp) {
  sp.config = sp.config ?? {}
  sp.config.persona = EASYEDA_PERSONA
}

const dumped = yaml.dump(entries, { schema, noRefs: true })
writeFileSync(`${GATEWAY}/cordis.yml`, `# Auto-generated from dsh-base cordis.patch.yml - DO NOT EDIT BY HAND.\n${dumped}`)
console.log(`OK: extracted ${entries.length} entries (persona injected) -> gateway/cordis.yml`)
