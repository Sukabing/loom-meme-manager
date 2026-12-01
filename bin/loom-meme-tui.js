#!/usr/bin/env node
import { basename } from 'node:path'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { createInterface, emitKeypressEvents } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'

const help = '用法：loom-meme-tui [http://127.0.0.1:3080]\n也可设置 DSH_MEME_URL。需先运行 DSH Web，支持 --no-open。'
if (process.argv.includes('--help')) {
  console.log(help)
  process.exit(0)
}
if (!process.stdin.isTTY || !process.stdout.isTTY) {
  console.error(help + '\n请在交互式终端运行。')
  process.exit(1)
}
const base = new URL(process.argv[2] || process.env.DSH_MEME_URL || 'http://127.0.0.1:3080')
if (!['http:', 'https:'].includes(base.protocol) || !['127.0.0.1', '[::1]', 'localhost'].includes(base.hostname)) {
  console.error('请填写本机 DSH Web 的 HTTP(S) 地址。')
  process.exit(1)
}
const prefix = base.pathname.replace(/\/$/, '')
const output = process.stdout
const input = process.stdin
const send = (text) => output.write(text)
const color = (text, code) => '\x1b[' + code + 'm' + text + '\x1b[0m'

async function request(path, body) {
  const url = new URL(base)
  const question = path.indexOf('?')
  url.pathname = prefix + (question < 0 ? path : path.slice(0, question))
  if (question >= 0) {
    for (const [key, value] of new URLSearchParams(path.slice(question + 1))) url.searchParams.set(key, value)
  }
  url.hash = ''
  return fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json', Origin: base.origin } : {},
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(100_000),
  })
}
async function api(params = {}, body) {
  const query = new URLSearchParams(params).toString()
  const response = await request('/dsh-memes-api' + (query ? '?' + query : ''), body)
  if (!(response.headers.get('content-type') || '').includes('json')) throw new Error('DSH API 返回 HTTP ' + response.status)
  const result = await response.json()
  if (!response.ok || !result.ok) throw new Error(result.error || result.message || '请求失败')
  return result
}
const run = (op, fields = {}) => api({}, { op, ...fields })

const views = ['图库', '表情', '发现']
let view = 0
let cursor = 0
let imagePage = 0
let filter = ''
let settings = {}
let images = []
let imageTotal = 0
let market = []
let status = '连接 DSH…'
let busy = false
let prompting = false
let stopped = false

