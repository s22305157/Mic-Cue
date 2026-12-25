if (location.href === 'http://127.0.0.1:4178/') {
  window.addEventListener('message', async event => {
    if (event.source !== window || event.origin !== location.origin || event.data?.channel !== 'mic-cue-desktop') return
    const { request, message } = event.data
    try {
      const result = await chrome.runtime.sendMessage(message)
      window.postMessage({ channel: 'mic-cue-extension', request, result }, location.origin)
    } catch {
      window.postMessage({ channel: 'mic-cue-extension', request, result: 'unbound' }, location.origin)
    }
  })
}
