const API_BASE = 'http://127.0.0.1:8000'

function showScoreOnPage(tabId, scored) {
  if (!tabId) {
    return
  }
  chrome.scripting
    .executeScript({
      target: { tabId },
      func: (payload) => {
        if (globalThis.__igShowListing) {
          globalThis.__igShowListing(payload)
        }
      },
      args: [scored],
    })
    .catch(() => {})
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message) {
    return
  }
  if (message.type === 'score-and-show') {
    fetch(`${API_BASE}/analyze/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: message.text || '' }),
    })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok || typeof data.score !== 'number') {
          sendResponse({ ok: false })
          return
        }
        showScoreOnPage(message.tabId, data)
        sendResponse({ ok: true, data })
      })
      .catch(() => sendResponse({ ok: false }))
    return true
  }
  if (message.type !== 'score-list') {
    return
  }
  fetch(`${API_BASE}/analyze/list`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: message.messages || [] }),
  })
    .then(async (response) => {
      const data = await response.json().catch(() => ({}))
      sendResponse({ ok: response.ok, data })
    })
    .catch(() => {
      sendResponse({ ok: false, data: { detail: 'Start the InternGuard API on port 8000.' } })
    })
  return true
})
