import type { ChainHopForm, ChainImportForm, ChainSocks5Config, ChainSocks5HopConfig, ImportCandidate } from './helpers.types'
import { CHAIN_SOCKS5_PREFIX, DEFAULT_CHAIN_FIRST_HOP } from './helpers.types'

export function parseChainSocks5Config(proxyConfig: string): ChainSocks5Config | null {
  const cfg = proxyConfig.trim()
  if (!cfg.toLowerCase().startsWith(CHAIN_SOCKS5_PREFIX)) {
    return null
  }

  const encoded = cfg.slice(CHAIN_SOCKS5_PREFIX.length)
  if (!encoded) {
    return null
  }

  const normalizeHop = (raw: unknown): ChainSocks5HopConfig | null => {
    if (!raw || typeof raw !== 'object') return null
    const hop = raw as Record<string, unknown>
    const protocol = String(hop.protocol || '').trim().toLowerCase()
    if (protocol && protocol !== 'socks5' && protocol !== 'http') return null

    const server = String(hop.server || '').trim()
    if (!server) return null

    const portVal = Number(hop.port || 0)
    if (!Number.isInteger(portVal) || portVal < 1 || portVal > 65535) return null

    const username = String(hop.username || '').trim()
    const password = hop.password === undefined || hop.password === null ? '' : String(hop.password)
    if (password && !username) return null

    return {
      protocol: protocol === 'http' ? 'http' : 'socks5',
      server,
      port: portVal,
      username: username || undefined,
      password: password || undefined,
    }
  }

  try {
    const decoded = decodeURIComponent(encoded)
    const parsed = JSON.parse(decoded) as Record<string, unknown>
    const first = normalizeHop(parsed.first)
    const second = normalizeHop(parsed.second)
    if (!first || !second) return null

    const localPortRaw = parsed.localPort
    const localPortNum = localPortRaw === undefined || localPortRaw === null || localPortRaw === ''
      ? 0
      : Number(localPortRaw)
    if (!Number.isInteger(localPortNum) || localPortNum < 0 || localPortNum > 65535) return null

    return {
      first,
      second,
      localPort: localPortNum > 0 ? localPortNum : undefined,
    }
  } catch {
    return null
  }
}

export function toChainImportForm(proxyName: string, proxyConfig: string): ChainImportForm | null {
  const cfg = parseChainSocks5Config(proxyConfig)
  if (!cfg) {
    return null
  }

  return {
    proxyName,
    localPort: cfg.localPort ? String(cfg.localPort) : '',
    first: {
      protocol: cfg.first.protocol,
      server: cfg.first.server,
      port: String(cfg.first.port),
      username: cfg.first.username || '',
      password: cfg.first.password || '',
    },
    second: {
      protocol: cfg.second.protocol,
      server: cfg.second.server,
      port: String(cfg.second.port),
      username: cfg.second.username || '',
      password: cfg.second.password || '',
    },
  }
}


export function buildChainImportCandidate(form: ChainImportForm): ImportCandidate {
  const parseHop = (label: string, hop: ChainHopForm): ChainSocks5HopConfig => {
    const protocol = hop.protocol === 'socks5' ? 'socks5' : 'http'
    const server = hop.server.trim()
    if (!server) {
      throw new Error(`请输入${label}代理地址`)
    }
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(server)) {
      throw new Error(`${label}代理地址只需要填写主机名或 IP，不需要协议头`)
    }

    const portInput = hop.port.trim()
    if (!portInput) {
      throw new Error(`请输入${label}代理端口`)
    }
    if (!/^\d+$/.test(portInput)) {
      throw new Error(`${label}代理端口必须为数字`)
    }

    const port = Number(portInput)
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error(`${label}代理端口必须在 1-65535 之间`)
    }

    const username = hop.username.trim()
    const password = hop.password
    if (password && !username) {
      throw new Error(`${label}填写密码时请同时填写账号`)
    }

    return {
      protocol,
      server,
      port,
      username: username || undefined,
      password: password || undefined,
    }
  }

  const localPortInput = form.localPort.trim()
  if (localPortInput && !/^\d+$/.test(localPortInput)) {
    throw new Error('本地监听端口必须为数字')
  }
  const localPort = localPortInput ? Number(localPortInput) : 0
  if (localPortInput && (!Number.isInteger(localPort) || localPort < 1 || localPort > 65535)) {
    throw new Error('本地监听端口必须在 1-65535 之间')
  }

  const payload: ChainSocks5Config = {
    first: parseHop('第一层', form.first),
    second: parseHop('第二层', form.second),
    localPort: localPort > 0 ? localPort : undefined,
  }

  return {
    proxyName: form.proxyName.trim() || `链式代理-${payload.first.server}-${payload.second.server}`,
    proxyConfig: `${CHAIN_SOCKS5_PREFIX}${encodeURIComponent(JSON.stringify(payload))}`,
  }
}

