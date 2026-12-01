import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, posix } from 'node:path'
import { ensurePackAt, openIndexWriter, SCAN_IMAGE_EXTS } from './memes.js'

function readJson(entries, name) {
  const data = entries.get(name)
  if (!data) return null
  const value = JSON.parse(data.toString('utf8').replace(/^\uFEFF/, ''))
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(name + ' 必须是 JSON 对象')
  }
  return value
}

export function convertAstrBotPack(entries) {
  if (entries.has('index.db')) return null
  const manifest = readJson(entries, 'manifest.json')
  if (!manifest?.categories && !entries.has('meme_pack_export.json')) return null
  const transfer = readJson(entries, 'meme_pack_export.json')
  if (transfer && (transfer.format !== 'astrbot-meme-pack' || ![1, 2].includes(Number(transfer.format_version)))) {
    throw new Error('不支持的 AstrBot 表情包导出格式')
  }
  if (!manifest?.id || !manifest.name || !manifest.categories || Array.isArray(manifest.categories) ||
      typeof manifest.categories !== 'object') {
    throw new Error('AstrBot 图库清单缺少 id、name 或 categories')
  }

  const metadata = readJson(entries, 'semantic_metadata.json')
  const captions = new Map(Object.values(metadata?.images || {})
    .filter((row) => typeof row?.relative_path === 'string')
    .map((row) => [row.relative_path.replaceAll('\\', '/'), row]))
  const converted = new Map()
  const rows = []
  const categoryLabels = Object.create(null)
  const reserved = new Set(Object.keys(manifest.categories))
  const categoryTags = new Map()
  for (const [path, bytes] of entries) {
    if (!path.startsWith('memes/') || !SCAN_IMAGE_EXTS.includes(posix.extname(path).toLowerCase())) continue
    const parts = path.split('/')
    if (parts.length < 3 || parts.some((part) => !part || part === '.' || part === '..' || /[\\:\x00-\x1f]/.test(part))) {
      throw new Error('AstrBot 图片路径无效: ' + path)
    }

    const category = parts[1]
    let tag = categoryTags.get(category)
    if (!tag) {
      tag = category
      if (!/^[a-z0-9_-]+$/.test(tag)) {
        const digest = createHash('sha256').update(category).digest('hex').slice(0, 12)
        tag = 'category-' + digest
        while (reserved.has(tag)) tag += '-'
      }
      reserved.add(tag)
      categoryTags.set(category, tag)
      const categoryMeta = Object.hasOwn(manifest.categories, category) ? manifest.categories[category] : null
      categoryLabels[tag] = { name: category, description: categoryMeta?.description || categoryMeta || '' }
    }

    const filename = parts.at(-1)
    const target = ['memes', tag, ...parts.slice(2)].join('/')
    if (converted.has(target)) throw new Error('AstrBot 图片路径重复: ' + path)
    const row = captions.get(path)
    const caption = String(row?.caption || '').trim()
    const keywords = new Set([
      ...(Array.isArray(row?.tags) ? row.tags.filter((item) => typeof item === 'string') : []),
      row?.visible_text, category, categoryLabels[tag].description,
    ].filter((item) => typeof item === 'string' && item.trim()))
    rows.push([target, tag, filename, caption || posix.parse(filename).name, [...keywords].join(' '), Date.now(), caption ? Date.now() : null])
    converted.set(target, bytes)
  }
  if (!rows.length) throw new Error('AstrBot 图库没有可导入的图片')

  const dir = mkdtempSync(join(tmpdir(), 'dsh-astrbot-pack-'))
  try {
    ensurePackAt(dir, manifest)
    const db = openIndexWriter(dir)
    try {
      const insert = db.prepare('INSERT INTO memes (path, tag, file_name, caption, keywords, mtime, captioned_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      db.exec('BEGIN')
      for (const row of rows) insert.run(...row)
      db.exec('COMMIT')
    } finally {
      db.close()
    }
    converted.set('index.db', readFileSync(join(dir, 'index.db')))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  converted.set('manifest.json', Buffer.from(JSON.stringify({ ...manifest, categories: categoryLabels }, null, 2)))
  return { entries: converted, id: manifest.id }
}
