import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { apiClient, meetingList } from '../src/offline/list.ts'

// Invoked by backend/tests/test_pilot.py with disposable credentials.
const tokens = JSON.parse(readFileSync(0, 'utf8'))
const { upcoming, profile } = await import('../src/account.ts')
const encounters = await upcoming(process.argv[2], 'Sur')
assert.ok(encounters.some(row => row.id === 'g' && row.integrated))
assert.equal(await profile(process.argv[2], async () => ({ uid: 'a', token: tokens.a })), 'Ana')
let now = 0
function device(uid) {
  let saved, mode = 'online'
  const store = {
    async read() { return structuredClone(saved) },
    async update(change) { saved = structuredClone(change(structuredClone(saved))) }
  }
  const http = apiClient(process.argv[2], uid, async () => ({ uid, token: tokens[uid] }))
  const requests = []
  async function request(path, body) {
    if (mode === 'offline') throw Error('Sin señal')
    const response = await http(path, body)
    assert.equal(response.status, 200, path)
    if (body) requests.push(body.operation_id)
    if (mode === 'lost') {
      await response.text()
      throw Error('Respuesta perdida')
    }
    return response
  }
  return {
    open: () => meetingList(store, request, () => now),
    setMode(value) { mode = value },
    requests
  }
}

const ana = device('a'), bea = device('b')
const a = ana.open(), b = bea.open()
await a.download('g')
await b.download('g')
ana.setMode('offline')
const offline = ana.open()
assert.equal((await offline.read()).snapshot.place, 'Plaza')
await offline.undo(await offline.mark('x', 'p', 2))
const key = await offline.mark('x', 'p', 2)
now += 5000
await assert.rejects(offline.sync(), /Sin señal/)
ana.setMode('lost')
await assert.rejects(offline.sync(), /Respuesta perdida/)
ana.setMode('online')
const reopened = ana.open()
await reopened.sync()
assert.deepEqual(ana.requests, [key, key])
assert.equal((await reopened.read()).pending.length, 0)
await b.mark('x', 'p', 2)
await b.mark('x', 'm', 1)
now += 5000
await b.sync()
await reopened.mark('x', 'm', 1)
now += 5000
await reopened.sync()
for (const list of [reopened, b]) {
  const { snapshot, pending } = await list.download('g')
  assert.equal(pending.length, 0)
  assert.equal(snapshot.lines.length, 2)
  for (const line of snapshot.lines) {
    assert.equal(line.status, 'completed')
    assert.equal(line.mismatch, 0)
    assert.equal(line.received, line.quantity)
    assert.equal(line.delivered, line.quantity)
  }
}