function parseOptionalChainPort(raw: unknown, label: string): number | undefined {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return undefined
  }
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 1 || value > 65535) {
    throw new Error(`${label}必须在 1-65535 之间`)
  }
  return value
}

function parseChainQuickImportHop(raw: unknown, label: string): ChainSocks5HopConfig {
  if (!raw || typeof raw !== 'object') {
    throw new Error(`${label}缺少配置`)
  }

  const hop = raw as Record<string, unknown>
  const protocol = String(hop.protocol || 'socks5').trim().toLowerCase()
  if (protocol !== 'socks5' && protocol !== 'http') {
    throw new Error(`${label}仅支持 http / socks5`)
  }

  const server = String(hop.server || '').trim()
  if (!server) {
    throw new Error(`${label}缺少 server`)
  }

  const portValue = Number(hop.port)
  if (!Number.isInteger(portValue) || portValue < 1 || portValue > 65535) {
    throw new Error(`${label}缺少有效 port`)
  }

  const username = String(hop.username || '').trim()
  const password = hop.password === undefined || hop.password === null ? '' : String(hop.password)
  if (password && !username) {
    throw new Error(`${label}填写 password 时请同时填写 username`)
  }

  return {
    protocol: protocol === 'http' ? 'http' : 'socks5',
    server,
    port: portValue,
    username: username || undefined,
    password: password || undefined,
  }
}

export function parseChainImportJSON(raw: string): { form: ChainImportForm; groupName: string } {
  const text = raw.trim()
  if (!text) {
    throw new Error('请输入链式代理 JSON')
  }

  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(text) as Record<string, unknown>
  } catch {
    throw new Error('JSON 格式无效')
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('JSON 根节点必须是对象')
  }

  const first = parseChainQuickImportHop(payload.first, '第一层')
  const second = parseChainQuickImportHop(payload.second, '第二层')
  const localPort = parseOptionalChainPort(payload.localPort, 'localPort')
  const proxyName = String(payload.name ?? payload.proxyName ?? '').trim()
  const groupName = String(payload.group ?? payload.groupName ?? '').trim()

  return {
    form: {
      proxyName,
      localPort: localPort ? String(localPort) : '',
      first: {
        protocol: first.protocol,
        server: first.server,
        port: String(first.port),
        username: first.username || '',
        password: first.password || '',
      },
      second: {
        protocol: second.protocol,
        server: second.server,
        port: String(second.port),
        username: second.username || '',
        password: second.password || '',
      },
    },
    groupName,
  }
}

// ---------------------------------------------------------------------------
// 链式代理文本批量导入
//
// 支持三种输入：
// 1. 单行/多行纯文本：host:port:user:pass（也支持 host:port、user:pass@host:port、
//    socks5://user:pass@host:port 等写法）
// 2. JSON 数组或包含 proxies/data/list 的对象，元素可以是上面的文本或对象
// 3. 已有的链式代理 JSON（带 first / second），保持原样导入
//
// 纯文本节点自动套用默认第一层 socks5://127.0.0.1:7890，可通过 options.firstHop 覆盖。
// ---------------------------------------------------------------------------

export interface ChainTextImportOptions {
  firstHop?: ChainSocks5HopConfig
  localPort?: string
}

export interface ChainTextImportResult {
  candidates: ImportCandidate[]
  groupName: string
  firstForm: ChainImportForm | null
  count: number
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function normalizeChainProtocol(value: unknown, fallback: 'http' | 'socks5'): 'http' | 'socks5' {
  const protocol = String(value ?? '').trim().toLowerCase()
  if (protocol === 'http' || protocol === 'https') return 'http'
  if (protocol === 'socks5' || protocol === 'socks' || protocol === 'socket') return 'socks5'
  return fallback
}

function isValidPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535
}

function hopToForm(hop: ChainSocks5HopConfig): ChainHopForm {
  return {
    protocol: hop.protocol,
    server: hop.server,
    port: String(hop.port),
    username: hop.username || '',
    password: hop.password || '',
  }
}

/** 把界面表单（port 是字符串）转成解析选项使用的 hop 配置。 */
export function toChainSocks5Hop(hop: ChainHopForm): ChainSocks5HopConfig {
  const port = Number(hop.port)
  return {
    protocol: hop.protocol === 'socks5' ? 'socks5' : 'http',
    server: hop.server.trim(),
    port: isValidPort(port) ? port : DEFAULT_CHAIN_FIRST_HOP.port,
    username: hop.username.trim() || undefined,
    password: hop.password || undefined,
  }
}

