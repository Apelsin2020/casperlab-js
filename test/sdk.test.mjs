import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CasperLab, APIError, ResponseError } from '@casperlab/sdk'

const client = new CasperLab({ token: 'test-token' })
const row = { id: 1, name: 'demo', status: 'running' }

function intercept(t, handler) {
  return t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.origin, 'https://lk.casperlab.ru')
    assert.equal(init.redirect, 'manual')
    assert.equal(init.headers.Authorization, 'Bearer test-token')
    assert.equal(init.headers.Accept, 'application/json')
    assert.ok(init.signal instanceof AbortSignal)
    return handler(url, init.method)
  })
}

test('invalid input fails before sending', async t => {
  const mock = intercept(t, () => assert.fail())
  for (const token of ['', 'a b', 'a\nb']) assert.throws(() => new CasperLab({ token }))
  assert.throws(() => new CasperLab({ token: 'x', timeoutMs: 0 }))
  for (const id of [-1, 0, '1/stop', 0.1, NaN]) await assert.rejects(client.vps.stop(id), RangeError)
  assert.equal(mock.mock.callCount(), 0)
})

test('balance retains decimal precision', async t => {
  intercept(t, () => Response.json({ userData: { ...row, balance: '10.00' } }))
  assert.equal(await client.account.balance(), '10.00')
})

test('services use local page numbers, repeat filters and omit credentials', async t => {
  let page = 0
  intercept(t, (url, method) => {
    assert.equal(method, 'GET')
    assert.equal(url.pathname, '/api/services')
    assert.equal(url.searchParams.get('page'), String(++page))
    assert.equal(url.searchParams.get('search'), 'тест + &')
    assert.equal(url.searchParams.get('status'), 'active')
    return Response.json({
      current_page: page, last_page: 2, next_page_url: 'https://example.org',
      data: [{ ...row, id: page, type: 'vps', access_details: 'hidden' }],
    })
  })
  const rows = await client.services.list({ search: 'тест + &', status: 'active' })
  assert.deepEqual(rows.map(item => item.id), [1, 2])
  assert.ok(!('access_details' in rows[0]))
})

test('live status can be unavailable', async t => {
  intercept(t, () => Response.json({ available: false }))
  assert.deepEqual(await client.vps.live(1), { available: false })
})

test('power uses one POST per action', async t => {
  const actions = ['start', 'stop', 'restart']
  const requests = []
  intercept(t, (url, method) => {
    requests.push([url.pathname, method])
    return Response.json({ message: 'ok' })
  })
  for (const action of actions) assert.deepEqual(await client.vps[action](42), { message: 'ok' })
  assert.deepEqual(requests, actions.map(action => ['/api/vms/42/' + action, 'POST']))
})

test('HTTP errors preserve status without leaking body or replaying writes', async t => {
  const statuses = [302, 401, 403, 422, 429, 503]
  let index = 0
  intercept(t, () => new Response('test-token', {
    status: statuses[index++], headers: { 'Retry-After': '60' },
  }))
  for (const status of statuses) {
    await assert.rejects(client.vps.restart(42), e =>
      e instanceof APIError && e.status === status && e.retryAfter === '60' &&
      !String(e).includes('test-token'))
  }
  assert.equal(index, statuses.length)
})

test('network failures do not trigger retries', async t => {
  const mock = intercept(t, () => { throw new DOMException('timeout', 'TimeoutError') })
  await assert.rejects(client.vps.stop(1), { name: 'TimeoutError' })
  assert.equal(mock.mock.callCount(), 1)
})

test('malformed pages and rows fail explicitly', async t => {
  const replies = [
    new Response('html'), Response.json(null),
    Response.json({ current_page: 2, last_page: 2, data: [] }),
    Response.json({ current_page: 1, last_page: 2, data: [] }),
    Response.json({ current_page: 1, last_page: 1, data: [{}] }),
  ]
  intercept(t, () => replies.shift())
  while (replies.length) await assert.rejects(client.vps.list(), ResponseError)
})

test('domain queries and invoice numbers are encoded', async t => {
  intercept(t, url => {
    if (url.pathname === '/api/domains/check') {
      assert.equal(url.searchParams.get('q'), 'пример.рф')
      return Response.json({ results: [{ name: 'пример.рф', available: false }] })
    }
    assert.equal(url.pathname, '/api/invoices')
    assert.equal(url.searchParams.get('number'), 'A#1+2')
    return Response.json([])
  })
  assert.equal((await client.domains.check('пример.рф'))[0].available, false)
  assert.deepEqual(await client.billing.invoices('A#1+2'), [])
})
