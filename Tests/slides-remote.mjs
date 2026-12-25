import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { WebSocket } from '../remote/node_modules/ws/wrapper.mjs'
import { startRemote } from '../remote/server.mjs'

const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

function open(t, base, origin = base) {
  const socket = new WebSocket(base.replace('http:', 'ws:') + '/connect', { origin })
  socket.on('error', () => {})
  t.after(() => socket.terminate())
  const queue = []
  socket.on('message', data => queue.push(JSON.parse(data)))
  return {
    socket,
    send: message => socket.send(JSON.stringify(message)),
    async get(type) {
      for (let attempt = 0; attempt < 150; attempt++) {
        const index = queue.findIndex(message => message.type === type)
        if (index >= 0) return queue.splice(index, 1)[0]
        await wait(10)
      }
      throw new Error('No ' + type + ' message')
    }
  }
}

test('LAN dispatch, QR pairing, target gating, repeat protection, reconnect and revoke', async t => {
  const remote = await startRemote({ host: '127.0.0.1', port: 0, desktopPort: 0 })
  t.after(remote.close)
  const { phoneUrl, desktopUrl } = remote
  assert.equal((await fetch(phoneUrl)).status, 200)
  assert.equal((await fetch(phoneUrl + '/desktop.html')).status, 404)
  assert.equal((await fetch(desktopUrl + '/phone.html')).status, 404)
  assert.equal((await fetch(phoneUrl + '/server.mjs')).status, 404)

  const crossOrigin = open(t, phoneUrl, 'http://example.test')
  assert.match((await once(crossOrigin.socket, 'error'))[0].message, /403/)
  const desktop = open(t, desktopUrl)
  const pairing = await desktop.get('pairing')
  assert.match(pairing.qr, /^data:image\/png;base64,/)
  assert.ok(pairing.url.startsWith(phoneUrl + '/#'))
  const credential = new URL(pairing.url).hash.slice(1)
  assert.equal(credential.length, 43)

  const rejected = open(t, phoneUrl)
  await once(rejected.socket, 'open')
  rejected.send({ type: 'pair', token: 'invalid' })
  assert.equal((await once(rejected.socket, 'close'))[0], 4001)

  const phone = open(t, phoneUrl)
  await once(phone.socket, 'open')
  phone.send({ type: 'pair', token: credential })
  await phone.get('paired')
  assert.equal((await phone.get('state')).target, 'unbound')
  phone.send({ type: 'command', id: 1, action: 'next' })
  assert.equal((await phone.get('result')).result, 'unbound')

  const secondPhone = open(t, phoneUrl)
  await once(secondPhone.socket, 'open')
  secondPhone.send({ type: 'pair', token: credential })
  assert.equal((await once(secondPhone.socket, 'close'))[0], 4009)

  desktop.send({ type: 'target', target: 'ready' })
  assert.equal((await phone.get('state')).target, 'ready')
  phone.send({ type: 'command', id: 2, action: 'next' })
  phone.send({ type: 'command', id: 2, action: 'next' })
  phone.send({ type: 'command', id: 3, action: 'previous' })
  const command = await desktop.get('command')
  assert.equal(command.action, 'next')
  assert.equal((await phone.get('result')).result, 'cooldown')
  desktop.send({ type: 'result', result: 'ok', request: command.request })
  assert.deepEqual(await phone.get('result'), { type: 'result', id: 2, result: 'ok' })
  await wait(680)
  phone.send({ type: 'command', id: 4, action: 'play' })
  const play = await desktop.get('command')
  assert.equal(play.action, 'play')
  assert.ok(play.request > command.request, 'duplicates did not occupy the command lane')
  desktop.send({ type: 'result', result: 'ok', request: play.request })
  assert.equal((await phone.get('result')).id, 4)

  phone.socket.close()
  await once(phone.socket, 'close')
  const reconnected = open(t, phoneUrl)
  await once(reconnected.socket, 'open')
  reconnected.send({ type: 'pair', token: credential })
  await reconnected.get('paired')
  assert.equal((await reconnected.get('state')).target, 'ready')
  desktop.send({ type: 'reset' })
  assert.equal((await once(reconnected.socket, 'close'))[0], 4001)
  const rotated = await desktop.get('pairing')
  assert.notEqual(rotated.url, pairing.url)
  const revoked = open(t, phoneUrl)
  await once(revoked.socket, 'open')
  revoked.send({ type: 'pair', token: credential })
  assert.equal((await once(revoked.socket, 'close'))[0], 4001)
})

test('Slides adapter scopes commands, respects boundaries and verifies media state', async () => {
  let moves = 0
  const bounds = { width: 100, height: 100 }
  const button = disabled => ({ click: () => { moves++ }, getAttribute: () => String(disabled) })
  const document = {
    querySelector: selector => ({
      '.punch-viewer-navbar-prev': button(true),
      '.punch-viewer-navbar-next': button(false)
    })[selector],
    querySelectorAll: () => [audio]
  }
  const audio = {
    paused: true,
    play() { this.paused = false; return Promise.resolve() },
    pause() { this.paused = true },
    getClientRects: () => [bounds],
    getBoundingClientRect: () => bounds,
    ownerDocument: { defaultView: { getComputedStyle: () => ({ visibility: 'visible' }) } }
  }
  const location = { href: 'https://docs.google.com/presentation/d/test/present' }
  const context = { document, location, URL, setTimeout, clearTimeout }
  const script = readFileSync(new URL('../remote/extension/slides.js', import.meta.url), 'utf8')
  const run = runInNewContext(script + '\ncontrolSlides', context)
  assert.equal(await run('test', 'probe'), 'ready')
  assert.equal(await run('different', 'next', Date.now() + 1000), 'not-presenting')
  assert.equal(await run('test', 'next', Date.now() - 1000), 'expired')
  assert.equal(await run('test', 'previous', Date.now() + 1000), 'boundary')
  assert.equal(moves, 0)
  assert.equal(await run('test', 'next', Date.now() + 1000), 'ok')
  assert.equal(moves, 1)
  assert.equal(await run('test', 'play', Date.now() + 1000), 'ok')
  assert.equal(audio.paused, false)
  assert.equal(await run('test', 'pause', Date.now() + 1000), 'ok')
  assert.equal(audio.paused, true)
  audio.play = function () {
    this.paused = false
    return new Promise(() => {})
  }
  assert.equal(await run('test', 'play', Date.now() + 30), 'expired')
  assert.equal(audio.paused, true, 'a timed-out play request is canceled')
  location.href = 'https://example.test/presentation/d/test/present'
  assert.equal(await run('test', 'next', Date.now() + 1000), 'not-presenting')
  assert.equal(moves, 1)
})
