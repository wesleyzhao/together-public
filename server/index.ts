import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import sirv from 'sirv'
import { fetchAlbum } from './album'

const dev = process.argv.includes('--dev')
// Never serve an album from local files or the environment in this preview.
// A caller must supply the link with each request.
const host = '127.0.0.1'

async function serveAlbum(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Cache-Control', 'no-store')
  if (
    req.method !== 'POST' ||
    req.headers['content-type'] !== 'application/json' ||
    req.headers['sec-fetch-site'] === 'cross-site'
  ) {
    res.writeHead(403).end()
    return
  }
  let data = ''
  try {
    for await (const chunk of req) {
      data += chunk
      if (data.length > 4096) return res.writeHead(413).end()
    }
    const { link } = JSON.parse(data)
    if (typeof link !== 'string') return res.writeHead(400).end()
    res.end(JSON.stringify(link ? await fetchAlbum(link) : null))
  } catch {
    res.writeHead(422).end(
      JSON.stringify({
        error: 'Couldn’t open the album. Check your connection and make sure link sharing is on.',
      }),
    )
  }
}

const server = createServer((req, res) => {
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  if (req.url === '/api/album') return void serveAlbum(req, res)
  if (!dev)
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' https://*.googleusercontent.com data: blob:; media-src https://*.googleusercontent.com; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'self'",
    )
  serve(req, res)
})
const serve = dev
  ? (await (await import('vite')).createServer({ server: { middlewareMode: true, hmr: { server } } }))
      .middlewares
  : sirv('dist', { single: true, etag: true })
server.listen(Number(process.env.PORT || 3000), host)
