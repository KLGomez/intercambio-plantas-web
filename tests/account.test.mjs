import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apiBase, profile, sessionFor, upcoming } from '../src/account.ts'
import { apiClient } from '../src/offline/list.ts'

const base = 'https://plantas.test/v1'
const session = async () => ({ uid: 'a', token: 'test' })

test('acepta HTTPS o desarrollo local, sin credenciales en la URL', () => {
  assert.equal(apiBase(base + '/'), base)
  assert.equal(apiBase('http://localhost:8787/v1'), 'http://localhost:8787/v1')
  for (const url of ['http://plantas.test/v1', 'https://user@plantas.test/v1', base + '?x=1', base + '/me'])
    assert.throws(() => apiBase(url))
})

test('busca sin sesión y conserva sólo los campos públicos de la vista', async t => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.searchParams.get('zone'), 'Quilmes & Sur')
    assert.equal(init.credentials, 'omit')
    assert.equal(init.headers, undefined)
    return Response.json([{ id: 'g', email: 'privado', group_id: 'interno' }])
  })
  const [item] = await upcoming(base, ' Quilmes & Sur ')
  assert.deepEqual(Object.keys(item).sort(), ['group_id','id','integrated','name','place','starts','status','timezone','zone'])
})

test('el cambio de usuario durante la renovación bloquea el envío', async () => {
  let current = { uid: 'a', getIdToken: async () => {
    current = { uid: 'b' }
    return 'test'
  }}
  const read = sessionFor({ current: () => current }, 'a')
  await assert.rejects(read(), /iniciar sesión/)
  await assert.rejects(read(), /sesión cambió/)
})

test('un 401 reintenta una vez con un token nuevo y la misma operación', async t => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    calls.push(init)
    return new Response(null, { status: 401 })
  })
  const user = { uid: 'a', getIdToken: async force => force ? 'nuevo' : 'anterior' }
  const api = apiClient(base, 'a', sessionFor({ current: () => user }, 'a'))
  assert.equal((await api('/trades/x/deliveries', { operation_id: 'same' })).status, 401)
  assert.deepEqual(calls.map(c => c.headers.Authorization), ['Bearer anterior', 'Bearer nuevo'])
  assert.equal(calls[0].body, calls[1].body)
})

test('perfil inexistente, creación por alias y rechazo de otra identidad', async t => {
  let created = false
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, base + '/me')
    assert.equal(init.headers.Authorization, 'Bearer test')
    if (init.method === 'GET') return created
      ? Response.json({ uid: 'a', alias: 'Ana', memberships: [], admin: 0 })
      : new Response(null, { status: 403 })
    created = true
    const { alias } = JSON.parse(init.body)
    return Response.json({ uid: alias === 'Ana' ? 'a' : 'b', alias })
  })
  assert.equal(await profile(base, session), null)
  assert.equal((await profile(base, session, ' Ana ')).alias, 'Ana')
  await assert.rejects(profile(base, session, 'Bea'), /Perfil incorrecto/)
})
