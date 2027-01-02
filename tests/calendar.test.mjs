import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { calendarClient, CalendarConflict, dates, localValue, moveDates, stamp } from '../src/calendarClient.ts'

const api = calendarClient('https://plantas.test/v1', async () => ({ uid: 'a', token: 'test' }))
const start = '2032-01-10T10:30'
const group = { id: 'g', name: 'Verde', timezone: 'America/Argentina/Buenos_Aires' }
const event = { id: 'm', group_id: 'g', status: 'tentative', revision: 2, load_status: 'draft',
  place: 'Plaza', starts: stamp(start), ends: stamp(start) + 3600 }

test('interpreta la hora de Buenos Aires aunque el dispositivo use otra zona', () => {
  assert.equal(stamp(start), Date.UTC(2032, 0, 10, 13, 30) / 1000)
  assert.equal(localValue(stamp('2032-02-29T23:59')), '2032-02-29T23:59')
  for (const date of ['2031-02-29T10:00', '2032-01-10T24:10', '']) assert.throws(() => stamp(date))
})

test('valida fin y vencimiento de reconfirmaciones', () => {
  const form = new FormData()
  form.set('starts', start)
  form.set('ends', start)
  assert.throws(() => dates(form, 1))
  form.set('ends', '2032-01-10T11:30')
  form.set('deadline', '2032-01-10T10:31')
  assert.throws(() => moveDates(form, 1))
  form.set('deadline', '2032-01-09T18:00')
  const move = moveDates(form, 1)
  assert.equal(move.ends - move.starts, 3600)
  assert.throws(() => moveDates(form, move.reconfirm_by))
  assert.throws(() => dates(form, move.starts))
})

test('no repite una cancelación en conflicto ni envía otro número de versión', async t => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([url, JSON.parse(init.body)])
    assert.equal(init.headers.Authorization, 'Bearer test')
    assert.equal(init.cache, 'no-store')
    return new Response(null, { status: 409 })
  })
  await assert.rejects(api.update(event, 'cancel'), CalendarConflict)
  assert.deepEqual(calls, [['https://plantas.test/v1/groups/g/meetings/m/cancel', { revision: 2 }]])
})

test('reconfirma solo el trueque elegido con la versión de la nueva fecha', async t => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://plantas.test/v1/trades/x/reconfirm')
    assert.deepEqual(JSON.parse(init.body), { revision: 3, accept: false })
    return Response.json({ status: 'cancelled' })
  })
  assert.equal((await api.reply({ trade_id: 'x', revision: 3 }, false)).status, 'cancelled')
})

test('muestra las acciones válidas y distingue la confirmación propia de la ajena', async () => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true } })
  try {
    const { EventCard, ChangeCard } = await vite.ssrLoadModule('/src/Calendar.tsx')
    const { tradeStatus } = await vite.ssrLoadModule('/src/Negotiation.tsx')
    const render = fields => renderToStaticMarkup(createElement(EventCard, { group, event: { ...event, ...fields } }))
    assert.match(render({}), /Publicar.*Confirmar fecha.*Reprogramar/)
    assert.doesNotMatch(render({ status: 'cancelled' }), /Publicar|Reprogramar|Cancelar encuentro/)
    assert.doesNotMatch(render({ status: 'confirmed', load_status: 'published' }), /Publicar|Confirmar fecha/)
    const change = { ...event, alias: 'Bea', previous_start: event.starts - 86400,
      reconfirm_by: event.starts - 7200, timezone: group.timezone }
    const output = renderToStaticMarkup(createElement(ChangeCard, { change }))
    assert.match(output, /Bea.*Antes.*Nuevo inicio.*Confirmar fecha.*No puedo asistir/)
    assert.match(tradeStatus({ reconfirmation: 'waiting', alias: 'Bea' }), /Falta que confirme Bea/)
    assert.match(tradeStatus({ reconfirmation: 'pending' }), /Reconfirmá/)
    assert.match(tradeStatus({ reconfirmation: 'expired' }), /vencido/)
  } finally { await vite.close() }
})
