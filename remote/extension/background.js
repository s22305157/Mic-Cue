importScripts('slides.js')

const consoleUrl = 'http://127.0.0.1:4178/'
const actions = new Set(['previous', 'next', 'play', 'pause'])
const deckPath = /^\/presentation\/(?:u\/\d+\/)?d\/([\w-]+)\/(?:edit|present|localpresent)\/?$/

function deckId(value) {
  try {
    const url = new URL(value)
    if (url.origin === 'https://docs.google.com') return url.pathname.match(deckPath)?.[1]
  } catch {}
}

chrome.action.onClicked.addListener(async tab => {
  const deck = deckId(tab.url)
  if (!deck) return
  const { selected } = await chrome.storage.session.get('selected')
  if (selected && selected.tabId !== tab.id) {
    await chrome.action.setBadgeText({ tabId: selected.tabId, text: '' }).catch(() => {})
  }
  await chrome.storage.session.set({ selected: { tabId: tab.id, deck } })
  await chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#00533c' })
  await chrome.action.setBadgeText({ tabId: tab.id, text: 'ON' })
})

async function control(message) {
  const probe = message.type === 'probe'
  if (!probe && (message.type !== 'command' || !actions.has(message.action) ||
    !Number.isFinite(message.deadline) || message.deadline < Date.now())) return 'expired'
  const { selected } = await chrome.storage.session.get('selected')
  if (!selected) return 'unbound'
  try {
    const tab = await chrome.tabs.get(selected.tabId)
    if (deckId(tab.url) !== selected.deck) return 'unbound'
    const [response] = await chrome.scripting.executeScript({
      target: { tabId: selected.tabId },
      func: controlSlides,
      args: [selected.deck, probe ? 'probe' : message.action, probe ? null : message.deadline]
    })
    return response?.result ?? 'not-presenting'
  } catch {
    return 'not-presenting'
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.frameId !== 0 || sender.url !== consoleUrl || !message || typeof message !== 'object') return
  control(message).then(reply, () => reply('unavailable'))
  return true
})
