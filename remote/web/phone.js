const status = document.querySelector('#status')
const feedback = document.querySelector('#feedback')
const wake = document.querySelector('#wake')
const buttons = [...document.querySelectorAll('[data-action]')]
const tokenKey = 'mic-cue-remote-pairing'
let token = location.hash.slice(1)
try {
  if (token) sessionStorage.setItem(tokenKey, token)
  else token = sessionStorage.getItem(tokenKey)
} catch {}
if (location.hash) history.replaceState(null, '', location.pathname)

const labels = {
  offline: '手機已連線，請開啟電腦控制台',
  unbound: '手機已連線，等待指定簡報',
  'not-presenting': '手機已連線，等待開始投影',
  unavailable: '目前頁沒有可操作的音檔。',
  'open-player': '請先在電腦上按投影片的音訊圖示，開啟播放器。',
  ambiguous: '目前有多個音訊播放器，請在電腦選擇。',
  blocked: '瀏覽器阻止播放，請在電腦上先按一次播放。',
  boundary: '已到簡報的第一頁或最後一頁。',
  timeout: '未收到執行結果，請先確認投影畫面。',
  expired: '指令已逾時，請先確認投影畫面。',
  cooldown: '操作間隔太短。'
}
const success = { previous: '已送出上一頁', next: '已送出下一頁', play: '音檔播放中', pause: '音檔已暫停' }
let paired = false
let target = 'offline'
let socket
let retry
let pingTimer
let lastPong = 0
let sequence = 0
let pending
let lastAction = -Infinity
let wakeLock
let wakeRequest = false

function update() {
  const ready = paired && target === 'ready'
  status.dataset.ready = ready
  if (paired) status.textContent = ready ? '已連線 · 簡報就緒' : labels[target]
  for (const button of buttons) {
    button.disabled = !ready
    button.setAttribute('aria-disabled', String(!ready || !!pending))
  }
}

async function keepAwake() {
  if (document.hidden || !paired || wakeLock || wakeRequest) return
  wake.hidden = false
  if (!navigator.wakeLock) {
    wake.textContent = '此連線無法保持螢幕常亮'
    return
  }
  wakeRequest = true
  try {
    const lock = await navigator.wakeLock.request('screen')
    if (!paired || document.hidden || lock.released) {
      await lock.release()
      return
    }
    wakeLock = lock
    wake.textContent = '螢幕常亮'
    lock.addEventListener('release', () => {
      if (wakeLock === lock) wakeLock = undefined
      wake.textContent = '螢幕常亮已解除'
    }, { once: true })
  } catch {
    wake.textContent = '目前無法保持螢幕常亮'
  } finally {
    wakeRequest = false
  }
}

function connect() {
  clearTimeout(retry)
  if (!token || socket) {
    if (!token) status.textContent = '請掃描電腦上的配對 QR Code'
    return
  }
  const connection = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/connect')
  socket = connection
  connection.addEventListener('open', () => {
    lastPong = performance.now()
    connection.send(JSON.stringify({ type: 'pair', token }))
    pingTimer = setInterval(() => {
      if (performance.now() - lastPong > 5000) connection.close()
      else if (connection.readyState === WebSocket.OPEN) connection.send('{"type":"ping"}')
    }, 1800)
  })
  connection.addEventListener('message', event => {
    const message = JSON.parse(event.data)
    if (message.type === 'paired') {
      paired = true
      feedback.textContent = ''
      update()
      keepAwake()
    } else if (message.type === 'pong') {
      lastPong = performance.now()
    } else if (message.type === 'state') {
      target = message.target
      update()
    } else if (pending && message.type === 'result' && message.id === pending.id) {
      feedback.textContent = message.result === 'ok' ? success[pending.action] : (labels[message.result] ?? '未能操作簡報。')
      clearTimeout(pending.timer)
      pending = undefined
      update()
    }
  })
  connection.addEventListener('close', event => {
    socket = undefined
    paired = false
    target = 'offline'
    clearInterval(pingTimer)
    if (pending) {
      clearTimeout(pending.timer)
      pending = undefined
      feedback.textContent = '連線中斷，請先確認投影畫面。'
    }
    wakeLock?.release().catch(() => {})
    wake.hidden = true
    update()
    if (event.code === 4001) {
      token = undefined
      try { sessionStorage.removeItem(tokenKey) } catch {}
      status.textContent = '配對已失效，請重新掃描電腦上的 QR Code'
      return
    }
    status.textContent = event.code === 4009 ? '電腦已有手機連線，等待連線釋放…' : '已斷線，正在重新連線…'
    retry = setTimeout(connect, event.code === 4009 ? 2200 : 700)
  })
}

for (const button of buttons) {
  let touch
  let rejectClick = false
  button.addEventListener('pointerdown', event => {
    if (!event.isPrimary) return
    rejectClick = false
    touch = { id: event.pointerId, x: event.clientX, y: event.clientY }
  })
  button.addEventListener('pointermove', event => {
    if (touch?.id === event.pointerId && Math.hypot(event.clientX - touch.x, event.clientY - touch.y) > 28) rejectClick = true
  })
  button.addEventListener('pointercancel', event => {
    if (touch?.id === event.pointerId) rejectClick = true
  })
  button.addEventListener('keydown', event => {
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault()
  })
  button.addEventListener('click', event => {
    const now = performance.now()
    if ((event.detail > 0 && rejectClick) || pending || now - lastAction < 680 || !paired ||
      target !== 'ready' || socket?.readyState !== WebSocket.OPEN) return
    if (now - lastPong > 5000) {
      socket.close()
      return
    }
    keepAwake()
    lastAction = now
    const id = ++sequence
    const action = button.dataset.action
    pending = { id, action, timer: setTimeout(() => {
      pending = undefined
      feedback.textContent = labels.timeout
      update()
    }, 2300) }
    update()
    socket.send(JSON.stringify({ type: 'command', id, action }))
  })
}
function resume() {
  if (document.hidden) return
  if (socket?.readyState === WebSocket.OPEN && performance.now() - lastPong > 5000) socket.close()
  else connect()
  keepAwake()
}
window.addEventListener('online', resume)
window.addEventListener('pageshow', resume)
document.addEventListener('visibilitychange', resume)
connect()
