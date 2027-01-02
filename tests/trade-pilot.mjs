import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { tradeClient } from '../src/tradeClient.ts'
import { listings } from '../src/listings.ts'

const tokens = JSON.parse(readFileSync(0, 'utf8'))
const base = process.argv[2]
const session = uid => async () => ({ uid, token: tokens[uid] })
const ana = tradeClient(base, session('a'))
const bea = tradeClient(base, session('b'))
const stock = async () => {
  const { items } = await listings(base, session('a')).album()
  const row = items.find(i => i.id === 'p')
  return [row.available, row.reserved]
}
const id = await bea.start({ meeting_id: 'g', item_id: 'p', quantity: 2 })
const first = await ana.detail(id)
assert.equal(first.lines[0].unit, 'gajo')
assert.equal(first.place, 'Plaza')
assert.equal((await ana.album(id, 'mine', 1))[0].id, 'p')
const [pot] = await ana.album(id, 'theirs', 1)
assert.equal(pot.id, 'm')
await ana.propose(first, 'swap', [...first.lines, { item_id: pot.id, outgoing: 0, quantity: 1 }])
const old = await bea.detail(id)
await ana.accept(await ana.detail(id))
await bea.propose(old, 'swap', old.lines.map(l => l.item_id === 'p' ? { ...l, quantity: 3 } : l))
await assert.rejects(bea.accept(old), { status: 409 })
const next = await bea.detail(id)
assert.equal(next.their_acceptance, null)
await bea.accept(next)
assert.deepEqual(await stock(), [10, 0])
await ana.accept(await ana.detail(id))
assert.deepEqual(await stock(), [7, 3])
assert.equal((await bea.list(1)).find(t => t.id === id).status, 'confirmed')
await bea.cancel(await bea.detail(id))
assert.deepEqual(await stock(), [10, 0])
const gift = await bea.start({ meeting_id: 'g', item_id: 'p', quantity: 1 })
const request = await ana.detail(gift)
await ana.propose(request, 'gift', request.lines)
await bea.accept(await bea.detail(gift))
await ana.accept(await ana.detail(gift))
assert.deepEqual(await stock(), [9, 1])
await ana.cancel(await ana.detail(gift))
assert.deepEqual(await stock(), [10, 0])
