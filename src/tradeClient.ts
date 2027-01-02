import type { sessionFor } from './account.ts'

export const statuses = {
  pending: 'Solicitud pendiente', negotiating: 'En negociación', confirmed: 'Reserva confirmada',
  partial: 'Entrega parcial', completed: 'Completado', rejected: 'Rechazado', cancelled: 'Cancelado'
}
export type Summary = {
  id: string; alias: string; group_id: string; meeting_id: string; starts: number; timezone: string; place: string
  kind: 'swap' | 'gift'; status: keyof typeof statuses; revision: number; requested_by_me: number
  reconfirmation?: 'pending' | 'waiting' | 'expired' | null
  my_acceptance: number | null; their_acceptance: number | null
}
export type Line = { item_id: string; name: string; unit: string; quantity: number; outgoing: number; delivered: number }
export type Detail = Summary & { lines: Line[]; blocked_by_me: number }
export type Option = { id: string; name: string; unit: string; available: number; botanical?: string }
export type Interest = { meeting_id: string; item_id: string; quantity: number }
export type Side = 'mine' | 'theirs'

export function controls(trade: Summary) {
  const editing = trade.status === 'pending' || trade.status === 'negotiating'
  const reserved = trade.status === 'confirmed' || trade.status === 'partial'
  return {
    editing, reserved,
    accept: trade.status === 'negotiating' && trade.my_acceptance !== trade.revision,
    close: reserved ? 'Cancelar reserva' : !editing ? null :
      trade.requested_by_me ? 'Retirar solicitud' : 'Rechazar solicitud'
  }
}

function valid(n: number) { return Number.isSafeInteger(n) && n >= 1 && n <= 100000 }

export function proposal(kind: Summary['kind'], lines: Line[]) {
  if (!lines.length || lines.length > 40 || new Set(lines.map(l => l.item_id)).size !== lines.length)
    throw Error('Elegí entre 1 y 40 fichas distintas.')
  if (lines.some(line => !valid(line.quantity))) throw Error('Revisá las cantidades.')
  const sides = new Set(lines.map(l => l.outgoing))
  if (kind === 'swap' && sides.size !== 2) throw Error('Para un trueque, agregá fichas de ambas personas.')
  if (kind === 'gift' && sides.size !== 1) throw Error('En una entrega solidaria solo una persona ofrece fichas.')
  return { kind, lines: lines.map(({ item_id, quantity }) => ({ item_id, quantity })) }
}

export class TradeError extends Error {
  status: number
  constructor(status: number) {
    const messages: Record<number, string> = {
      401: 'Volvé a iniciar sesión.', 403: 'No tenés permiso para este trueque.',
      404: 'Este trueque ya no está disponible.',
      409: 'Cambió la propuesta, la disponibilidad o el acceso. Revisá los datos antes de continuar.',
      422: 'Revisá las fichas y sus cantidades.'
    }
    super(messages[status] || 'No se pudo completar la operación. Revisá tus trueques.')
    this.status = status
  }
}

export function tradeClient(base: string, session: ReturnType<typeof sessionFor>) {
  const pending = new Map<string, string>()
  async function request<T>(path: string, method = 'GET', body?: object): Promise<T> {
    const send = async (force: boolean) => {
      const { token } = await session(force)
      return fetch(base + '/trades' + path, {
        method, credentials: 'omit', cache: 'no-store', redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body)
      })
    }
    let response = await send(false)
    if (response.status === 401) response = await send(true)
    if (!response.ok) throw new TradeError(response.status)
    return response.json()
  }
  const path = (id: string) => '/' + encodeURIComponent(id)
  return {
    async start(data: Interest) {
      if (!valid(data.quantity)) throw Error('Revisá la cantidad.')
      const key = JSON.stringify([data.meeting_id, data.item_id, data.quantity])
      const request_key = pending.get(key) ?? crypto.randomUUID()
      pending.set(key, request_key)
      const result = await request<{ id: string }>('', 'POST', { ...data, request_key })
      pending.delete(key)
      return result.id
    },
    list: (page: number) => request<Summary[]>('?page=' + page),
    detail: (id: string) => request<Detail>(path(id)),
    album: (id: string, side: Side, page: number) =>
      request<Option[]>(path(id) + '/album?side=' + side + '&page=' + page),
    propose: (trade: Summary, kind: Summary['kind'], lines: Line[]) =>
      request(path(trade.id) + '/proposal', 'PUT', { revision: trade.revision, ...proposal(kind, lines) }),
    accept: (trade: Summary) => request(path(trade.id) + '/accept', 'POST', { revision: trade.revision }),
    cancel: (trade: Summary) => request(path(trade.id) + '/cancel', 'POST', { revision: trade.revision })
  }
}
export type Trades = ReturnType<typeof tradeClient>
