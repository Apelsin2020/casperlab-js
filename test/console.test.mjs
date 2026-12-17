import { test } from 'node:test'
import assert from 'node:assert/strict'
import { connectConsole } from '../examples/console.mjs'

test('console forwards credentials only to a secure noVNC session', () => {
  class RFB { constructor(target, url, options) { Object.assign(this, { target, url, options }) } }
  const session = { ws_url: 'wss://example.org/?token=test', password: 'dummy' }
  const rfb = connectConsole(RFB, {}, session)
  assert.equal(rfb.options.credentials.password, 'dummy')
  assert.equal(rfb.url, session.ws_url)
  assert.throws(() => connectConsole(RFB, {}, { ws_url: null }))
  assert.throws(() => connectConsole(RFB, {}, { ...session, ws_url: 'ws://example.org/' }))
})
