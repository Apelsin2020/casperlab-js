import { test } from 'node:test'
import { readFileSync } from 'node:fs'
const portal = JSON.parse(readFileSync(new URL('./portal.json', import.meta.url)))
const hosting = JSON.parse(readFileSync(new URL('./hosting.json', import.meta.url)))
import assert from 'node:assert/strict'
import { CasperLab, operations } from '@casperlab/sdk'

test('all catalog requests use the proper paths, payloads and confirmations', async t => {
  const client = new CasperLab({ token: 'test' })
  const values = { s: 'demo', i: 7, a: [], b: true, o: {} }
  let request
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.origin, 'https://lk.casperlab.ru')
    assert.equal(init.redirect, 'manual')
    if (url.search.includes('signature=')) assert.equal(init.headers.Authorization, undefined)
    if (init.body instanceof FormData) {
      assert.equal(await init.body.get('files[]').text(), 'Hello')
      request = [init.method, url.pathname, {path: init.body.get('path'), files: hosting.upload_files.files}]
    } else request = [init.method, url.pathname + url.search, JSON.parse(init.body ?? '{}')]
    return Response.json({ ok: true })
  })
  for (const [name, spec] of Object.entries(operations)) {
    const valid = { cpu: 80, mem: 85, disk: 90, mode: 'hourly', billing_period: 3 }
    const params = structuredClone(portal[name] ?? hosting[name]) ?? Object.fromEntries(spec.required.map(k => [k, valid[k] ?? values[spec.fields[k]]]))
    if (['reinstall_vps', 'enter_rescue'].includes(name)) params.iso_image_id = 2
    if (['reinstall_vps', 'clone_vps'].includes(name)) params.ssh_keys = 'public-test-key'
    if (name === 'format_disk') params.mount = '/mnt/data'
    if (name === 'set_speed') params.mbps = 500
    if (name === 'import_iso') params.url = 'https://example.org/demo.iso'
    if (spec.method !== 'GET') await assert.rejects(client.execute(name, params))
    const result = await client.execute(name, params, name)
    if (hosting[name]?.url) {
      assert.ok(result.base64)
      assert.equal(request[1], params.url.split('.ru')[1])
      continue
    }
    const path = spec.path.replace(/\{(\w+)\}/g, (_, key) => {
      const value = params[key]
      delete params[key]
      return key === 'filename' ? encodeURIComponent(value) : value
    })
    if (name.startsWith('download_')) assert.ok(result.base64)
    const query = portal[name] && spec.method === 'GET' && Object.keys(params).length ? '?' + new URLSearchParams(params) :
      name === 'disk_quote' ? '?size_gb=7' :
      ['delete_file', 'read_file', 'download_file'].includes(name) ? '?' + new URLSearchParams(params) : ''
    assert.deepEqual(request, [spec.method, '/api/' + path + query, query ? {} : params])
  }
  await assert.rejects(client.execute('download_attachment', {ticket_id:1, message_id:2, filename:'../secret'}))
  await assert.rejects(client.execute('set_dnssec', {domain_id:1}, 'set_dnssec'))
  await assert.rejects(client.execute('pay_invoice', {invoice_id:1, billing_profile_id:2, payment_method:'unknown'}, 'pay_invoice'))
  await assert.rejects(client.execute('delete_snapshot', { vm_id: 7, snapshot: '..' }, 'delete_snapshot'))
  await assert.rejects(client.execute('restore_backup', { vm_id: 7, volid: 'x', confirm: false }, 'restore_backup'))
  await assert.rejects(client.execute('delete_disk', { vm_id: 7, volume_id: 2, confirm: false }, 'delete_disk'))
  await assert.rejects(client.execute('grow_disk', { vm_id: 7, volume_id: 2, size_gb: -1 }, 'grow_disk'))
  await assert.rejects(client.execute('enter_rescue', { vm_id: 7 }, 'enter_rescue'))
  await assert.rejects(client.execute('clone_vps', { vm_id: 7, billing_period: 0 }, 'clone_vps'))
  await assert.rejects(client.execute('toString', {}))
})
