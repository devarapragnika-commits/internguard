const DESCRIPTION_SELECTORS = [
  '#job-details',
  '.jobs-description__content',
  '.jobs-description-content__text',
  '.show-more-less-html__markup',
  '.jobs-box__html-content',
  '#jobDescriptionText',
  '.jobsearch-jobDescriptionText',
  '.jobsearch-JobComponent-description',
  '[data-testid="jobsearch-JobComponent-description"]',
]
const TITLE_SELECTOR = '.job-details-jobs-unified-top-card__job-title, .jobsearch-JobInfoHeader-title'
const MESSAGES = '.msg-s-event-listitem__body, .msg-s-event-listitem__message-bubble'
const MORE_BUTTONS = 'button.jobs-description__footer-button, button.show-more-less-html__button--more'
const BOARD_HOSTS = ['linkedin.com', 'lnkd.in', 'licdn.com', 'indeed.com']
const MAX_LISTING_CHARS = 15000
const MIN_BLOCK_CHARS = 40

function cleanText(value) {
  return String(value || '')
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim()
}

function mergeTitle(title, body) {
  const heading = cleanText(title)
  const text = cleanText(body)
  if (heading && text) {
    if (text.toLowerCase().startsWith(heading.toLowerCase())) {
      return text
    }
    return `${heading}\n\n${text}`
  }
  return text || heading
}

function isBoardLink(href) {
  try {
    const host = new URL(href, location.href).hostname.toLowerCase()
    return BOARD_HOSTS.some((board) => host === board || host.endsWith(`.${board}`))
  } catch (error) {
    return true
  }
}

function externalLinks(node, text) {
  const found = []
  if (!node || !node.querySelectorAll) {
    return found
  }
  node.querySelectorAll('a[href]').forEach((anchor) => {
    const href = (anchor.href || '').replace(/[.,);]+$/, '')
    if (!/^https?:\/\//i.test(href) || isBoardLink(href)) {
      return
    }
    if (text.includes(href) || found.includes(href)) {
      return
    }
    found.push(href)
  })
  return found
}

function withLinks(node, text) {
  const links = externalLinks(node, text)
  if (!links.length) {
    return text
  }
  return `${text}\n${links.join('\n')}`
}

function queryAllDeep(selector, root) {
  const scope = root || document
  const found = Array.from(scope.querySelectorAll(selector))
  scope.querySelectorAll('*').forEach((node) => {
    if (node.shadowRoot) {
      queryAllDeep(selector, node.shadowRoot).forEach((match) => found.push(match))
    }
  })
  return found
}

function isAuthPage() {
  return /secure\.indeed\.com/i.test(location.hostname) && /\/auth/i.test(location.pathname)
}

function isSearchList() {
  if (/viewjob|[?&]jk=|\/jobs\/view\//i.test(location.href)) {
    return false
  }
  return /indeed\.com$/i.test(location.hostname) && /\/jobs/i.test(location.pathname)
}

function bestDescription() {
  let bestNode = null
  let bestText = ''
  DESCRIPTION_SELECTORS.forEach((selector) => {
    queryAllDeep(selector).forEach((node) => {
      const text = cleanText(node.textContent || '')
      if (text.length >= MIN_BLOCK_CHARS && text.length > bestText.length) {
        bestNode = node
        bestText = text
      }
    })
  })
  return { node: bestNode, text: bestText }
}

function expandDescription() {
  let clicked = false
  queryAllDeep(`${MORE_BUTTONS}, button`).forEach((button) => {
    const label = `${button.getAttribute('aria-label') || ''} ${button.textContent || ''}`.toLowerCase()
    const specific = MORE_BUTTONS.split(', ').some((selector) => button.matches(selector))
    const showMore = label.includes('show more') && !label.includes('job')
    if (!specific && !showMore) {
      return
    }
    if (label.includes('less')) {
      return
    }
    button.click()
    clicked = true
  })
  return clicked
}

