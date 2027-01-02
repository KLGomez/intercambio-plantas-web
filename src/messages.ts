import type { sessionFor } from './account.ts'

export type Message = { id: string; body: string; sent_at: number; mine: number }
export type Page = { messages: Message[]; before: string | null; expires_at: number; server_time: number }
export type Notice = { event_id: string; kind: string; ref: string; created_at: number; read_at: number | null }

const labels: Record<string, string> = {
  'chat.message': 'Nuevo mensaje',
  'trade.requested': 'Recibiste una solicitud de intercambio',
  'trade.negotiating': 'Nueva propuesta de intercambio',
  'trade.accepted': 'La otra persona aceptó la propuesta',
  'trade.confirmed': 'Reserva confirmada',
  'trade.cancelled': 'Trueque cancelado',
  'trade.rejected': 'Solicitud de intercambio rechazada',
  'membership.approved': 'Ingreso al grupo aprobado',
  'membership.rejected': 'Solicitud de ingreso rechazada',
  'membership.suspended': 'Participación suspendida',
  'membership.revoked': 'Acceso al grupo revocado',
  'meeting.cancelled': 'Encuentro cancelado',
  'meeting.rescheduled': 'Cambió la fecha del encuentro'
}
export const noticeTitle = (kind: string) => Object.hasOwn(labels, kind) ? labels[kind] : 'Actualización de tu cuenta'

export class MessageError extends Error {
  status: number
  constructor(status: number) {
    super(status === 404 ? 'Ya no está disponible.' : status === 403 ? 'Acceso revocado.' :
      status === 401 ? 'Volvé a iniciar sesión.' : status === 429 ? 'Alcanzaste el límite de envíos.' :
      status === 409 ? 'Revisá el mensaje antes de enviarlo de nuevo.' : 'No se pudo completar la operación.')
    this.status = status
  }
}

export function terminal(error: unknown) {
  return error instanceof MessageError && [401, 403, 404].includes(error.status)
}

export function mergePage(current: Page | undefined, next: Page, older = false): Page {
  if (!current) return next
  const [first, last] = older ? [next, current] : [current, next]
  const ids = new Set(first.messages.map(m => m.id))
  // If a full page arrived while away, fetch the gap via its cursor.
  if (!older && !next.messages.some(m => ids.has(m.id))) return next
  return { ...next, before: first.before,
    messages: [...first.messages, ...last.messages.filter(m => !ids.has(m.id))] }
}

export function messages(base: string, session: ReturnType<typeof sessionFor>, now = Date.now) {
  let resumeAt = 0
  async function request<T>(path: string, method = 'GET', body?: object): Promise<T> {
    const send = async (force: boolean) => {
      const { token } = await session(force)
      return fetch(base + path, {
        method, credentials: 'omit', cache: 'no-store', redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body)
      })
    }
    let response = await send(false)
    if (response.status === 401) response = await send(true)
    if (response.status === 429) {
      const seconds = Number(response.headers.get('Retry-After'))
      resumeAt = now() + (seconds > 0 && Number.isFinite(seconds) ? seconds : 60) * 1000
    }
    if (!response.ok) throw new MessageError(response.status)
    return response.json()
  }
  const path = (id: string) => '/trades/' + encodeURIComponent(id)
  return {
    wait: () => Math.max(0, Math.ceil((resumeAt - now()) / 1000)),
    history: (id: string, before?: string) => request<Page>(path(id) + '/messages' +
      (before ? '?before=' + encodeURIComponent(before) : '')),
    async send(id: string, text: string, key: string) {
      const body = text.trim()
      if (!body || [...body].length > 300 || body.includes('\0')) throw Error('Escribí de 1 a 300 caracteres.')
      if (resumeAt > now()) throw new MessageError(429)
      return request<{ id: string; sent_at: number }>(path(id) + '/messages', 'POST', { body, request_key: key })
    },
    block: (id: string, enabled: boolean) =>
      request<{ blocked: boolean }>(path(id) + '/block', enabled ? 'PUT' : 'DELETE'),
    inbox: (page: number, unread: boolean) =>
      request<Notice[]>('/me/notifications?page=' + page + (unread ? '&unread=true' : '')),
    read: (id: string) => request('/me/notifications/' + encodeURIComponent(id) + '/read', 'PUT')
  }
}
export type Messaging = ReturnType<typeof messages>
