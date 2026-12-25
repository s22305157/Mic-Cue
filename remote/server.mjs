import { createServer as http } from 'node:http'
import { createServer as https } from 'node:https'
import { readFileSync } from 'node:fs'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import { WebSocketServer, WebSocket } from 'ws'
import QRCode from 'qrcode'

const actions = new Set(['previous', 'next', 'play', 'pause'])
const results = new Set(['ok', 'unbound', 'not-presenting', 'unavailable', 'open-player', 'ambiguous', 'blocked', 'boundary', 'expired'])
const token = () => randomBytes(32).toString('base64url')
const send = (socket, message) => {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
}
const headers = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
}
const assets = Object.fromEntries(
  ['phone.html', 'desktop.html', 'phone.js', 'desktop.js', 'remote.css'].map(name =>
    [name, readFileSync(new URL('./web/' + name, import.meta.url))])
)
const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css' }

function makeServer({ host, port, tls, page, socketHandler }) {
  const server = tls ? https(tls) : http()
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false })
  const address = () => host + ':' + server.address().port
  server.requestTimeout = 5000
  server.headersTimeout = 5000
  server.on('request', (req, res) => {
    const path = req.url === '/' ? page + '.html' : req.url?.slice(1)
    const allowed = [page + '.html', page + '.js', 'remote.css']
    if (req.headers.host !== address() || req.method !== 'GET' || !allowed.includes(path)) {
      res.writeHead(404, headers).end()
      return
    }
    res.writeHead(200, { ...headers, 'Content-Type': mime[path.split('.').pop()] + '; charset=utf-8' })
    res.end(assets[path])
  })
  server.on('upgrade', (req, socket, head) => {
    const origin = (tls ? 'https://' : 'http://') + address()
    if (req.url !== '/connect' || req.headers.host !== address() || req.headers.origin !== origin || wss.clients.size >= 12) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    wss.handleUpgrade(req, socket, head, client => {
      client.alive = true
      client.on('pong', () => { client.alive = true })
      client.on('error', () => client.terminate())
      socketHandler(client)
    })
  })
  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (!client.alive) client.terminate()
      else {
        client.alive = false
        client.ping()
        if (page === 'desktop') send(client, { type: 'check-target' })
      }
    }
  }, 3000).unref()
  return {
    listen: () => new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(port, host, () => resolve((tls ? 'https://' : 'http://') + address()))
    }),
    close: () => {
      clearInterval(heartbeat)
      for (const client of wss.clients) client.terminate()
      wss.close()
      if (server.listening) server.close()
    }
  }
}

function receive(client, handler) {
  client.on('message', (data, binary) => {
    if (binary) return client.close(1003)
    let message
    try { message = JSON.parse(data.toString()) } catch { return client.close(1007) }
    if (!message || typeof message !== 'object' || Array.isArray(message)) return client.close(1007)
    handler(message)
  })
}

export async function startRemote({ host, port = 4178, desktopPort = 4178, tls }) {
  let secret = token()
  let pairedPhone
  let desktop
  let target = 'offline'
  let lastAction = -Infinity
  let pending
  let nextRequest = 0
  let phoneUrl

  function publish() {
    send(desktop, { type: 'state', paired: !!pairedPhone, target })
    send(pairedPhone, { type: 'state', target })
  }

  function finish(result) {
    if (!pending) return
    clearTimeout(pending.timer)
    send(pending.phone, { type: 'result', id: pending.id, result })
    pending = undefined
  }

  async function showPairing(socket) {
    const url = phoneUrl + '/#' + secret
    const qr = await QRCode.toDataURL(url, { width: 300, margin: 4, errorCorrectionLevel: 'M' })
    if (url.endsWith('#' + secret)) send(socket, { type: 'pairing', qr, url })
  }

  const phoneServer = makeServer({ host, port, tls, page: 'phone', socketHandler(client) {
    let authenticated = false
    let lastId = 0
    const authTimer = setTimeout(() => client.close(4001), 2500)
    client.on('close', () => {
      clearTimeout(authTimer)
      if (pairedPhone === client) {
        pairedPhone = undefined
        publish()
      }
    })
    receive(client, message => {
      if (!authenticated) {
        if (message.type !== 'pair' || typeof message.token !== 'string' || !/^[\w-]{43}$/.test(message.token) ||
          !timingSafeEqual(Buffer.from(message.token), Buffer.from(secret))) return client.close(4001)
        if (pairedPhone?.readyState === WebSocket.OPEN) return client.close(4009)
        clearTimeout(authTimer)
        authenticated = true
        pairedPhone = client
        send(client, { type: 'paired' })
        publish()
        return
      }
      if (client !== pairedPhone) return
      if (message.type === 'ping') return send(client, { type: 'pong' })
      const { id, action } = message
      if (message.type !== 'command' || !actions.has(action) || !Number.isSafeInteger(id) || id <= lastId) return
      lastId = id
      const now = performance.now()
      if (target !== 'ready' || desktop?.readyState !== WebSocket.OPEN) {
        return send(client, { type: 'result', id, result: target })
      }
      if (pending || now - lastAction < 650) return send(client, { type: 'result', id, result: 'cooldown' })
      lastAction = now
      const request = ++nextRequest
      pending = { phone: client, id, request, timer: setTimeout(() => finish('timeout'), 1800) }
      send(desktop, { type: 'command', request, action, deadline: Date.now() + 1500 })
    })
  } })

  const desktopServer = makeServer({ host: '127.0.0.1', port: desktopPort, page: 'desktop', socketHandler(client) {
    if (desktop?.readyState === WebSocket.OPEN) return client.close(4009)
    desktop = client
    target = 'unbound'
    showPairing(client).catch(() => client.close(1011))
    publish()
    client.on('close', () => {
      if (desktop !== client) return
      desktop = undefined
      target = 'offline'
      finish('offline')
      publish()
    })
    receive(client, message => {
      if (desktop !== client) return
      if (message.type === 'target' && ['unbound', 'not-presenting', 'ready'].includes(message.target)) {
        if (target !== message.target) {
          target = message.target
          publish()
        }
      } else if (message.type === 'result' && pending?.request === message.request && results.has(message.result)) {
        finish(message.result)
      } else if (message.type === 'reset') {
        secret = token()
        const oldPhone = pairedPhone
        pairedPhone = undefined
        finish('expired')
        oldPhone?.close(4001)
        showPairing(client).catch(() => client.close(1011))
        publish()
      }
    })
  } })

  function close() { desktopServer.close(); phoneServer.close() }
  try {
    phoneUrl = await phoneServer.listen()
    const desktopUrl = await desktopServer.listen()
    return { desktopUrl, phoneUrl, close }
  } catch (error) {
    close()
    throw error
  }
}
