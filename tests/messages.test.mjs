import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { mergePage, messages, MessageError, terminal, noticeTitle } from '../src/messages.ts'

const base = 'https://plantas.test/v1'
const session = async () => ({ uid: 'a', token: 'token' })
const page = (before, ...ids) => ({ before, messages: ids.map(id => ({ id })) })

test('página anterior y sondeo conservan el orden sin repetir mensajes', () => {
  const first = page('3', 3, 4)
  const older = mergePage(first, page('1', 1, 2), true)
  assert.deepEqual(mergePage(older, page('4', 4, 5)), page('1', 1, 2, 3, 4, 5))
  assert.deepEqual(mergePage(first, page('9', 9, 10)), page('9', 9, 10))
  assert.deepEqual(mergePage(first, page(null)), page(null))
})

test('respeta Retry-After entre canjes y conserva la clave al reintentar', async t => {
  let now = 0
  const api = messages(base, session, () => now)
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push(JSON.parse(options.body))
    return requests.length === 1
      ? new Response(null, { status: 429, headers: { 'Retry-After': '12' } })
      : Response.json({ id: 'ok' })
  })
  await assert.rejects(api.send('x', ' hola ', 'key'), { status: 429 })
  now = 11999
  assert.equal(api.wait(), 1)
  await assert.rejects(api.send('y', 'otro', 'otro'), { status: 429 })
  now++
  await api.send('x', ' hola ', 'key')
  assert.deepEqual(requests, Array(2).fill({ request_key: 'key', body: 'hola' }))
})

test('no envía texto vacío, caracteres nulos ni más de 300 caracteres', async t => {
  const api = messages(base, session)
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ id: 'ok' }))
  for (const text of ['   ', 'a\0b', '🌱'.repeat(301)]) await assert.rejects(api.send('x', text, 'key'))
  await api.send('x', '🌱'.repeat(300), 'key')
  assert.equal(mock.mock.callCount(), 1)
})

test('el historial y los avisos viajan con sesión y sin caché', async t => {
  const api = messages(base, session)
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.cache, 'no-store')
    assert.equal(options.headers.Authorization, 'Bearer token')
    assert.equal(options.credentials, 'omit')
    calls.push([options.method, url.slice(base.length)])
    return Response.json([])
  })
  await api.history('x', 'id+1')
  await api.inbox(2, true)
  await api.inbox(1, false)
  await api.read('event:42')
  assert.deepEqual(calls, [
    ['GET', '/trades/x/messages?before=id%2B1'], ['GET', '/me/notifications?page=2&unread=true'],
    ['GET', '/me/notifications?page=1'], ['PUT', '/me/notifications/event%3A42/read']
  ])
})

test('el acceso vencido cierra el chat, un error transitorio permite reintentar', () => {
  for (const code of [401,403,404]) assert.ok(terminal(new MessageError(code)))
  for (const code of [409,429,503]) assert.ok(!terminal(new MessageError(code)))
  assert.equal(noticeTitle('chat.message'), 'Nuevo mensaje')
  assert.equal(noticeTitle('desconocido'), 'Actualización de tu cuenta')
})

test('renderiza mensajes como texto y excluye contenido privado del aviso', async () => {
  const vite = await createServer({ configFile: false, server: { middlewareMode: true,
    hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } })
  try {
    const { Bubbles, Conversation } = await vite.ssrLoadModule('/src/Conversation.tsx')
    const { NoticeRow } = await vite.ssrLoadModule('/src/Inbox.tsx')
    const body = '<strong>privado</strong>'
    const html = renderToStaticMarkup(createElement(Bubbles, { alias: 'Bea',
      rows: [{ id: 'x', mine: 0, body, sent_at: 1800000000 }] }))
    assert.match(html, /&lt;strong&gt;privado/)
    assert.doesNotMatch(html, /<strong>/)
    const notice = { kind: 'chat.message', created_at: 1800000000, read_at: null, body }
    const row = renderToStaticMarkup(createElement(NoticeRow, { notice }))
    assert.match(row, /Abrir chat/)
    assert.match(row, /Marcar como leído/)
    assert.doesNotMatch(row, /privado/)
    const blocked = renderToStaticMarkup(createElement(Conversation, {
      trade: { alias: 'Bea', blocked_by_me: 1, status: 'confirmed' }, initial: true
    }))
    assert.match(blocked, /Desbloquear/)
    assert.doesNotMatch(blocked, /Abrir chat|textarea/)
  } finally { await vite.close() }
})
