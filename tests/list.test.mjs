import assert from 'node:assert/strict'
import test from 'node:test'
import { meetingList, sections, apiClient } from '../src/offline/list.ts'

async function setup() {
  let value, count = 0
  const state = { time: 0, mode: 200, calls: [], delivered: 0 }
  const store = {
    async read() { return structuredClone(value) },
    async update(fn) { value = structuredClone(fn(structuredClone(value))) }
  }
  const api = async (path, mark) => {
    if (!mark) {
      if (state.failDownload) throw new Error('Sin señal')
      const line = { trade_id: 't', alias: 'Marta', quantity: 2, delivered: state.delivered, received: 0, revision: 4 }
      return Response.json({ meeting_id: 'm', meeting_revision: 2, lines: [
        { ...line, item_id: 'p', direction: 'give' },
        { ...line, item_id: 's', direction: 'receive' }
      ] })
    }
    state.calls.push(mark)
    assert.equal(path, '/trades/t/deliveries')
    if (!state.mode) throw new Error('Sin señal')
    if (state.mode !== 200) return new Response(null, { status: state.mode })
    state.delivered = mark.total
    return Response.json({ status: 'partial', delivered: mark.total, received: 0, mismatch: 1 })
  }
  const restart = () => meetingList(store, api, () => state.time, () => String(++count))
  const list = restart()
  await list.download('m')
  return { list, restart, state }
}

test('deshacer sin conexión y reabrir antes de sincronizar', async () => {
  const { list, restart, state } = await setup()
  const group = sections(await list.read()).get('t')
  assert.equal(group.give[0].item_id, 'p')
  assert.equal(group.receive[0].item_id, 's')
  const first = await list.mark('t','p',2)
  state.time = 4900
  await list.sync()
  assert.equal(state.calls.length,0)
  await list.undo(first)
  const next = await list.mark('t','p',2)
  const reopened = restart()
  state.time += 5000
  await assert.rejects(reopened.undo(next))
  await Promise.all([reopened.sync(),reopened.sync()])
  assert.deepEqual(state.calls.map(x => x.operation_id),[next])
  assert.equal((await reopened.read()).pending.length,0)
})

test('el reintento conserva la clave y la revisión',async () => {
  const { list, restart, state } = await setup()
  await list.mark('t','s',1)
  state.time = 5000
  state.mode = 0
  await assert.rejects(list.sync())
  state.mode = 200
  await restart().sync()
  assert.deepEqual(state.calls[0],state.calls[1])
  assert.equal(state.calls[1].direction,'receive')
  assert.equal(state.calls[1].revision,4)
  assert.equal(state.calls[1].meeting_revision,2)
})

test('un conflicto conserva las operaciones y requiere revisión',async () => {
  const { list,state } = await setup()
  await list.mark('t','p',1)
  await list.mark('t','p',2)
  state.time = 5000
  state.mode = 409
  await list.sync()
  await list.sync()
  assert.equal(state.calls.length,1)
  assert.equal((await list.read()).pending[0].conflict,true)
  await assert.rejects(list.download('m'))
  await assert.rejects(list.clear())
  await list.clear(true)
  assert.equal(await list.read(),undefined)
})

test('reanuda la descarga tras perder conexión sin reenviar una entrega confirmada', async () => {
  const { list, restart, state } = await setup()
  await list.mark('t', 'p', 2)
  state.time = 5000
  state.failDownload = true
  await assert.rejects(list.sync(), /Sin señal/)
  const saved = await list.read()
  assert.equal(saved.pending.length, 0)
  assert.equal(saved.refreshPending, true)
  assert.equal(saved.snapshot.lines[0].delivered, 2)
  state.failDownload = false
  await restart().sync()
  assert.equal(state.calls.length, 1)
  assert.ok(!(await list.read()).refreshPending)
})

test('revocación elimina la lista y la cola',async () => {
  const { list,state } = await setup()
  await list.mark('t','p',1)
  state.time = 5000
  state.mode = 403
  await assert.rejects(list.sync())
  assert.equal(await list.read(),undefined)
})

test('rechaza cantidades inválidas y sesiones de otra cuenta',async () => {
  const {list} = await setup()
  for (const total of [0,1.5,3]) await assert.rejects(list.mark('t','p',total))
  const api = apiClient('/v1','a',async () => ({uid:'b',token:'test'}))
  await assert.rejects(api('/meetings/m/my-list'), /Sesión incorrecta/)
})
