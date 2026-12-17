import { env } from 'node:process'
import { prepare, type Operation, type Input } from './operations.js'
export { operations } from './catalog.js'
export type { Operation, Input } from './operations.js'

export interface Options {
  token?: string
  timeoutMs?: number
}

export interface Filters {
  status?: string
  search?: string
}

export class APIError extends Error {
  constructor(public readonly status: number, public readonly retryAfter: string | null) {
    super(`CasperLab API returned HTTP ${status}`)
    this.name = 'APIError'
  }
}

export class ResponseError extends Error {
  constructor() {
    super('Unexpected CasperLab API response')
    this.name = 'ResponseError'
  }
}

type Row = Record<string, unknown>
type Parser<T> = (row: Row) => T

function object(value: unknown): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ResponseError()
  return value as Row
}

function array<T>(value: unknown, parse: Parser<T>): T[] {
  if (!Array.isArray(value)) throw new ResponseError()
  return value.map(item => parse(object(item)))
}

function string(value: unknown): string {
  if (typeof value !== 'string') throw new ResponseError()
  return value
}

function integer(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new ResponseError()
  return value
}

function boolean(value: unknown): boolean {
  if (typeof value !== 'boolean') throw new ResponseError()
  return value
}

function id(value: number) {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError('Expected a positive integer ID')
  return value
}

// Only expose documented fields, even when a write token unlocks credentials.
function resource(row: Row) {
  return { id: integer(row.id), name: string(row.name), status: string(row.status) }
}

function domain(row: Row) {
  return { ...resource(row), expires_at: row.expires_at == null ? null : string(row.expires_at) }
}

function service(row: Row) {
  return { ...domain(row), type: string(row.type),
    auto_renew: row.auto_renew == null ? undefined : boolean(row.auto_renew) }
}

function vm(row: Row) {
  return { ...resource(row), ip_address: row.ip_address == null ? null : string(row.ip_address) }
}

function transaction(row: Row) {
  if (typeof row.amount !== 'number' || !Number.isFinite(row.amount)) throw new ResponseError()
  return {
    id: integer(row.id), type: string(row.type), amount: row.amount,
    status: string(row.status), created_at: string(row.created_at),
  }
}

function invoice(row: Row) {
  return {
    id: integer(row.id), number: string(row.number),
    amount: integer(row.amount), status: string(row.status),
  }
}

function availability(row: Row) {
  return {
    name: string(row.name), available: boolean(row.available),
    price: row.price == null ? null : integer(row.price),
    error: row.error == null ? null : string(row.error),
  }
}

export type VM = ReturnType<typeof vm>
export type Service = ReturnType<typeof service>
export type Domain = ReturnType<typeof domain>
export type Transaction = ReturnType<typeof transaction>
export type Invoice = ReturnType<typeof invoice>
export type Availability = ReturnType<typeof availability>

export interface DNSRecord {
  type: string
  subdomain: string
  content: string
  priority?: number | null
  ttl?: number | null
}

function dnsIdentity(row: DNSRecord) {
  const identity = { type: string(row.type), subdomain: string(row.subdomain), content: string(row.content) }
  if (Object.values(identity).some(value => !value.trim())) throw new TypeError('Incomplete DNS record')
  return identity
}

function dnsRecord(row: DNSRecord): DNSRecord {
  return {
    ...dnsIdentity(row),
    ttl: row.ttl == null ? undefined : integer(row.ttl),
    priority: row.priority == null ? undefined : integer(row.priority),
  }
}

function deletion(data: unknown) {
  const row = object(data)
  return { message: string(row.message), refund: row.refund == null ? null : integer(row.refund) }
}

export class CasperLab {
  readonly #token: string
  readonly #timeoutMs: number

