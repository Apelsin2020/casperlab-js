import { operations } from './catalog.js'

export type Operation = keyof typeof operations
type Field = 'i' | 's' | 'a' | 'o' | 'b' | 'I' | 'B' | 'r'
type Value = { i: number, s: string, a: unknown[], o: Record<string, unknown>, b: boolean, I: number | null, B: boolean | null, r: boolean | string[] }
type Spec<N extends Operation> = typeof operations[N]
type Params<N extends Operation> = { [K in keyof Spec<N>['fields']]: Value[Spec<N>['fields'][K] & Field] }
export type Input<N extends Operation> = Partial<Params<N>> &
  Pick<Params<N>, Spec<N>['required'][number] & keyof Params<N>>

const valid: Record<Field, (v: unknown) => boolean> = {
  i: Number.isSafeInteger,
  I: v => v === null || Number.isSafeInteger(v),
  B: v => v === null || typeof v === 'boolean',
  r: v => typeof v === 'boolean' || Array.isArray(v),
  s: v => typeof v === 'string',
  a: Array.isArray,
  o: v => !!v && typeof v === 'object' && !Array.isArray(v),
  b: v => typeof v === 'boolean',
}

export function prepare(name: Operation, params: object, confirmation?: string) {
  if (!Object.hasOwn(operations, name)) throw new Error('Unknown CasperLab operation')
  const spec = operations[name]
  if (spec.method !== 'GET' && confirmation !== name) throw new Error('Confirm operation: ' + name)
  let path: string = spec.path
  const body: Record<string, unknown> = {}
  const fields: Record<string, Field> = spec.fields
  for (const key of spec.required) {
    if (!Object.hasOwn(params, key)) throw new TypeError('Missing parameter: ' + key)
  }
  for (const [key, value] of Object.entries(params)) {
    if (!Object.hasOwn(fields, key) || !valid[fields[key]](value) || (key.endsWith('_id') && Number(value) < 1))
      throw new TypeError('Invalid parameter: ' + key)
    const pattern = (spec.patterns as Record<string, string>)[key]
    if (pattern && !new RegExp('^' + pattern + '$').test(String(value))) throw new TypeError('Invalid value: ' + key)
    const marker = '{' + key + '}'
    if (key === 'filename' && name === 'download_attachment') {
      if (!value || value === '.' || value === '..' || /[/\\\x00-\x1f]/.test(String(value))) throw new TypeError('Invalid attachment name')
      path = path.replace(marker, encodeURIComponent(String(value)))
    } else if (path.includes(marker)) {
      if (!/^[a-zA-Z0-9_][a-zA-Z0-9._@+-]*$/.test(String(value))) throw new TypeError('Invalid path parameter')
      path = path.replace(marker, String(value))
    } else body[key] = value
  }
  if (name === 'set_dnssec' && Object.keys(body).length !== 1) throw new TypeError('Specify enabled or records')
  if ('confirm' in body && body.confirm !== true) throw new Error('Operation requires confirm=true')
  if (['reinstall_vps', 'enter_rescue'].includes(name) && ('iso_image_id' in body) === ('image_id' in body))
    throw new Error('Select exactly one image')
  if (['reinstall_vps', 'clone_vps'].includes(name) && ![body.password, body.ssh_keys].some(v => typeof v === 'string' && v.trim()))
    throw new Error('Provide a password or public SSH key')
  if (name === 'format_disk' && String(body.mount).includes('..')) throw new Error('Invalid mount path')
  const signed = ['download_hosting_backup', 'download_site_export', 'download_database_dump'].includes(name)
  if (signed) {
    const url = String(body.url)
    if (!url.startsWith('https://lk.casperlab.ru/api/' + path.split('/').slice(0, 2).join('/') + '/'))
      throw new Error('Different hosting service')
    path = url.split('/api/')[1]
    delete body.url
  }
  return { method: spec.method, path, body, signed }
}
