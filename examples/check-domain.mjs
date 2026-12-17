import { CasperLab } from '@casperlab/sdk'

const client = new CasperLab()
const results = await client.domains.check(process.argv[2] ?? 'example.ru')
for (const { name, available, error } of results)
  console.log(name, error ?? (available ? 'available' : 'unavailable'))
