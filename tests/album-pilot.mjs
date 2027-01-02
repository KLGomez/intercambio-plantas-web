import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { listings, publication } from '../src/listings.ts'

const tokens = JSON.parse(readFileSync(0, 'utf8'))
const base = process.argv[2]
const client = uid => listings(base, async () => ({ uid, token: tokens[uid] }))
const ana = client('a'), bea = client('b'), visitor = listings(base)
const file = new Blob(['RIFF0000WEBPmock'], { type: 'image/webp' })
const album = await ana.album()
assert.deepEqual(album.groups.map(g => g.id).sort(), ['g','h'])
const item = await publication(ana)(file, {
  name: 'Monstera', category: 'cutting', quantity: 2, groups: ['g','h'], unit: 'gajo', public: true
})
assert.equal((await ana.album()).used, 1)
assert.equal((await visitor.search('g', '', 1)).items.length, 0)
const [privateItem] = (await bea.search('g', 'gajo', 1)).items
assert.equal(privateItem.mine, 0)
assert.equal(privateItem.reviewed, 0)
assert.equal(await (await bea.photo(item.id, 'g')).text(), await file.text())
await assert.rejects(bea.photo(item.id))
await bea.review('g', privateItem, 'approve')
const [visible] = (await visitor.search('g', 'monstera', 1)).items
assert.equal(visible.name, 'Monstera')
assert.equal(await (await visitor.photo(visible.photo, 'g')).text(), 'RIFF')
assert.equal((await visitor.search('h','',1)).items.length, 0)
await ana.replace(item, file)
assert.equal((await visitor.search('g','',1)).items.length, 0)
await assert.rejects(ana.change(item, 'paused'))
const current = async () => (await ana.album()).items.find(row => row.id === item.id)
await ana.change(await current(), 'paused')
assert.equal((await bea.search('g', '', 1)).items.length, 0)
assert.equal(await (await ana.photo(item.id)).text(), await file.text())
await ana.change(await current(), 'active')
await ana.change(await current(), 'archived')
assert.equal((await ana.album()).used, 0)
await assert.rejects(ana.photo(item.id))