const pageSize = 25
const rows = () => [settings.packs || [], images, market][view]
const selected = () => rows()[cursor]
const clean = (value) => String(value ?? '').replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' ')
function fit(value, width) {
  let text = ''
  for (const ch of clean(value)) {
    width -= /[\u1100-\uffff]|\p{Extended_Pictographic}/u.test(ch) ? 2 : 1
    if (width < 0) return text
    text += ch
  }
  return text + ' '.repeat(width)
}
function render() {
  if (prompting || stopped) return
  const width = Math.max(8, Math.min(110, output.columns || 80) - 2)
  const height = Math.max(1, (output.rows || 24) - 7)
  const start = Math.max(0, cursor - height + 1)
  const item = selected()
  const details = item ? (view === 1 ? item.keywords || item.file_name : item.description || item.id) : '暂无条目'
  const split = width >= 75
  const listWidth = split ? Math.floor(width * 0.58) : width
  const detailLines = item ? [
    ' 详情',
    ' ' + (item.caption || item.name || item.file_name),
    ' ' + details,
    ' ' + (item.path || item.id || ''),
  ] : [' 暂无条目']
  const visible = rows().slice(start, start + height)
  const body = Array.from({ length: Math.min(height, Math.max(visible.length, split ? detailLines.length : 0)) }, (_, offset) => {
    const row = visible[offset]
    const text = !row ? '' : view === 0 ? (row.enabled ? '● ' : '○ ') + row.name + '   ' + row.count + ' 张'
      : view === 1 ? (row.tag || '') + '  ' + (row.caption || row.file_name)
      : row.name + '   ' + row.id
    const active = Boolean(row) && cursor === start + offset
    const label = color(fit((active ? ' › ' : '   ') + text, listWidth), active ? '30;46' : '0')
    return split ? label + color(' │', '2') + fit(detailLines[offset] || '', width - listWidth - 2) : label
  })
  send('\x1b[H\x1b[2J' + color(fit(' 表情包管理器', width), '1;36') + '\n' +
    views.map((label, i) => color(' ' + label + ' ', i === view ? '30;46' : '2')).join('  ') +
    (view === 1 ? '  ' + clean(settings.packId) + '  第 ' + (imagePage + 1) + ' 页 / ' + imageTotal + ' 张' : '') +
    '\n' + '─'.repeat(width) + '\n' + body.join('\n') + (body.length ? '\n' : '') +
    (split ? '' : color(fit(' ' + details, width), '2') + '\n') +
    color(fit(' ' + status, width), '36') + '\n' +
    fit(' Tab 切页  ↑↓ 移动  Enter 操作  / 搜索  : 命令  ? 帮助  q 退出', width))
}
async function load() {
  settings = await run('getMemeRoot')
  if (view === 1 && settings.packId) {
    const result = await api({ packId: settings.packId, q: filter, limit: pageSize, offset: imagePage * pageSize })
    images = result.memes
    imageTotal = result.total
  } else if (view === 2) {
    const result = await api({ remoteDir: 1 })
    if (!result.remoteDir) throw new Error(result.remoteDirError || '图库目录暂不可用')
    market = result.remoteDir
  }
  cursor = Math.min(cursor, Math.max(0, rows().length - 1))
}
async function task(action) {
  if (busy) return
  busy = true
  try { await action() }
  catch (error) { status = error.message }
  finally { busy = false; render() }
}
async function ask(label) {
  prompting = true
  input.setRawMode(false)
  send('\x1b[?25h\n')
  const io = createInterface({ input, output })
  try {
    return await new Promise((resolve) => {
      io.once('close', () => resolve(''))
      io.question(label, resolve)
    })
  } finally {
    io.close()
    input.setRawMode(true)
    input.resume()
    send('\x1b[?25l')
    prompting = false
  }
}
async function fileData(path) {
  if ((await stat(path)).size > 23 * 1024 * 1024) throw new Error('文件超过 23 MiB')
  return (await readFile(path)).toString('base64')
}
async function install(entry) {
  if (!entry || !(await ask('安装 ' + clean(entry.name) + '？输入 y 确认：')).match(/^y$/i)) return
  const job = entry.archiveUrl
    ? await run('installRemoteArchive', { packId: entry.id, archiveUrl: entry.archiveUrl, sha256: entry.sha256, name: entry.name, version: entry.version })
    : await run('subscribeRemote', { packId: entry.id, manifestUrl: entry.manifestUrl })
  let current = job
  while (current.state === 'running') {
    status = current.message || '正在下载…'
    render()
    await delay(750)
    current = await run('remoteJobStatus', { jobId: job.id })
  }
  if (current.state === 'error') throw new Error(current.message)
  status = current.message || '下载完成'
  await load()
}
const commands = {
  async import() {
    const path = await ask('AstrBot 或 DSH ZIP 路径：')
    if (!path) return
    await run('importMemePack', { name: basename(path, '.zip'), dataBase64: await fileData(path) })
    imagePage = cursor = 0
  },
  async export() {
    const path = await ask('保存 ZIP 的路径：')
    if (!path) return
    const response = await request('/dsh-memes-export?packId=' + encodeURIComponent(settings.packId || ''))
    if (!response.ok) throw new Error(await response.text())
    await writeFile(path, Buffer.from(await response.arrayBuffer()), { flag: 'wx' })
  },
  async create() {
    const id = await ask('新图库 ID：')
    if (!id) return
    const name = await ask('图库名称：')
    if (name) await run('createMemePack', { id, name })
  },
  async toggle() {
    const pack = view === 0 ? selected() : settings.packs?.find((item) => item.id === settings.packId)
    if (pack) await run('setPackEnabled', { packId: pack.id, enabled: !pack.enabled })
  },
  async upload() {
    const path = await ask('图片路径：')
    if (!path) return
    const tag = await ask('分类 ID：')
    if (!tag) return
    const caption = await ask('描述：')
    await run('upload', { tag, caption, fileName: basename(path), dataBase64: await fileData(path) })
  },
  async edit() {
    const image = view === 1 && selected()
    if (!image) throw new Error('请在表情列表选择图片')
    const caption = await ask('新描述（留空保留）：')
    const tag = await ask('新分类 ID（留空保留）：')
    const keywords = await ask('新关键词（留空保留）：')
    await run('update', { path: image.path, caption: caption || image.caption, tag: tag || image.tag, keywords: keywords || image.keywords })
  },
  async delete() {
    const item = view !== 2 && selected()
    if (!item) return
    if ((await ask('删除 ' + clean(item.caption || item.name || item.file_name) + '？输入 y 确认：')) !== 'y') return
    await (view === 1 ? run('delete', { path: item.path }) : run('deleteMemePack', { packId: item.id }))
    imagePage = 0
  },
  async scan() { await run('scanPack') },
  async backup() { await run('webDavBackup', { packId: settings.packId }) },
  async restore() {
    const packId = await ask('远端图库 ID：')
    const targetId = packId && await ask('新建本地图库 ID：')
    if (targetId) await run('webDavRestore', { packId, targetId })
  },
  async loom() {
    const response = await request('/api/loom-agent/state')
    if (!response.ok) throw new Error('Loom 会话接口不可用')
    const { bindings } = await response.json()
    if (!bindings || !Object.keys(bindings).length) throw new Error('没有可用的 Loom 会话')
    const ids = Object.keys(bindings)
    const choice = await ask(ids.map((id, i) => (i + 1) + ' ' + clean(id)).join('\n') + '\n输入编号（留空返回）：')
    const cid = ids[Number(choice) - 1]
    if (!cid) return
    const packId = await ask('图库 ID（输入 - 解除绑定）：')
    if (!packId) return
    const binding = bindings[cid]
    await run('setLoomPack', { cid, packId: packId === '-' ? '' : packId, sessionId: typeof binding === 'string' ? binding : binding.sessionId })
  },
  async mode() {
    const mode = await ask('发送方式 auto / text / image：')
    if (mode) await run('setSendMode', { sendMode: mode })
  },
  async model() {
    const provider = await ask('识图模型提供方 ID（留空跟随默认）：')
    const model = provider ? await ask('识图模型 ID：') : ''
    await run('setRecognizeModel', { provider, model })
  },
  async source() {
    const remoteDirUrl = await ask('图库目录 URL（留空恢复默认）：')
    await run('setRemoteDirUrl', { remoteDirUrl })
  },
  async gear() {
    const gear = await ask('主动发图 off / auto / active / always：')
    if (gear) await run('setSendGear', { gear })
  },
}
function stop() {
  if (stopped) return
  stopped = true
  input.setRawMode(false)
  send('\x1b[?25h\x1b[?1049l')
  process.exit(0)
}
const showHelp = async () => {
  await ask('图库  create · toggle · import · export · scan · delete\n' +
    '图片  upload · edit · delete\n' +
    '同步  backup · restore · loom\n' +
    '配置  gear · mode · model · source\n按 Enter 返回：')
}

