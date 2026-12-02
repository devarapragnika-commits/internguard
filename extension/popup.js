const API_BASE = 'http://127.0.0.1:8000'
const listEl = document.getElementById('list')
const gmailListEl = document.getElementById('gmail-list')
const gmailHeadingEl = document.getElementById('gmail-heading')
const listingResultEl = document.getElementById('listing-result')
const listingDetailEl = document.getElementById('listing-detail')
const statusEl = document.getElementById('status')

function bandLabel(band) {
  if (band === 'high') {
    return 'HIGH RISK'
  }
  if (band === 'medium') {
    return 'MEDIUM RISK'
  }
  return 'LOW RISK'
}

function escapeText(value) {
  const node = document.createElement('div')
  node.textContent = value == null ? '' : String(value)
  return node.innerHTML
}

function detailHtml(row) {
  const reasons =
    row.reasons && row.reasons.length
      ? `<ul>${row.reasons.map((reason) => `<li>${escapeText(reason)}</li>`).join('')}</ul>`
      : '<p>No risk flags found.</p>'
  return `
    <h2>RISK SCORE: ${escapeText(row.score)}/100 — ${escapeText(bandLabel(row.band))}</h2>
    ${reasons}
    <p>${escapeText(row.recommendation)}</p>
  `
}

function renderList(messages, target) {
  target.innerHTML = ''
  messages.forEach((row) => {
    const item = document.createElement('li')
    const button = document.createElement('button')
    const detail = document.createElement('section')
    button.type = 'button'
    button.className = 'row'
    button.innerHTML = `
      <span class="badge ${escapeText(row.band)}">${escapeText(row.band)}</span>
      <span>
        <span class="subject">${escapeText(row.subject)}</span>
        <span class="from">${escapeText(row.from_name ? `${row.from_name} <${row.from_address}>` : row.from_address)}</span>
        ${row.attachments && row.attachments.length ? `<span class="files">${escapeText(row.attachments.join(', '))}</span>` : ''}
      </span>
    `
    detail.className = 'detail'
    detail.hidden = true
    detail.innerHTML = detailHtml(row)
    button.addEventListener('click', () => {
      const wasOpen = !detail.hidden
      target.querySelectorAll('.row').forEach((node) => node.classList.remove('selected'))
      target.querySelectorAll('.detail').forEach((node) => {
        node.hidden = true
      })
      if (!wasOpen) {
        button.classList.add('selected')
        detail.hidden = false
      }
    })
    item.appendChild(button)
    item.appendChild(detail)
    target.appendChild(item)
  })
}

function isListingUrl(url) {
  if (!url) {
    return false
  }
  return url.includes('linkedin.com') || url.includes('indeed.com')
}

function showListingScore(scored, tabId) {
  listingResultEl.hidden = false
  listingDetailEl.innerHTML = detailHtml(scored)
  statusEl.textContent =
    'This listing was scored from the text already on the page. It is not stored.'
  if (tabId) {
    chrome.tabs.sendMessage(tabId, { type: 'show-listing-score', scored })
  }
}

function showPageNote(tabId, note) {
  chrome.scripting.executeScript(
    {
      target: { tabId },
      func: (payload) => {
        if (globalThis.__igShowListing) {
          globalThis.__igShowListing(payload)
        }
      },
      args: [{ note }],
    },
    () => {}
  )
}

function scoreListingText(text, tabId) {
  const message = (text || '').trim()
  if (!message) {
    statusEl.textContent = 'Open the full job description, then click InternGuard again.'
    showPageNote(tabId, 'Open one full Indeed job, then click the InternGuard icon again.')
    return
  }
  chrome.runtime.sendMessage(
    { type: 'score-and-show', tabId, text: message, path: '/analyze/text' },
    (response) => {
      if (chrome.runtime.lastError || !response || !response.ok) {
        statusEl.textContent = 'Start the InternGuard API on port 8000, then open this popup again.'
        return
      }
      showListingScore(response.data, tabId)
    }
  )
}

