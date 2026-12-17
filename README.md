# CasperLab SDK for Node.js

[Release 1.0.0](CHANGELOG.md) · [Security](SECURITY.md) · [MIT](LICENSE)

Access the [CasperLab API](https://lk.casperlab.ru/docs/api) from JavaScript and TypeScript. Requires Node.js 22+ and includes TypeScript declarations. No runtime dependencies.

[Русская версия](README.ru.md) · [Examples](examples/)

## Local installation

Run `npm ci` and `npm pack` in the SDK directory. In your application, install the resulting archive with `npm install ./casperlab-sdk-1.0.0.tgz`.

Create a personal token with `vps:read` in the portal and supply it via the server environment variable `CASPERLAB_API_TOKEN`. Keep tokens out of browser code and version control.

```js
import { CasperLab } from '@casperlab/sdk'

const client = new CasperLab()
const servers = await client.vps.list()
for (const vm of servers) console.log(vm.id, vm.name, vm.status)
```

## Methods

| Methods on client | Required scope |
| --- | --- |
| `account.get()`, `account.balance()` | `billing:read` |
| `billing.invoices(number?)`, `billing.transactions(filters?)` | `billing:read` |
| `services.list(filters?)`, `services.get(id)` | `services:read` |
| `vps.list()`, `vps.get(id)`, `vps.live(id)` | `vps:read` |
| `domains.list()`, `domains.check(name)` | `domains:read` |
| `vps.start(id)`, `vps.stop(id)`, `vps.restart(id)` | `vps:write` |

Methods return promises. The balance is a decimal string. Lists return arrays of selected fields. Services, VMs and transactions load all pages in memory. Filters accept `{ status, search }`. Domains and invoices return up to 500 latest records. Pass an invoice number to find older invoices.

Use `new CasperLab({ token, timeoutMs: 30000 })` for explicit configuration. The timeout applies to each request. HTTP errors throw `APIError` with `status` and `retryAfter`. Unexpected bodies throw `ResponseError`. Network and timeout errors propagate from Node.js fetch.

Power commands act immediately. There are no automatic retries. Check VM state before repeating an interrupted request.

## Tests

Run `npm test` offline after installing development dependencies. The optional `npm run test:live` uses a real token with the four read scopes above, prints only check names and outcomes, and never invokes power commands.

## Changes and deletion (1.0.0)

Cancellation of a VPS service destroys the linked VM. Deleting a VM can also cancel its service. Use one operation only. Check the cancellation preview first. Never automatically retry a write after a timeout. The calls below are independent. For cancellation or VM deletion supply the same ID twice. Autopay and cancellation need `services:write`, the preview needs `services:read`. VM deletion requires `vps:write`. DNS reads and changes use `domains:read` and `domains:write`.

```
await client.services.setAutoRenew(serviceId, false)
await client.services.cancelPreview(serviceId)
await client.services.cancel(serviceId, confirmedServiceId)
await client.vps.delete(vmId, confirmedVmId)
await client.dns.list(domainId)
await client.dns.create(domainId, record)
await client.dns.update(domainId, old, record)
await client.dns.delete(domainId, record)
```

Use the exact original DNS type, subdomain and content for matching. New records can include ttl and priority. Example JSON `{"type":"A","subdomain":"www","content":"192.0.2.1"}`.

## Operations in 1.0.0

See the [operation and token scope reference](OPERATIONS.md) for VPS orders and plans, backups, snapshots, firewall, hosting databases and email, domains, SSL, tickets and webhooks. Confirm writes with the exact operation name. Check IDs and prices before ordering. Restores overwrite data. Check state after timeouts before retrying. Keep responses out of logs as they can contain secrets.



```js
await client.execute('list_backups', { vm_id: 7 })
// await client.execute('create_snapshot', { vm_id: 7, name: 'before' }, 'create_snapshot')
```

## Infrastructure in 0.4.0

The [catalog](OPERATIONS.md) adds 30 operations for monitoring, disks, IPs, PTR, offsite backups, billing and offers. Use additional GB for disk_quote and the final size for grow_disk or grow_system_disk. Growth is irreversible. set_alerts replaces all five settings. Disk deletion and offsite restore require confirm=true and operation confirmation. Verify prices and check remote state before retrying.

```js
await client.execute('disk_quote', { vm_id: 7, size_gb: 20 })
```

## VPS management in 0.5.0

See the [catalog](OPERATIONS.md) for 18 new operations. Choose one node image for reinstall or rescue. Provide a public SSH key or password for clones and reinstalls. Reinstallation erases data. Both reinstall and network reset require confirm=true and operation confirmation. Check clone and image storage fees. Pass mbps, monthly and charge from one vps_traffic offer to set_speed. Keep passwords, user_data, app output and console sessions out of logs.

Only send the temporary session to an authorized browser over TLS. See [noVNC adapter](examples/console.mjs).

```js
await client.execute('node_images', { vm_id: 7 })
// const session = await client.execute('vps_console', { vm_id: 7 }, 'vps_console')
```

## Hosting in 0.6.0

See the [catalog](OPERATIONS.md) for all 84 additions. Use the hosting service_id and confirm writes by name. Select web, db, mail, cron and dns explicitly for restores. Review plan and add-on charges. Deployment and uploads can overwrite files. Use paths under web/. File transfers are buffered in memory with base64 content. Keep passwords and signed links out of logs.



```js
await client.execute('hosting_domains', { service_id: 7 })
// await client.execute('deploy_git', { service_id: 7, domain: 'example.org' }, 'deploy_git')
```

## Domains, monitoring, billing and support in 0.7.0

The [catalog](OPERATIONS.md) adds 52 operations. Confirm writes with the exact operation name. Review the invoice and billing profile before paying. After a timeout check invoice_status before retrying. Domain transfer and WHOIS privacy can incur charges.

Use the message attachment's stored_name for download_attachment. SDK downloads return base64. The download_ssl archive may include a private key. Reading webhook_secret requires webhooks:write. Keep files and passwords out of logs.



```ts
import { CasperLab } from '@casperlab/sdk'

const client = new CasperLab({ token: process.env.CASPERLAB_API_TOKEN! })
const report = await client.execute('spend_report', { months: 3, group: 'category' })
```