process.on('SIGINT', stop)
process.on('SIGTERM', stop)
output.on('resize', render)
emitKeypressEvents(input)
input.setRawMode(true)
input.resume()
send('\x1b[?1049h\x1b[?25l')
input.on('keypress', (character, key = {}) => {
  if (prompting) return
  if ((key.ctrl && key.name === 'c') || character === 'q') return stop()
  if (busy) return
  if (key.name === 'up' || key.name === 'down') {
    cursor = Math.max(0, Math.min(rows().length - 1, cursor + (key.name === 'up' ? -1 : 1)))
    return render()
  }
  if (character === '?') return void task(showHelp)
  void task(async () => {
    if (key.name === 'tab') {
      view = (view + (key.shift ? 2 : 1)) % views.length
      cursor = 0
      await load()
    } else if (view === 1 && ['pageup', 'pagedown'].includes(key.name)) {
      imagePage = Math.max(0, Math.min(Math.ceil(imageTotal / pageSize) - 1, imagePage + (key.name === 'pageup' ? -1 : 1)))
      cursor = 0
      await load()
    } else if (character === '/') {
      view = 1
      filter = await ask('搜索当前图库（描述、分类、关键词）：')
      imagePage = cursor = 0
      await load()
    } else if (key.name === 'return') {
      if (view === 0 && selected()) {
        await run('setPack', { packId: selected().id })
        view = 1
        imagePage = cursor = 0
        filter = ''
        await load()
      } else if (view === 2) await install(selected())
      else if (selected()) status = selected().caption || selected().file_name
    } else if (character === ':') {
      const name = (await ask('命令（输入 ? 查看）：')).trim()
      if (!name) return
      if (!Object.hasOwn(commands, name)) return showHelp()
      await commands[name]()
      await load()
      status = '已刷新图库'
    } else if (character === 'r') {
      await load()
      status = '已刷新图库'
    }
  })
})
render()
await task(async () => {
  await load()
  status = '已连接 DSH · PgUp / PgDn 翻页'
})