function pickFrame(frames) {
  const rows = (frames || []).map((frame) => frame && frame.result).filter((row) => row && row.href)
  const boards = rows.filter((row) => /linkedin\.com|indeed\.com/i.test(row.host || row.href))
  if (!boards.length) {
    return { kind: 'skip' }
  }
  const jobs = boards.filter((row) => row.hasJob && (row.text || '').trim())
  if (jobs.length) {
    jobs.sort((left, right) => right.text.length - left.text.length)
    return { kind: 'text', text: jobs[0].text }
  }
  if (boards.some((row) => row.auth)) {
    return { kind: 'auth' }
  }
  const longest = boards
    .map((row) => (row.text || '').trim())
    .filter(Boolean)
    .sort((left, right) => right.length - left.length)[0]
  if (longest) {
    return { kind: 'text', text: longest }
  }
  return { kind: 'open-job' }
}

function collectFrames(tabId, allFrames) {
  chrome.scripting.executeScript(
    {
      target: allFrames ? { tabId, allFrames: true } : { tabId },
      func: () => (globalThis.__igReadFrame ? globalThis.__igReadFrame() : null),
    },
    (frames) => {
      if (chrome.runtime.lastError) {
        statusEl.textContent = 'Refresh this listing, then click InternGuard again.'
        return
      }
      const picked = pickFrame(frames)
      if (picked.kind === 'skip') {
        return
      }
      if (picked.kind === 'auth') {
        statusEl.textContent =
          'Indeed is asking you to sign in. Open the job after you sign in, then click InternGuard again.'
        showPageNote(
          tabId,
          'Indeed is asking you to sign in. Sign in, open the job, then click the InternGuard icon.'
        )
        return
      }
      if (picked.kind === 'open-job') {
        statusEl.textContent = 'Open one full Indeed job, then click InternGuard again.'
        showPageNote(tabId, 'Open one full Indeed job, then click the InternGuard icon again.')
        return
      }
      scoreListingText(picked.text, tabId)
    }
  )
}

function prepareAndCollect(tabId, allFrames) {
  const target = allFrames ? { tabId, allFrames: true } : { tabId }
  chrome.scripting.executeScript(
    {
      target,
      func: () => (globalThis.__igPrepareListing ? globalThis.__igPrepareListing() : false),
    },
    () => setTimeout(() => collectFrames(tabId, allFrames), 300)
  )
}

function readListing(tabId) {
  if (!chrome.scripting) {
    statusEl.textContent = 'Refresh this listing, then click InternGuard again.'
    return
  }
  chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['listing.js'] }, () => {
    if (chrome.runtime.lastError) {
      chrome.scripting.executeScript({ target: { tabId }, files: ['listing.js'] }, () => {
        if (chrome.runtime.lastError) {
          statusEl.textContent = 'Refresh this listing, then click InternGuard again.'
          return
        }
        prepareAndCollect(tabId, false)
      })
      return
    }
    prepareAndCollect(tabId, true)
  })
}

function loadActiveTab() {
  if (typeof chrome === 'undefined' || !chrome.tabs) {
    return
  }
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0]
    if (!tab || !tab.id) {
      return
    }
    const url = tab.url || ''
    if (url.includes('mail.google.com')) {
      chrome.tabs.sendMessage(tab.id, { type: 'get-gmail-rows' }, (response) => {
        if (chrome.runtime.lastError || !response || !response.ok) {
          return
        }
        const messages = response.messages || []
        if (!messages.length) {
          return
        }
        gmailHeadingEl.hidden = false
        renderList(messages, gmailListEl)
        statusEl.textContent =
          'Gmail badges use subject, sender, and snippet already on the page. Opening a row here shows the same score and reasons.'
      })
    }
    if (!url || isListingUrl(url)) {
      readListing(tab.id)
    }
  })
}

fetch(`${API_BASE}/inbox`)
  .then((response) => {
    if (!response.ok) {
      throw new Error('Inbox request failed')
    }
    return response.json()
  })
  .then((data) => {
    statusEl.textContent = 'Sandbox inbox. Choose a row to see why it was flagged.'
    renderList(data.messages || [], listEl)
    loadActiveTab()
  })
  .catch(() => {
    statusEl.textContent = 'Start the InternGuard API on port 8000, then open this popup again.'
    loadActiveTab()
  })
