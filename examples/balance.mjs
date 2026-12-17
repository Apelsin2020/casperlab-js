import { CasperLab } from '@casperlab/sdk'

console.log(await new CasperLab().account.balance())
