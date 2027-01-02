import type { sessionFor } from './account.ts'

export const rules = { manual: 'Carga manual', last_sunday: 'Último domingo', second_saturday: 'Segundo sábado' }
export type Rule = keyof typeof rules
export type Group = { id: string; name: string; zone: string; timezone: string; integrated: number
  recurrence: Rule | null; revision: number }
type Dates = { starts: number; ends: number }
type Revision = { revision: number }
export type Event = Revision & Dates & {
  id: string; group_id: string; place: string; status: 'tentative' | 'confirmed' | 'cancelled' | 'closed'
  load_status: 'draft' | 'published'; previous_start: number | null; reconfirm_by: number | null
}
export type Schedule = { group: Group; meetings: Event[] }
export type Change = Revision & Dates & { trade_id: string; meeting_id: string; alias: string; place: string
  group_name: string; timezone: string; previous_start: number; reconfirm_by: number }
type NewMeeting = Dates & { place: string; status: 'tentative' | 'confirmed'; months: number; publish: boolean; source?: string }
type Move = Dates & { reconfirm_by: number }

export const dateLabel = (value: number, zone: string) => new Date(value * 1000).toLocaleString('es-AR',
  { timeZone: zone, dateStyle: 'medium', timeStyle: 'short' })

// The pilot uses the same fixed Buenos Aires offset as calendar.series on the server.
export function localValue(stamp: number) {
  return new Date((stamp - 10800) * 1000).toISOString().slice(0, 16)
}

export function stamp(value: string) {
  const seconds = Date.parse(value + ':00-03:00') / 1000
  if (!Number.isInteger(seconds) || seconds <= 0 || seconds >= 4102444800 || localValue(seconds) !== value)
    throw Error('Revisá la fecha y la hora.')
  return seconds
}

export function dates(form: FormData, now = Date.now() / 1000) {
  const starts = stamp(String(form.get('starts')))
  const ends = stamp(String(form.get('ends')))
  if (starts <= now || ends <= starts) throw Error('Elegí un inicio futuro y una finalización posterior.')
  return { starts, ends }
}

export function moveDates(form: FormData, now = Date.now() / 1000): Move {
  const range = dates(form, now)
  const reconfirm_by = stamp(String(form.get('deadline')))
  if (reconfirm_by <= now || reconfirm_by > range.starts)
    throw Error('El plazo debe ser futuro y terminar como máximo al inicio del encuentro.')
  return { ...range, reconfirm_by }
}

export class CalendarConflict extends Error {}

export function calendarClient(base: string, session: ReturnType<typeof sessionFor>) {
  async function call<T>(path: string, method = 'GET', body?: object): Promise<T> {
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
    if (!response.ok) {
      if (response.status === 422) {
        const data = await response.json().catch(() => null)
        throw Error(typeof data?.detail === 'string' ? data.detail : 'Revisá los datos ingresados.')
      }
      if (response.status === 409) throw new CalendarConflict('La fecha ya está ocupada, el plazo venció o cambió la versión. Revisá el calendario actualizado.')
      if (response.status === 403) throw new CalendarConflict('No tenés permisos para administrar este grupo.')
      if (response.status === 401) throw Error('Volvé a iniciar sesión.')
      throw Error('No se pudo completar la operación. Consultá el calendario antes de reintentar.')
    }
    return response.json()
  }
  const group = (id: string) => '/groups/' + encodeURIComponent(id)
  return {
    groups: () => call<Group[]>('/me/calendars'),
    createGroup: (name: string, zone: string, integrated: boolean, recurrence: Rule) =>
      call<Group>('/groups', 'POST', { name, zone, integrated, recurrence }),
    calendar: (id: string) => call<Schedule>(group(id) + '/calendar'),
    schedule: (g: Group, recurrence: Rule) =>
      call(group(g.id) + '/schedule', 'PATCH', { revision: g.revision, recurrence }),
    create: (id: string, data: NewMeeting) => call<Event[]>(group(id) + '/meetings', 'POST', data),
    update: (event: Event, action: 'publish' | 'confirm' | 'cancel' | 'reschedule', data?: Move) =>
      call<Event>(group(event.group_id) + '/meetings/' + encodeURIComponent(event.id) + '/' + action,
        'POST', { ...data, revision: event.revision }),
    pending: () => call<Change[]>('/me/reconfirmations'),
    reply: (change: Change, accept: boolean) =>
      call<{ meeting_revision: number; status: string }>('/trades/' + encodeURIComponent(change.trade_id) +
        '/reconfirm', 'POST', { revision: change.revision, accept })
  }
}
export type CalendarApi = ReturnType<typeof calendarClient>
