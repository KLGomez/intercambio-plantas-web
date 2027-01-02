import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

test('la caché sirve la portada sin red y deja pasar los datos privados', async () => {
  const listeners = {}
  const sdk = 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js'
  const origin = 'https://plantas.test'
  const saved = new Map()
  const cache = {
    async addAll(paths) { for (const path of paths) saved.set(path, 'cached ' + path) },
    async match(path) { return saved.get(path) }
  }
  runInNewContext(readFileSync(new URL('../src/worker.js', import.meta.url), 'utf8'), {
    URL, files: ['/index.html', '/assets/main.js', sdk], cacheName: 'plantas-shell-test',
    caches: { open: async () => cache },
    self: { location: { origin }, addEventListener(type, handler) { listeners[type] = handler } },
    fetch() { throw Error('Sin conexión') }
  })
  let installed
  listeners.install({ waitUntil(p) { installed = p } })
  await installed
  function request(path, method = 'GET') {
    let response
    listeners.fetch({
      request: { url: new URL(path, origin).href, method },
      respondWith(p) { response = p }
    })
    return response
  }
  assert.equal(await request('/'), 'cached /index.html')
  assert.equal(await request('/assets/main.js'), 'cached /assets/main.js')
  assert.equal(request('/v1/meetings/g/my-list'), undefined)
  assert.equal(request('/v1/trades/x/messages'), undefined)
  assert.equal(request('/v1/me/notifications?page=1'), undefined)
  assert.equal(request('/v1/trades/x/deliveries', 'POST'), undefined)
  assert.equal(await request(sdk), 'cached ' + sdk)
  assert.equal(request(sdk + '?token=abc'), undefined)
  assert.equal(request('https://otro.test/index.html'), undefined)
})
