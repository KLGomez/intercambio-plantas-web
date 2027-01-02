import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { draft, listings, publication, preparePhoto } from '../src/listings.ts'

test('la ficha requiere grupo y cantidad entera y empieza sin difusión pública', () => {
  const form = new FormData()
  form.set('category', 'cutting')
  form.set('quantity', '2')
  form.set('unit', ' gajo ')
  assert.throws(() => draft(form), /grupos/)
  form.append('groups','g')
  form.append('groups','g')
  assert.deepEqual(draft(form), { name: undefined, botanical: undefined, quantity: 2, unit: 'gajo',
    groups: ['g'], category: 'cutting', public: false })
  for (const n of ['0','1.2','100001','a']) {
    form.set('quantity',n)
    assert.throws(() => draft(form), /cantidad/)
  }
})

test('un reintento no consume otro espacio ni duplica una publicación', async () => {
  let count = 0
  const ids = []
  const publish = publication({
    async upload() { return { upload_id: String(++count) } },
    async publish(id) {
      ids.push(id)
      if (ids.length === 1) throw Error('Sin señal')
      return { id }
    }
  })
  const photo = new Blob(['photo'])
  await assert.rejects(publish(photo, {}))
  await publish(photo, {})
  await publish(photo, {})
  assert.deepEqual(ids, ['1','1','2'])
})

test('la consulta pública omite autorización y descarta campos privados', async t => {
  const web = listings('https://plantas.test/v1')
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://plantas.test/v1/public/groups/g/items?page=2&q=flor+roja')
    assert.equal(init.headers.has('Authorization'), false)
    assert.equal(init.credentials, 'omit')
    assert.equal(init.cache, 'no-store')
    return Response.json({ items: [{ name: 'Rosa', photo: 'p', category: 'plant', zone: 'Sur',
      alias: 'Ana', available: 3, botanical: 'Rosa', id: 'p' }], suggestions: [] })
  })
  const data = await web.search('g', ' flor roja ', 2)
  assert.deepEqual(Object.keys(data.items[0]).sort(), ['category','name','photo','zone'])
  await assert.rejects(web.album(), /sesión/)
})

test('la preparación reduce el lado mayor y libera la imagen', async t => {
  let closed = false
  const bitmap = { width: 3200, height: 2400, close() { closed = true } }
  const canvas = {
    getContext: () => ({ fillRect() {}, drawImage() {} }),
    toBlob: (resolve, type) => resolve(new Blob(['photo'], { type }))
  }
  globalThis.createImageBitmap = async () => bitmap
  globalThis.document = { createElement: () => canvas }
  t.after(() => { delete globalThis.document; delete globalThis.createImageBitmap })
  await assert.rejects(preparePhoto({ type: 'image/svg+xml' }))
  assert.equal((await preparePhoto({ type: 'image/jpeg' })).type, 'image/webp')
  assert.deepEqual([canvas.width, canvas.height, closed], [1600,1200,true])
})

test('los controles de moderación se limitan a fichas ajenas y con consentimiento para difusión', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true } })
  try {
    const { CatalogCard } = await server.ssrLoadModule('/src/Catalog.tsx')
    const render = (fields = {}, member = true) => renderToStaticMarkup(createElement(CatalogCard, {
      api: {}, group: 'g', member, moderate: true, busy: false,
      item: { id: 'p', name: 'Potus', alias: 'Ana', category: 'plant', opted_in: 1, mine: 0, ...fields }
    }))
    assert.match(render(), /Aprobar difusión pública/)
    assert.doesNotMatch(render({ opted_in: 0 }), /Aprobar difusión pública/)
    assert.doesNotMatch(render({ mine: 1 }), /Ocultar|Aprobar difusión pública/)
    assert.doesNotMatch(render({}, false), /Ana|Ocultar|Aprobar difusión pública/)
  } finally { await server.close() }
})
