import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CasperLab } from '@casperlab/sdk'

test('write methods use explicit verbs and exact record identities', async t => {
  const client = new CasperLab({ token: 'test' })
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push([init.method, url.pathname, JSON.parse(init.body ?? 'null')])
    return Response.json({ id: 1, auto_renew: false, cancellable: true, message: 'ok', refund: 0, records: [] })
  })
  await assert.rejects(client.services.cancel(1, 2))
  await assert.rejects(client.vps.delete(1, 2))
  await assert.rejects(client.services.setAutoRenew(1, 'false'))
  await client.services.setAutoRenew(1, false)
  await client.services.cancelPreview(1)
  await client.services.cancel(1, 1)
  await client.vps.delete(2, 2)
  const old = { type: 'MX', subdomain: '@', content: 'mail.example.org' }
  const record = { ...old, priority: 0, ttl: 300 }
  await client.dns.list(3)
  await client.dns.create(3, record)
  await client.dns.update(3, record, record)
  await client.dns.delete(3, record)
  assert.deepEqual(requests, [
    ['PUT', '/api/services/1', { auto_renew: false }],
    ['GET', '/api/services/1/cancel', null],
    ['DELETE', '/api/services/1', null],
    ['DELETE', '/api/vms/2', null],
    ['GET', '/api/domains/3/dns', null],
    ['POST', '/api/domains/3/dns', record],
    ['PUT', '/api/domains/3/dns', { ...record, old }],
    ['DELETE', '/api/domains/3/dns', old],
  ])
})