  constructor({ token = env.CASPERLAB_API_TOKEN, timeoutMs = 30_000 }: Options = {}) {
    if (typeof token !== 'string' || !token || /[^!-~]/.test(token))
      throw new TypeError('Provide a valid token or set CASPERLAB_API_TOKEN')
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2147483647)
      throw new RangeError('Invalid timeoutMs')
    this.#token = token
    this.#timeoutMs = timeoutMs
  }

  async execute<N extends Operation>(name: N, params: Input<N>, confirmation?: N): Promise<unknown> {
    const { method, path, body, signed } = prepare(name, params, confirmation)
    if (name === 'upload_files') {
      const form = new FormData()
      form.append('path', String(body.path))
      if (!Array.isArray(body.files) || !body.files.length || body.files.length > 20) throw new Error('Expected 1 to 20 files')
      for (const file of body.files) {
        if (typeof file?.name !== 'string' || !/^[^/\\\x00-\x1f"]+$/.test(file.name) || ['.', '..'].includes(file.name) ||
            typeof file.base64 !== 'string') throw new Error('Invalid upload')
        const bytes = Buffer.from(file.base64, 'base64')
        if (bytes.toString('base64') !== file.base64) throw new Error('Invalid base64')
        form.append('files[]', new Blob([new Uint8Array(bytes)], { type: 'application/octet-stream' }), file.name)
      }
      return this.#request(path, undefined, method, form)
    }
    if (method === 'GET' || name === 'delete_file') {
      const query = new URLSearchParams()
      for (const [key, value] of Object.entries(body)) query.set(key, String(value))
      return this.#request(path, query, method, undefined, signed, name.startsWith('download_'))
    }
    return this.#request(path, undefined, method, Object.keys(body).length ? body : undefined)
  }

  async #request(path: string, query = new URLSearchParams(),
                 method: 'GET' | 'POST' | 'PUT' | 'DELETE' = 'GET', body?: object, signed = false, binary = false): Promise<unknown> {
    const url = new URL('https://lk.casperlab.ru/api/' + path)
    if (!signed) url.search = query.toString()
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (!signed) headers.Authorization = 'Bearer ' + this.#token
    if (!(body instanceof FormData)) headers['Content-Type'] = 'application/json'
    const response = await fetch(url, {
      method,
      redirect: 'manual',
      headers,
      body: body instanceof FormData ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(this.#timeoutMs),
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new APIError(response.status, response.headers.get('retry-after'))
    }
    try {
      if (binary) return { base64: Buffer.from(await response.arrayBuffer()).toString('base64') }
      return await response.json()
    } catch (error) {
      if (error instanceof SyntaxError) throw new ResponseError()
      throw error
    }
  }

  async #pages<T>(path: string, parse: Parser<T>, filters: Filters = {}): Promise<T[]> {
    const query = new URLSearchParams()
    if (filters.status) query.set('status', filters.status)
    if (filters.search) query.set('search', filters.search)
    const result: T[] = []
    for (let page = 1; ; page++) {
      query.set('page', String(page))
      const data = object(await this.#request(path, query))
      const last = integer(data.last_page)
      if (data.current_page !== page || last < 1) throw new ResponseError()
      const items = array(data.data, parse)
      result.push(...items)
      if (page >= last) return result
      if (!items.length) throw new ResponseError()
    }
  }

  async #power(vmId: number, action: 'start' | 'stop' | 'restart') {
    const result = object(await this.#request(`vms/${id(vmId)}/${action}`, undefined, 'POST'))
    return { message: string(result.message) }
  }

  readonly account = {
    get: async () => {
      const row = object(object(await this.#request('auth/user')).userData)
      const balance = string(row.balance)
      if (!/^-?\d+(?:\.\d+)?$/.test(balance)) throw new ResponseError()
      return { id: integer(row.id), name: string(row.name), balance }
    },
    balance: async () => (await this.account.get()).balance,
  }

  readonly services = {
    setAutoRenew: async (serviceId: number, enabled: boolean) => {
      const row = object(await this.#request('services/' + id(serviceId), undefined, 'PUT', {
        auto_renew: boolean(enabled),
      }))
      return { id: integer(row.id), auto_renew: boolean(row.auto_renew) }
    },
    cancelPreview: async (serviceId: number) => {
      const row = object(await this.#request(`services/${id(serviceId)}/cancel`))
      return { cancellable: boolean(row.cancellable), refund: integer(row.refund),
        retention_days: row.retention_days == null ? null : integer(row.retention_days) }
    },
    cancel: async (serviceId: number, confirmId: number) => {
      if (id(serviceId) !== id(confirmId)) throw new Error('Service ID confirmation mismatch')
      return deletion(await this.#request('services/' + serviceId, undefined, 'DELETE'))
    },
    list: (filters?: Filters) => this.#pages('services', service, filters),
    get: async (serviceId: number) => service(object(await this.#request('services/' + id(serviceId)))),
  }

  readonly vps = {
    delete: async (vmId: number, confirmId: number) => {
      if (id(vmId) !== id(confirmId)) throw new Error('VM ID confirmation mismatch')
      return deletion(await this.#request('vms/' + vmId, undefined, 'DELETE'))
    },
    list: () => this.#pages('vms', vm),
    get: async (vmId: number) => vm(object(await this.#request('vms/' + id(vmId)))),
    live: async (vmId: number) => {
      const row = object(await this.#request(`vms/${id(vmId)}/live`))
      if (!boolean(row.available)) return { available: false as const }
      return { available: true as const, status: string(row.status), uptime: integer(row.uptime) }
    },
    start: (vmId: number) => this.#power(vmId, 'start'),
    stop: (vmId: number) => this.#power(vmId, 'stop'),
    restart: (vmId: number) => this.#power(vmId, 'restart'),
  }

  async #writeDNS(domainId: number, method: 'POST' | 'PUT' | 'DELETE', body: object) {
    const row = object(await this.#request(`domains/${id(domainId)}/dns`, undefined, method, body))
    return { message: string(row.message) }
  }

  readonly dns = {
    list: async (domainId: number) => {
      const zone = object(await this.#request(`domains/${id(domainId)}/dns`))
      return array(zone.records, row => dnsRecord({
        type: string(row.type), subdomain: string(row.subdomain), content: string(row.content),
        ttl: row.ttl == null ? null : integer(row.ttl),
        priority: row.priority == null ? null : integer(row.priority),
      }))
    },
    create: async (domainId: number, record: DNSRecord) =>
      this.#writeDNS(domainId, 'POST', dnsRecord(record)),
    update: async (domainId: number, old: DNSRecord, record: DNSRecord) =>
      this.#writeDNS(domainId, 'PUT', { ...dnsRecord(record), old: dnsIdentity(old) }),
    delete: async (domainId: number, record: DNSRecord) =>
      this.#writeDNS(domainId, 'DELETE', dnsIdentity(record)),
  }

  readonly domains = {
    list: async () => array(await this.#request('domains'), domain),
    check: async (query: string) => {
      const data = object(await this.#request('domains/check', new URLSearchParams({ q: query })))
      return array(data.results, availability)
    },
  }

  readonly billing = {
    invoices: async (number?: string) => {
      const query = new URLSearchParams()
      if (number) query.set('number', number)
      return array(await this.#request('invoices', query), invoice)
    },
    transactions: (filters?: Filters) => this.#pages('transactions', transaction, filters),
  }
}
