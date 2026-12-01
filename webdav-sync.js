const MAX_ARCHIVE = 64 * 1024 * 1024

export async function syncWebDav(url, method, archive) {
  const target = new URL(url)
  if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password) {
    throw new Error('WebDAV 地址须为 HTTP(S)，凭据请使用环境变量')
  }
  const signal = AbortSignal.timeout(90_000)
  const headers = {}
  const user = process.env.DSH_MEME_WEBDAV_USER || ''
  const password = process.env.DSH_MEME_WEBDAV_PASSWORD || ''
  if (user || password) {
    headers.Authorization = 'Basic ' + Buffer.from(user + ':' + password).toString('base64')
  }
  if (archive) {
    if (archive.length > MAX_ARCHIVE) throw new Error('图库归档超过 64 MiB')
    headers['Content-Type'] = 'application/zip'
  }
  const response = await fetch(target, { method, headers, body: archive, redirect: 'error', signal })
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error('WebDAV 请求失败（HTTP ' + response.status + '）')
  }
  if (method === 'PUT') {
    await response.body?.cancel()
    return
  }
  if (!response.body) throw new Error('WebDAV 返回空归档')
  const reader = response.body.getReader()
  const chunks = []
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) return Buffer.concat(chunks, size)
      size += value.length
      if (size > MAX_ARCHIVE) throw new Error('WebDAV 归档超过 64 MiB')
      chunks.push(value)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}
