import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('los controles de participación reflejan el estado de cada cuenta', async () => {
  const server = await createServer({
    configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true }
  })
  try {
    const { Group } = await server.ssrLoadModule('/src/Participation.tsx')
    const render = (memberships, admin = 0) => renderToStaticMarkup(createElement(Group, {
      id: 'g', name: 'Jardín', account: { uid: 'a', admin, memberships }, api: {}, refresh: async () => {}
    }))
    const own = { group_id: 'g', status: 'pending', role: 'member', can_review: 0, revision: 1 }
    const form = render([])
    assert.match(form, /Solicitar ingreso/)
    assert.match(form, /type="checkbox"[^>]*required/)
    assert.doesNotMatch(form, /checked|Gestionar participantes/)
    assert.match(render([own]), /Retirar solicitud/)
    assert.doesNotMatch(render([own]), /Solicitar ingreso/)
    const organizer = { ...own, role: 'organizer', status: 'approved', can_review: 1 }
    assert.match(render([organizer]), /Gestionar participantes/)
    assert.match(render([], 1), /Gestionar participantes/)
    for (const override of [{ group_id: 'h' }, { can_review: 0 }, { status: 'revoked' }])
      assert.doesNotMatch(render([{ ...organizer, ...override }]), /Gestionar participantes/)
  } finally { await server.close() }
})
