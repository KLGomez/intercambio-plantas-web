import type { sessionFor } from './account.ts'

export const labels = {
  pending: 'Solicitud pendiente', approved: 'Acceso aprobado', rejected: 'Solicitud rechazada',
  suspended: 'Participación suspendida', revoked: 'Acceso revocado', withdrawn: 'Solicitud retirada'
}
export const roles = { member: 'Miembro', contributor: 'Colaborador', organizer: 'Organizador' }
export type Role = keyof typeof roles
export type Status = Exclude<keyof typeof labels, 'withdrawn'>
type Access = { role: Role; can_review: number; revision: number }
export type Membership = Access & { group_id: string; status: keyof typeof labels }
export type Account = { uid: string; alias: string; admin: number; memberships: Membership[] }
export type Applicant = Access & { uid: string; alias: string; status: Status; rules_at: number | null }
export type Decision = Exclude<Status, 'pending'>

export function permissions(account: Account, id: string) {
  const own = account.memberships.find(m => m.group_id === id)
  const approved = own?.status === 'approved'
  const review = account.admin === 1 || (approved && own.role === 'organizer' && own.can_review === 1)
  return { own, approved, review, join: !own || own.status === 'withdrawn' }
}

export function decisions(account: Account, group: string, target: Applicant): Decision[] {
  if (!permissions(account, group).review || account.uid === target.uid || !target.rules_at) return []
  if (target.status === 'pending') return ['approved', 'rejected']
  if (target.status === 'approved') return account.admin ? ['suspended', 'revoked'] : ['suspended']
  return account.admin ? ['approved'] : []
}

export function rulesUrl(config: string | undefined, group: string) {
  try {
    const map = JSON.parse(config || '{}')
    if (!Object.hasOwn(map, group)) return
    const url = new URL(map[group])
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href
  } catch { return }
}

export class AccessError extends Error {
  status: number
  constructor(status: number) {
    super(status === 409 ? 'El estado cambió. Actualizá antes de continuar.' :
      status === 403 ? 'No tenés permiso para realizar esta acción.' :
      status === 401 ? 'Volvé a iniciar sesión.' : 'No se pudo completar la operación del grupo.')
    this.status = status
  }
}

export function groupApi(base: string, session: ReturnType<typeof sessionFor>) {
  async function request<T>(path: string, method = 'GET', body?: object): Promise<T> {
    const send = async (force: boolean) => {
      const { token } = await session(force)
      return fetch(base + path, {
        method, cache: 'no-store', redirect: 'error', credentials: 'omit',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body)
      })
    }
    let response = await send(false)
    if (response.status === 401) response = await send(true)
    if (!response.ok) throw new AccessError(response.status)
    return response.json()
  }
  const path = (id: string) => '/groups/' + encodeURIComponent(id) + '/membership'
  const member = (id: string, target: Applicant) => path(id) + 's/' + encodeURIComponent(target.uid)
  return {
    async join(id: string, accepted: boolean) {
      if (!accepted) throw Error('Leé y aceptá las reglas del grupo.')
      return request<Membership>(path(id), 'POST', { accept_rules: true })
    },
    withdraw: (own: Membership) => request<Membership>(path(own.group_id) + '?revision=' + own.revision, 'DELETE'),
    queue: (id: string, status: Status) => request<Applicant[]>(path(id) + 's?status=' + status),
    async decide(id: string, target: Applicant, status: Decision, reason: string) {
      if (!reason.trim()) throw Error('Indicá el motivo de la decisión.')
      return request<Membership>(member(id, target), 'PATCH', { status, reason: reason.trim(), revision: target.revision })
    },
    role: (id: string, target: Applicant, role: Role, delegate: boolean) =>
      request<Membership>(member(id, target) + '/role', 'PUT',
        { role, can_review: role === 'organizer' && delegate, revision: target.revision })
  }
}
export type GroupApi = ReturnType<typeof groupApi>
