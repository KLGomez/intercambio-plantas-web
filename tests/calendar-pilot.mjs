import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { calendarClient } from '../src/calendarClient.ts'
import { tradeClient } from '../src/tradeClient.ts'
import { upcoming } from '../src/account.ts'
import { listings } from '../src/listings.ts'

const tokens = JSON.parse(readFileSync(0, 'utf8'))
const base = process.argv[2]
const session = uid => async () => ({ uid, token: tokens[uid] })
const ana = calendarClient(base, session('a'))
const bea = calendarClient(base, session('b'))
const trades = tradeClient(base, session('a'))
const inventory = async () => (await listings(base, session('a')).album()).items.find(i => i.id === 'p')
assert.deepEqual((await ana.groups()).map(g => g.id), ['g'])
assert.deepEqual(await bea.groups(), [])
const [existing] = (await ana.calendar('g')).meetings
const starts = Math.floor(Date.now() / 1000) + 86400
const [draft] = await ana.create('g', { place: 'Vivero', starts, ends: starts + 3600,
  status: 'tentative', publish: false, months: 1 })
assert.ok(!(await upcoming(base, 'Sur')).some(m => m.id === draft.id))
const published = await ana.update(draft, 'publish')
assert.ok((await upcoming(base, 'Sur')).some(m => m.id === draft.id && m.status === 'tentative'))
const confirmed = await ana.update(published, 'confirm')
await assert.rejects(ana.update(published, 'cancel'))
await ana.update(confirmed, 'cancel')
const moved = await ana.update(existing, 'reschedule', {
  starts, ends: starts + 3600, reconfirm_by: starts - 7200
})
const [change] = await ana.pending()
assert.equal(change.alias, 'Bea')
assert.equal(change.previous_start, existing.starts)
assert.equal((await trades.detail('x')).reconfirmation, 'pending')
await ana.reply(change, true)
assert.equal((await trades.detail('x')).reconfirmation, 'waiting')
await assert.rejects(ana.reply(change, false))
assert.equal((await inventory()).reserved, 1)
await bea.reply((await bea.pending())[0], true)
assert.equal((await trades.detail('x')).reconfirmation, null)
assert.equal((await inventory()).reserved, 1)
await ana.update(moved, 'reschedule', {
  starts: starts + 86400, ends: starts + 90000, reconfirm_by: starts + 3600
})
await bea.reply((await bea.pending())[0], false)
assert.equal((await trades.detail('x')).status, 'cancelled')
assert.equal((await inventory()).available, 1)
assert.equal((await inventory()).reserved, 0)