function extractListingText() {
  if (isAuthPage()) {
    return ''
  }
  const titleEl = queryAllDeep(TITLE_SELECTOR)[0] || queryAllDeep('h1')[0]
  const title = titleEl ? titleEl.textContent || '' : ''
  const description = bestDescription()
  if (description.node) {
    return mergeTitle(title, withLinks(description.node, description.text)).slice(0, MAX_LISTING_CHARS)
  }
  if (isSearchList()) {
    return ''
  }
  const messages = Array.from(queryAllDeep(MESSAGES))
    .map((node) => cleanText(node.textContent || ''))
    .filter((text) => text.length >= 20)
  if (messages.length) {
    const nodes = Array.from(queryAllDeep(MESSAGES))
    const body = messages.join('\n\n')
    const linked = nodes.reduce((text, node) => withLinks(node, text), body)
    return mergeTitle(title, linked).slice(0, MAX_LISTING_CHARS)
  }
  const main = document.querySelector('main, [role="main"]')
  const fallback = main ? main.innerText || '' : ''
  if (cleanText(fallback).length >= MIN_BLOCK_CHARS) {
    return mergeTitle(title, withLinks(main, fallback)).slice(0, MAX_LISTING_CHARS)
  }
  return mergeTitle(title, '').slice(0, MAX_LISTING_CHARS)
}

function showListingCard(scored) {
  if (!scored || (typeof scored.score !== 'number' && !scored.note)) {
    return
  }
  let card = document.getElementById('internguard-listing-card')
  if (!card) {
    card = document.createElement('div')
    card.id = 'internguard-listing-card'
    card.setAttribute('role', 'status')
    document.documentElement.appendChild(card)
  }
  card.style.cssText = [
    'position:fixed',
    'top:16px',
    'right:16px',
    'z-index:2147483647',
    'width:320px',
    'max-height:280px',
    'overflow:auto',
    'padding:12px 14px',
    'border:1px solid #e2e8f0',
    'border-radius:8px',
    'background:#fff',
    'color:#0f172a',
    'box-shadow:0 8px 24px rgba(15,23,42,.18)',
    'font-family:system-ui,Segoe UI,Roboto,sans-serif',
    'font-size:13px',
  ].join(';')
  const band = scored.band === 'high' || scored.band === 'medium' ? scored.band : 'low'
  const label = band === 'high' ? 'HIGH RISK' : band === 'medium' ? 'MEDIUM RISK' : 'LOW RISK'
  card.textContent = ''
  const title = document.createElement('p')
  title.style.margin = '0'
  title.style.fontWeight = '700'
  title.textContent =
    typeof scored.score === 'number' ? `InternGuard ${scored.score}/100 — ${label}` : 'InternGuard'
  card.appendChild(title)
  if (typeof scored.score !== 'number') {
    const note = document.createElement('p')
    note.style.margin = '8px 0 0'
    note.textContent = scored.note
    card.appendChild(note)
    return
  }
  const reasons = Array.isArray(scored.reasons) ? scored.reasons : []
  if (reasons.length) {
    const list = document.createElement('ul')
    list.style.margin = '8px 0 0'
    list.style.paddingLeft = '18px'
    reasons.forEach((reason) => {
      const item = document.createElement('li')
      item.textContent = reason
      list.appendChild(item)
    })
    card.appendChild(list)
  }
  if (scored.recommendation) {
    const note = document.createElement('p')
    note.style.margin = '8px 0 0'
    note.textContent = scored.recommendation
    card.appendChild(note)
  }
}

function readFrame() {
  return {
    href: location.href,
    host: location.hostname,
    text: extractListingText(),
    hasJob: Boolean(bestDescription().node),
    auth: isAuthPage(),
  }
}

globalThis.__igPrepareListing = expandDescription
globalThis.__igReadFrame = readFrame
globalThis.__igShowListing = showListingCard

if (!globalThis.__igListingBound) {
  globalThis.__igListingBound = true
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message) {
      return
    }
    if (message.type === 'show-listing-score') {
      showListingCard(message.scored)
      sendResponse({ ok: true })
      return
    }
    if (message.type !== 'get-listing-text') {
      return
    }
    const expanded = expandDescription()
    const reply = () => sendResponse({ ok: true, text: extractListingText() })
    if (!expanded) {
      reply()
      return true
    }
    setTimeout(reply, 100)
    return true
  })
}

if (window === window.top && /indeed\.com|linkedin\.com/i.test(location.hostname)) {
  if (isAuthPage()) {
    showListingCard({
      note: 'Indeed is asking you to sign in. Sign in, open the job, then click the InternGuard icon.',
    })
  } else if (!document.getElementById('internguard-listing-card')) {
    showListingCard({ note: 'Click the InternGuard icon to score this listing.' })
  }
}
