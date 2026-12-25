/* Injected into the selected tab. Keep this function independent of its caller. */
async function controlSlides(deck, action, deadline) {
  const isDeckMode = (href, modes) => {
    const url = new URL(href)
    const match = url.pathname.match(/^\/presentation\/(?:u\/\d+\/)?d\/([\w-]+)\/([\w-]+)\/?$/)
    return url.origin === 'https://docs.google.com' && match?.[1] === deck && modes.includes(match[2])
  }
  const visible = element => {
    if (!element?.getClientRects().length) return false
    const rect = element.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0 && element.ownerDocument.defaultView.getComputedStyle(element).visibility === 'visible'
  }

  let player
  if (isDeckMode(location.href, ['present', 'localpresent'])) {
    player = document
  } else if (isDeckMode(location.href, ['edit'])) {
    const frame = document.querySelector('iframe.punch-present-iframe')
    if (visible(frame) && frame.contentDocument && isDeckMode(frame.contentWindow.location.href, ['present', 'localpresent'])) {
      player = frame.contentDocument
    }
  }
  const previous = player?.querySelector('.punch-viewer-navbar-prev')
  const next = player?.querySelector('.punch-viewer-navbar-next')
  if (!previous || !next) return 'not-presenting'
  if (action === 'probe') return 'ready'
  if (Date.now() > deadline) return 'expired'

  if (action === 'previous' || action === 'next') {
    const button = action === 'previous' ? previous : next
    if (button.getAttribute('aria-disabled') === 'true') return 'boundary'
    button.click()
    return 'ok'
  }

  const choosePlayers = () => [...player.querySelectorAll('audio.sketchy-audio-player')].filter(visible)
  let players = choosePlayers()
  if (!players.length && action === 'play') {
    const audioIcons = [...player.querySelectorAll('.punch-viewer-page-wrapper [role="button"][aria-label]')]
      .filter(icon => visible(icon) && /^(?:音訊[。．]|Audio\b)/i.test(icon.getAttribute('aria-label')))
    if (audioIcons.length > 1) return 'ambiguous'
    const icon = audioIcons[0]
    if (!icon) return 'unavailable'
    icon.focus({ preventScroll: true })
    for (const type of ['keydown', 'keypress', 'keyup']) {
      icon.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }))
      players = choosePlayers()
      if (players.length) break
    }
    if (!players.length) return 'open-player'
  }
  if (players.length > 1) return 'ambiguous'
  const [audio] = players
  if (!audio) return 'open-player'
  if (action === 'pause') {
    audio.pause()
    return audio.paused ? 'ok' : 'unavailable'
  }
  if (!audio.paused) return 'ok'
  let timer
  try {
    const started = audio.play().then(() => true)
    const expired = new Promise(resolve => {
      timer = setTimeout(() => resolve(false), Math.max(0, deadline - Date.now()))
    })
    if (!await Promise.race([started, expired]) || Date.now() > deadline) {
      audio.pause()
      return 'expired'
    }
    return audio.paused ? 'unavailable' : 'ok'
  } catch {
    return 'blocked'
  } finally {
    clearTimeout(timer)
  }
}
