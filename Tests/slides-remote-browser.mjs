import assert from 'node:assert/strict'
import { chromium } from '../remote/node_modules/playwright-core/index.mjs'
import { WebSocket } from '../remote/node_modules/ws/wrapper.mjs'
import { startRemote } from '../remote/server.mjs'

const remote = await startRemote({ host: '127.0.0.1', port: 0, desktopPort: 0 })
const desktop = new WebSocket(remote.desktopUrl.replace('http:', 'ws:') + '/connect', { origin: remote.desktopUrl })
const actions = []
const pairing = new Promise((resolve, reject) => {
  desktop.on('error', reject)
  desktop.on('message', raw => {
    const message = JSON.parse(raw.toString())
    if (message.type === 'pairing') resolve(message.url)
    if (message.type === 'command') {
      actions.push(message.action)
      desktop.send(JSON.stringify({ type: 'result', request: message.request, result: 'ok' }))
    }
  })
})
let browser
try {
  const url = await pairing
  browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 390, height: 660 }, isMobile: true, hasTouch: true })
  await page.addInitScript(() => {
    window.WebSocket = class extends WebSocket {
      constructor(url) {
        super(url)
        window.disconnectTestSocket = () => this.close(4012, 'test disconnect')
      }
    }
  })
  await page.goto(url)
  await page.getByText('手機已連線，等待指定簡報').waitFor()
  const next = page.getByRole('button', { name: '下一頁' })
  assert.equal(await next.isDisabled(), true)
  desktop.send(JSON.stringify({ type: 'target', target: 'ready' }))
  await page.getByText('已連線 · 簡報就緒').waitFor()

  for (const [width, height] of [[390, 660], [320, 460], [844, 320], [568, 290]]) {
    await page.setViewportSize({ width, height })
    const layout = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      buttons: [...document.querySelectorAll('button')].map(button => {
        const rect = button.getBoundingClientRect()
        return { top: rect.top, left: rect.left, right: rect.right, bottom: rect.bottom, height: rect.height, width: rect.width }
      })
    }))
    assert.ok(layout.width <= width && layout.height <= height, JSON.stringify(layout))
    assert.ok(layout.buttons.every(rect => rect.width >= 80 && rect.height >= 68))
    for (const [index, rect] of layout.buttons.entries()) {
      for (const other of layout.buttons.slice(index + 1)) {
        assert.ok(rect.right + 11 <= other.left || other.right + 11 <= rect.left ||
          rect.bottom + 11 <= other.top || other.bottom + 11 <= rect.top)
      }
    }
  }

  const pair = await next.boundingBox()
  assert.ok(pair)
  await page.touchscreen.tap(pair.x + pair.width / 2, pair.y + pair.height / 2)
  await page.touchscreen.tap(pair.x + pair.width / 2, pair.y + pair.height / 2)
  await page.getByText('已送出下一頁').waitFor()
  assert.deepEqual(actions, ['next'])

  await page.evaluate(() => window.disconnectTestSocket())
  await page.getByText('已斷線，正在重新連線…').waitFor()
  assert.equal(await next.isDisabled(), true)
  await page.getByText('已連線 · 簡報就緒').waitFor()
  assert.deepEqual(actions, ['next'])
  for (const [name, action] of [['上一頁', 'previous'], ['播放音檔', 'play'], ['暫停音檔', 'pause']]) {
    await new Promise(resolve => setTimeout(resolve, 720))
    await page.getByRole('button', { name, exact: true }).tap()
    await page.waitForFunction(expected => document.querySelector('#feedback').textContent === expected,
      { previous: '已送出上一頁', play: '音檔播放中', pause: '音檔已暫停' }[action])
  }
  assert.deepEqual(actions, ['next', 'previous', 'play', 'pause'])
  console.log('Chromium: four touch viewports, one command per double tap, reconnect without replay, and all four command routes passed.')
} finally {
  desktop.terminate()
  remote.close()
  await browser?.close()
}
