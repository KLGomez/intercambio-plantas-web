import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { controls, proposal, tradeClient } from '../src/tradeClient.ts'

const line = { item_id: 'p', name: 'Potus', unit: 'gajo', quantity: 2, outgoing: 1 }
const other = { item_id: 'm', name: 'Maceta', unit: 'unidad', quantity: 1, outgoing: 0 }
const trade = { id: 'x', status: 'negotiating', kind: 'swap', revision: 3,
  alias: 'Bea', requested_by_me: 0, my_acceptance: 2, their_acceptance: 3, lines: [line, other] }
const base = 'https://plantas.test/v1'
const session = async () => ({ uid: 'a', token: 'token' })

test('valida cantidades y participantes y envía solo identificadores y cantidades', () => {
  assert.deepEqual(proposal('swap', [line, other]), { kind: 'swap', lines: [
    { item_id: 'p', quantity: 2 }, { item_id: 'm', quantity: 1 }
  ] })
  assert.equal(proposal('gift', [other]).kind, 'gift')
  assert.throws(() => proposal('gift', [line, other]))
  assert.throws(() => proposal('swap', [line]))
  assert.throws(() => proposal('swap', [line, line, other]))
  assert.throws(() => proposal('gift', []))
  for (const quantity of [1.5, 0, -1, 100001, NaN])
    assert.throws(() => proposal('gift', [{ ...line, quantity }]))
})

test('solo se acepta la versión en negociación y se distingue cancelar de rechazar', () => {
  assert.equal(controls(trade).accept, true)
  assert.equal(controls({ ...trade, my_acceptance: 3 }).accept, false)
  assert.equal(controls({ ...trade, status: 'pending' }).accept, false)
  assert.equal(controls(trade).close, 'Rechazar solicitud')
  assert.equal(controls({ ...trade, requested_by_me: 1 }).close, 'Retirar solicitud')
  for (const status of ['confirmed', 'partial']) {
    assert.deepEqual(controls({ ...trade, status }), {
      editing: false, reserved: true, accept: false, close: 'Cancelar reserva'
    })
  }
  for (const status of ['cancelled','rejected','completed']) {
    assert.deepEqual(controls({ ...trade, status }), {
      editing: false, reserved: false, accept: false, close: null
    })
  }
})

test('reutiliza la clave tras perder una respuesta y la renueva tras el éxito', async t => {
  const keys = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, base + '/trades')
    assert.equal(options.cache, 'no-store')
    assert.equal(options.headers.Authorization, 'Bearer token')
    keys.push(JSON.parse(options.body).request_key)
    if (keys.length === 1) throw TypeError('Red')
    return Response.json({ id: 'x' })
  })
  const api = tradeClient(base, session)
  const data = { meeting_id: 'g', item_id: 'p', quantity: 2 }
  await assert.rejects(api.start(data), /Red/)
  assert.equal(await api.start(data), 'x')
  await api.start(data)
  assert.equal(keys[0], keys[1])
  assert.notEqual(keys[1], keys[2])
})

test('un conflicto no dispara una nueva aceptación', async t => {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, base + '/trades/x/accept')
    assert.deepEqual(JSON.parse(options.body), { revision: 3 })
    calls++
    return new Response(null, { status: 409 })
  })
  await assert.rejects(tradeClient(base, session).accept(trade), { status: 409 })
  assert.equal(calls, 1)
})

test('la vista muestra el sentido, las unidades y las aceptaciones de la versión actual', async () => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true,
    hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } })
  try {
    const { Terms, RequestForm } = await vite.ssrLoadModule('/src/Negotiation.tsx')
    const meeting = { id: 'g', starts: 1800000000, timezone: 'America/Argentina/Buenos_Aires', place: 'Plaza' }
    const text = renderToStaticMarkup(createElement(Terms, { trade: { ...trade, ...meeting } }))
    assert.match(text, /Entrego.*Potus.*gajo.*Recibo.*Maceta/)
    assert.match(text, /Falta tu aceptación/)
    assert.match(text, /Bea aceptó/)
    const form = (mine, meetings) => renderToStaticMarkup(createElement(RequestForm,
      { item: { ...other, alias: 'Bea', mine, available: 1 }, meetings }))
    assert.equal(form(1, [meeting]), '')
    assert.equal(form(0, []), '')
    assert.match(form(0, [meeting]), /Enviar solicitud a Bea/)
  } finally { await vite.close() }
})
