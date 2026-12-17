import { CasperLab } from '@casperlab/sdk'

const client = new CasperLab()
for (const { id, name, status } of await client.vps.list())
  console.log(id, name, status)
