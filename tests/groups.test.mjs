import test from 'node:test'
import assert from 'node:assert/strict'
import { permissions, decisions, groupApi, rulesUrl } from '../src/groups.ts'

const membership = { group_id: 'g', revision: 3, status: 'approved', role: 'organizer', can_review: 1 }
const reviewer = { uid: 'a', admin: 0, memberships: [membership] }
const admin = { uid: 'root', admin: 1, memberships: [] }
const target = { uid: 'b', status: 'pending', rules_at: 1, revision: 4 }
const api = groupApi('https://plantas.test/v1', async () => ({ uid: 'a', token: 'test' }))

test('la delegación solo rige en el grupo correcto y con membresía vigente', () => {
  assert.equal(permissions(reviewer, 'g').review, true)
  assert.equal(permissions(reviewer, 'h').review, false)
  assert.equal(permissions(admin, 'h').approved, false)
  for (const patch of [{ role: 'member' }, { can_review: 0 }, { status: 'suspended' }]) {
    const account = { ...reviewer, memberships: [{ ...membership, ...patch }] }
    assert.equal(permissions(account, 'g').review, false)
  }
})

test('solo se puede pedir ingreso desde un estado inicial o retirado', () => {
  assert.equal(permissions(reviewer, 'h').join, true)
  for (const status of ['withdrawn','pending','approved','rejected','suspended','revoked']) {
    const account = { ...reviewer, memberships: [{ ...membership, status }] }
    assert.equal(permissions(account, 'g').join, status === 'withdrawn')
  }
})

test('no se permite la autoaprobación ni decidir sin reglas aceptadas', () => {
  assert.deepEqual(decisions(reviewer, 'g', target), ['approved','rejected'])
  assert.deepEqual(decisions(reviewer, 'g', { ...target, uid: 'a' }), [])
  assert.deepEqual(decisions(admin, 'g', { ...target, rules_at: null }), [])
  assert.deepEqual(decisions(reviewer, 'h', target), [])
  assert.deepEqual(decisions(reviewer, 'g', { ...target, status: 'approved' }), ['suspended'])
  assert.deepEqual(decisions(admin, 'g', { ...target, status: 'approved' }), ['suspended','revoked'])
  for (const status of ['suspended','rejected','revoked']) {
    assert.deepEqual(decisions(reviewer, 'g', { ...target, status }), [])
    assert.deepEqual(decisions(admin, 'g', { ...target, status }), ['approved'])
  }
})

test('aceptación explícita y enlaces de reglas HTTPS por grupo', async t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('No debe iniciar una solicitud'))
  await assert.rejects(api.join('g', false), /reglas/)
  await assert.rejects(api.decide('g', target, 'approved', '  '), /motivo/)
  assert.equal(rulesUrl('{"g":"https://plantas.test/reglas"}','g'), 'https://plantas.test/reglas')
  for (const config of ['{', '{"g":"javascript:alert()"}', '{"otro":"https://plantas.test"}'])
    assert.equal(rulesUrl(config, 'g'), undefined)
})

test('la moderación envía motivo y revisión sin delegar a un miembro', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.cache, 'no-store')
    assert.equal(init.headers.Authorization, 'Bearer test')
    requests.push([url, init.method, JSON.parse(init.body)])
    return Response.json({})
  })
  await api.decide('g', target, 'approved', '  verificado ')
  await api.role('g', target, 'member', true)
  assert.deepEqual(requests, [
    ['https://plantas.test/v1/groups/g/memberships/b','PATCH',{ revision: 4, status: 'approved', reason: 'verificado' }],
    ['https://plantas.test/v1/groups/g/memberships/b/role','PUT',{ revision: 4, role: 'member', can_review: false }]
  ])
})

test('ante un conflicto o permiso revocado no repite la decisión', async t => {
  const statuses = [409,403]
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: statuses.shift() }))
  await assert.rejects(api.decide('g', target, 'approved', 'verificado'), { status: 409 })
  await assert.rejects(api.queue('g', 'pending'), { status: 403 })
})
