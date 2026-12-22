const maxLength = 1024
const domainLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i
const publicSuffix = /^(?:[a-z]{2,63}|xn--[a-z0-9-]+)$/i
const privateSuffix = /^(?:alt|arpa|corp|example|home|internal|invalid|lan|local|localdomain|localhost|onion|test)$/i
const githubPath = /^\/([a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)\/([a-z0-9_.-]{1,104})(?:\/(?:tree|commit)\/([a-f0-9]{40}))?\/?$/i

function invalid(message) {
  return Object.assign(new Error(message), {status:400})
}

export function worldSourceUrl(value) {
  if (value === undefined || value === null || value === '') return
  if (typeof value !== 'string' || value.length > maxLength || !value.isWellFormed()) {
    throw invalid('Enter a public HTTPS link up to 1,024 characters.')
  }
  const input = value.trim()
  if (!input) return
  const authority = /^https:\/\/([^/?#]+)/i.exec(input)?.[1]
  if (!authority || /[\s\\\p{Cc}\p{Bidi_Control}]/u.test(input)) {
    throw invalid('Enter a public HTTPS link.')
  }
  if (/[@:]/.test(authority) || /[?#]/.test(input)) {
    throw invalid('Use a link without credentials, a port, a query, or a fragment.')
  }
  if (!/^[a-z0-9.-]+$/i.test(authority)) {
    throw invalid('Enter a public website hostname.')
  }
  let url
  try {
    url = new URL(input)
  } catch {
    throw invalid('Enter a public HTTPS link.')
  }
  const labels = url.hostname.split('.')
  const suffix = labels.at(-1)
  if (url.hostname.length > 253 || labels.length < 2 || !publicSuffix.test(suffix) ||
    privateSuffix.test(suffix) || !labels.every(label => domainLabel.test(label))) {
    throw invalid('Enter a public website hostname.')
  }
  if (['worldneverends.com','www.worldneverends.com'].includes(url.hostname)) {
    let path
    try {path=decodeURIComponent(url.pathname)} catch {throw invalid('Enter a valid reference link.')}
    if (/^\/(?:preview|share)(?:\/|$)/i.test(path)) throw invalid('Use a public reference link.')
  }
  if (url.hostname === 'github.com' || url.hostname === 'www.github.com') {
    const path = input.slice('https://'.length + authority.length)
    const [, owner, name, revision] = githubPath.exec(path) ?? []
    const repo = name?.replace(/\.git$/i, '')
    if (!repo || repo.length > 100 || repo === '.' || repo === '..' || /\.git$/i.test(repo) ||
      owner.includes('--') || (revision && repo !== name)) {
      throw invalid('Paste a GitHub repository URL, or use /commit/ or /tree/ followed by the full 40-character commit SHA.')
    }
    return {kind:'github', url:'https://github.com/' + owner + '/' + repo + (revision ? '/tree/' + revision.toLowerCase() : '')}
  }
  if (url.href.length > maxLength) throw invalid('Enter a public HTTPS link up to 1,024 characters.')
  return {kind:'website', url:url.href}
}
