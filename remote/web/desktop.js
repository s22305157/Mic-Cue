const status = document.querySelector('#status')
const phoneStatus = document.querySelector('#phone-status')
const qr = document.querySelector('#qr')
const reset = document.querySelector('#reset')
const targetLabels = {
  offline: '控制台離線',
  unbound: '等待指定 Google Slides 分頁',
  'not-presenting': '等待開始投影',
  ready: '簡報已就緒'
}
let socket
let nextProbe = 0
let lastProbe = 0
let probeTimer

function relay(request, message) {
  window.postMessage({ channel: 'mic-cue-desktop', request, message }, location.origin)
}
function probe() {
  if (socket?.readyState !== WebSocket.OPEN) return
  const request = 'probe:' + ++nextProbe
  relay(request, { type: 'probe' })
  clearTimeout(probeTimer)
  probeTimer = setTimeout(() => send({ type: 'target', target: 'unbound' }), 1200)
}
function send(message) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message))
}
window.addEventListener('message', event => {
  if (event.source !== window || event.origin !== location.origin || event.data?.channel !== 'mic-cue-extension') return
  const { request, result } = event.data
  if (typeof request === 'string' && request.startsWith('probe:')) {
    const id = Number(request.slice(6))
    if (id < lastProbe) return
    lastProbe = id
    clearTimeout(probeTimer)
    send({ type: 'target', target: result in targetLabels ? result : 'unbound' })
  } else if (Number.isSafeInteger(request)) {
    send({ type: 'result', request, result })
  }
})

function connect() {
  const connection = new WebSocket('ws://' + location.host + '/connect')
  socket = connection
  connection.addEventListener('open', probe)
  connection.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    if (message.type === 'pairing') {
      qr.src = message.qr
      qr.hidden = false
      reset.disabled = false
    } else if (message.type === 'state') {
      status.textContent = targetLabels[message.target]
      status.dataset.ready = message.target === 'ready'
      phoneStatus.textContent = message.paired ? '手機已配對' : '等待手機配對'
    } else if (message.type === 'command') {
      relay(message.request, { type: 'command', action: message.action, deadline: message.deadline })
    } else if (message.type === 'check-target') {
      probe()
    }
  })
  connection.addEventListener('close', event => {
    clearTimeout(probeTimer)
    qr.hidden = true
    reset.disabled = true
    status.dataset.ready = 'false'
    status.textContent = event.code === 4009 ? '另一個控制台已開啟，請先關閉它，再重新整理這頁。' : '控制台離線，正在重連…'
    phoneStatus.textContent = ''
    if (event.code !== 4009) setTimeout(connect, 1200)
  })
}
reset.addEventListener('click', () => send({ type: 'reset' }))
connect()
