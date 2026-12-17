import { CasperLab } from '@casperlab/sdk'

const client = new CasperLab()
async function check(name, run) {
  try {
    const data = await run()
    console.log(name, 'OK')
    return data
  } catch (error) {
    console.error(name, error.name, error.status ?? error.cause?.code ?? '')
    process.exitCode = 1
    if (error.status === 401) process.exit(1)
  }
}

await check('account', client.account.get)
await check('balance', client.account.balance)
const services = await check('services', client.services.list)
if (services?.length) await check('service', () => client.services.get(services[0].id))
const servers = await check('vps', client.vps.list)
if (servers?.length) {
  await check('vm', () => client.vps.get(servers[0].id))
  await check('live', () => client.vps.live(servers[0].id))
}
await check('domains', client.domains.list)
await check('availability', () => client.domains.check('example.ru'))
const invoices = await check('invoices', client.billing.invoices)
if (invoices?.length) await check('invoice', () => client.billing.invoices(invoices[0].number))
await check('transactions', client.billing.transactions)
