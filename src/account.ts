import type { Account } from './groups.ts'

export type User = { uid: string; getIdToken(force?: boolean): Promise<string> }
export type Identity = {
  current(): User | null
  watch(listener: (user: User | null) => void): () => void
  login(provider: 'google' | 'facebook'): Promise<unknown>
  logout(): Promise<void>
}

export type Encounter = {
  id: string; group_id: string; name: string; zone: string; place: string; starts: number
  timezone: string; status: 'confirmed' | 'tentative'; integrated: boolean
}

export function apiBase(value: string) {
  const url = new URL(value)
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' &&
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) ||
      url.username || url.password || url.search || url.hash || !url.pathname.match(/\/v1\/?$/))
    throw Error('Revisá VITE_API_BASE_URL.')
  return url.href.replace(/\/$/, '')
}

export async function upcoming(base: string, zone: string, signal?: AbortSignal): Promise<Encounter[]> {
  const url = new URL(base + '/meetings')
  if (zone.trim()) url.searchParams.set('zone', zone.trim())
  const response = await fetch(url, { signal, credentials: 'omit', cache: 'no-store' })
  if (!response.ok) throw Error('No se pudieron consultar los encuentros.')
  const rows = await response.json()
  if (!Array.isArray(rows)) throw Error('Respuesta de encuentros inválida.')
  return rows.map(({ id, group_id, name, zone, place, starts, timezone, status, integrated }) =>
    ({ id, group_id, name, zone, place, starts, timezone, status, integrated }))
}

export function sessionFor(identity: Pick<Identity, 'current'>, uid: string) {
  return async (force = false) => {
    const user = identity.current()
    if (!user || user.uid !== uid) throw Error('La sesión cambió.')
    const token = await user.getIdToken(force)
    if (identity.current() !== user || !token) throw Error('Volvé a iniciar sesión.')
    return { uid, token }
  }
}

export async function profile(base: string, session: ReturnType<typeof sessionFor>, alias?: string): Promise<Account | null> {
  const { token, uid } = await session()
  const response = await fetch(base + '/me', {
    method: alias === undefined ? 'GET' : 'PUT',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: alias === undefined ? undefined : JSON.stringify({ alias: alias.trim() }),
    cache: 'no-store', redirect: 'error', credentials: 'omit'
  })
  if (response.status === 403 && alias === undefined) return null
  if (!response.ok) throw Error(response.status === 403 ? 'Cuenta suspendida.' : 'No se pudo consultar el perfil.')
  const data = await response.json()
  if (data.uid !== uid || !data.alias) throw Error('Perfil incorrecto.')
  if (alias !== undefined) return profile(base, session)
  return { uid, alias: String(data.alias), admin: data.admin, memberships: data.memberships }
}
