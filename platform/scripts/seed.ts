import { getDb } from '../server/db'
import { seed } from '../server/seed'

console.log('Filling the database with made-up buildings and simulated records.')
const db = await getDb()
await seed(db, new Date(), (s) => console.log(`  ${s}`))
await db.close()
console.log('Done. Start the platform with DEMO=1 npm run dev.')