/**
 * 把第一层 hop 转成代理 URL（如 socks5://user:pass@host:port），用于链式代理从 API 拉取节点。
 * 第一层出口 IP 固定，通常已加入代理 API 白名单，因此拉取走这一层。
 */
export function buildFirstHopFetchProxyURL(hop: ChainHopForm): string {
  const normalized = toChainSocks5Hop(hop)
  if (!normalized.server) {
    throw new Error('请先填写第一层代理地址，再走第一层代理拉取')
  }
  const protocol = normalized.protocol === 'http' ? 'http' : 'socks5'
  const auth = normalized.username
    ? `${encodeURIComponent(normalized.username)}${normalized.password ? `:${encodeURIComponent(normalized.password)}` : ''}@`
    : ''
  return `${protocol}://${auth}${normalized.server}:${normalized.port}`
}

/** 解析单条落地代理文本。失败返回 null，不抛错，便于批量时跳过坏行。 */
function parseChainEndpoint(rawInput: string, fallbackProtocol: 'http' | 'socks5' = 'socks5'): ChainSocks5HopConfig | null {
  let raw = rawInput.trim()
  if (!raw) return null
  raw = raw.replace(/^[-*]\s+/, '').replace(/[;,]$/, '').trim()
  if (!raw || raw.startsWith('#') || raw.startsWith('//')) return null

  let protocol = fallbackProtocol
  let rest = raw
  const schemeMatch = rest.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//)
  if (schemeMatch) {
    protocol = normalizeChainProtocol(schemeMatch[1], fallbackProtocol)
    rest = rest.slice(schemeMatch[0].length)
  }

  let username = ''
  let password = ''
  const atIndex = rest.lastIndexOf('@')
  if (atIndex > 0) {
    const auth = rest.slice(0, atIndex)
    rest = rest.slice(atIndex + 1)
    const separator = auth.indexOf(':')
    if (separator >= 0) {
      username = decodeURIComponentSafe(auth.slice(0, separator))
      password = decodeURIComponentSafe(auth.slice(separator + 1))
    } else {
      username = decodeURIComponentSafe(auth)
    }
  }

  // 去掉 URL 路径 / 查询参数
  rest = rest.split(/[/?#]/, 1)[0] || ''

  let server = ''
  let portText = ''
  if (rest.startsWith('[')) {
    const close = rest.indexOf(']')
    if (close < 0) return null
    server = rest.slice(1, close)
    const after = rest.slice(close + 1)
    if (!after.startsWith(':')) return null
    portText = after.slice(1)
  } else {
    const parts = rest.split(':')
    if (parts.length < 2) return null
    server = parts[0]
    portText = parts[1]
    if (!username && parts.length >= 3) {
      username = decodeURIComponentSafe(parts[2])
    }
    if (!password && parts.length >= 4) {
      const tail = parts.slice(3)
      const last = tail[tail.length - 1] || ''
      if (tail.length > 1 && /^(https?|socks5?|socket)$/i.test(last)) {
        protocol = normalizeChainProtocol(tail.pop(), protocol)
      }
      password = decodeURIComponentSafe(tail.join(':'))
    }
  }

  server = server.trim()
  if (!server || !/^\d+$/.test(portText)) return null
  const port = Number(portText)
  if (!isValidPort(port)) return null
  if (password && !username) return null

  return {
    protocol,
    server,
    port,
    username: username || undefined,
    password: password || undefined,
  }
}

function parseChainEndpointObject(raw: unknown, fallbackProtocol: 'http' | 'socks5'): ChainSocks5HopConfig | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const item = raw as Record<string, unknown>
  const server = String(item.server ?? item.host ?? item.address ?? item.proxy ?? '').trim()
  const port = Number(item.port ?? 0)
  if (!server || !isValidPort(port)) return null

  const username = String(item.username ?? item.user ?? '').trim()
  const password = item.password ?? item.pass
  const passwordText = password === undefined || password === null ? '' : String(password)
  if (passwordText && !username) return null

  return {
    protocol: normalizeChainProtocol(item.protocol ?? item.type ?? item.scheme, fallbackProtocol),
    server,
    port,
    username: username || undefined,
    password: passwordText || undefined,
  }
}

interface ChainTextEntry {
  form: ChainImportForm
  groupName: string
}

function collectChainEntries(
  raw: string,
  firstHop: ChainSocks5HopConfig,
  localPort: string,
): { entries: ChainTextEntry[]; groupName: string } {
  const entries: ChainTextEntry[] = []
  let groupName = ''
  const text = raw.replace(/^\uFEFF/, '').trim()

  const pushEndpoint = (hop: ChainSocks5HopConfig | null, name = '', group = '') => {
    if (!hop) return
    const form: ChainImportForm = {
      proxyName: name.trim() || `链式代理-${hop.server}:${hop.port}`,
      localPort,
      first: hopToForm(firstHop),
      second: hopToForm(hop),
    }
    entries.push({ form, groupName: group.trim() })
  }

  const pushChainObject = (payload: Record<string, unknown>): boolean => {
    if (!('first' in payload) || !('second' in payload)) return false
    try {
      const parsed = parseChainImportJSON(JSON.stringify(payload))
      entries.push({ form: parsed.form, groupName: parsed.groupName })
      return true
    } catch {
      return false
    }
  }

  const pushExistingChainConfig = (value: string): boolean => {
    const cfg = parseChainSocks5Config(value)
    if (!cfg) return false
    entries.push({
      form: {
        proxyName: `链式代理-${cfg.second.server}:${cfg.second.port}`,
        localPort: cfg.localPort ? String(cfg.localPort) : localPort,
        first: hopToForm(cfg.first),
        second: hopToForm(cfg.second),
      },
      groupName: '',
    })
    return true
  }

  if (!text) {
    return { entries, groupName }
  }

  if (text.startsWith('{') || text.startsWith('[')) {
    let parsed: unknown
    try {
      parsed = JSON.parse(text)
    } catch {
      throw new Error('JSON 格式无效')
    }

    const handleItem = (item: unknown) => {
      if (typeof item === 'string') {
        if (pushExistingChainConfig(item)) return
        pushEndpoint(parseChainEndpoint(item, firstHop.protocol))
        return
      }
      if (!item || typeof item !== 'object' || Array.isArray(item)) return
      const record = item as Record<string, unknown>
      if (pushChainObject(record)) return
      const hop = parseChainEndpointObject(record, firstHop.protocol)
      const name = String(record.name ?? record.proxyName ?? '').trim()
      const group = String(record.group ?? record.groupName ?? '').trim()
      pushEndpoint(hop, name, group)
    }

    if (Array.isArray(parsed)) {
      parsed.forEach(handleItem)
    } else if (parsed && typeof parsed === 'object') {
      const record = parsed as Record<string, unknown>
      groupName = String(record.group ?? record.groupName ?? '').trim()
      if (!pushChainObject(record)) {
        const listKey = ['proxies', 'data', 'list', 'nodes', 'items'].find(key => Array.isArray(record[key]))
        if (listKey) {
          const list = record[listKey]
          if (Array.isArray(list)) list.forEach(handleItem)
        } else {
          handleItem(record)
        }
      }
    }
  } else {
    for (const line of text.split(/\r?\n/)) {
      if (pushExistingChainConfig(line)) continue
      pushEndpoint(parseChainEndpoint(line, firstHop.protocol))
    }
  }

  if (!groupName) {
    groupName = entries.map(entry => entry.groupName).find(Boolean) || ''
  }

  return { entries, groupName }
}

/** 把粘贴的文本/JSON/代理 API 响应解析成一批链式代理候选。 */
export function buildChainImportCandidatesFromText(
  raw: string,
  options: ChainTextImportOptions = {},
): ChainTextImportResult {
  const firstHop: ChainSocks5HopConfig = options.firstHop
    ? { ...options.firstHop }
    : { ...DEFAULT_CHAIN_FIRST_HOP }
  const localPort = options.localPort ?? ''
  const { entries, groupName } = collectChainEntries(raw, firstHop, localPort)

  if (!entries.length) {
    throw new Error('未识别到代理，支持 host:port:账号:密码 每行一个，或包含 proxies/data 的 JSON')
  }

  return {
    candidates: entries.map(entry => buildChainImportCandidate(entry.form)),
    groupName,
    firstForm: entries[0].form,
    count: entries.length,
  }
}

/** 把文本中的第一条代理回填到表单；多条时仍可点“解析”批量导入。 */
export function applyChainImportText(
  raw: string,
  options: ChainTextImportOptions = {},
): { form: ChainImportForm; groupName: string; count: number } {
  const result = buildChainImportCandidatesFromText(raw, options)
  if (!result.firstForm) {
    throw new Error('未识别到可应用的代理')
  }
  return { form: result.firstForm, groupName: result.groupName, count: result.count }
}
