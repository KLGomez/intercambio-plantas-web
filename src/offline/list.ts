export type Line = {
  trade_id: string; item_id: string; revision: number; alias: string
  direction: 'give' | 'receive'; name: string; unit: string; quantity: number
  delivered: number; received: number; mismatch: number; status: string
}
export type Snapshot = {
  meeting_id: string; meeting_revision: number; place: string; starts: number
  ends: number; timezone: string; synced_at: number; lines: Line[]
}
type Mark = Pick<Line, 'item_id' | 'revision' | 'direction'> & {
  operation_id: string; meeting_revision: number; previous: number; total: number
}
type Pending = { trade: string; mark: Mark; readyAt: number; conflict?: boolean }
export type State = { snapshot: Snapshot; pending: Pending[]; refreshPending?: boolean }
export type Storage = {
  read(): Promise<State | undefined>
  update(change: (state?: State) => State | undefined): Promise<void>
}
type Api = (path: string, body?: Mark) => Promise<Response>

export function apiClient(base: string, uid: string,
  session: (force?: boolean) => Promise<{ uid: string; token: string }>): Api {
  return async (path, body) => {
    const send = async (force: boolean) => {
      const current = await session(force)
      if (current.uid !== uid || !current.token) throw new Error("Sesión incorrecta")
      return fetch(base + path, {
        method: body ? 'POST' : 'GET', cache: 'no-store', redirect: 'error', credentials: 'omit',
        headers: { Authorization: 'Bearer ' + current.token, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined
      })
    }
    const response = await send(false)
    return response.status === 401 ? send(true) : response
  }
}

export function sections(state: State) {
  const groups = new Map<string, { alias: string; give: Line[]; receive: Line[] }>()
  for (const line of state.snapshot.lines) {
    const group = groups.get(line.trade_id) ?? { alias: line.alias, give: [] as Line[], receive: [] as Line[] }
    group[line.direction].push(line)
    groups.set(line.trade_id, group)
  }
  return groups
}

// One downloaded meeting per account. Keep the pending log and snapshot atomic.
export function meetingList(store: Storage, api: Api, now = Date.now, uuid: () => string = () => crypto.randomUUID()) {
  let syncing: Promise<void> | undefined
  let generation = 0
  async function download(id: string) {
    const version = ++generation
    if ((await store.read())?.pending.length) throw new Error('Hay cambios pendientes')
    const response = await api('/meetings/' + encodeURIComponent(id) + '/my-list')
    if (version !== generation) throw new Error('Descarga cancelada')
    if (response.status === 403 || response.status === 404) {
      await store.update(s => s?.snapshot.meeting_id === id ? undefined : s)
    }
    if (response.status === 404) throw new Error('No hay acuerdos disponibles para este encuentro.')
    if (response.status === 403) throw new Error('Acceso revocado.')
    if (!response.ok) throw new Error('No se pudo actualizar la lista')
    const snapshot: Snapshot = await response.json()
    if (snapshot.meeting_id !== id || !Array.isArray(snapshot.lines)) throw new Error('Lista inválida')
    await store.update(state => {
      if (version !== generation) throw new Error('Descarga cancelada')
      if (state?.pending.length) throw new Error('Hay cambios pendientes')
      return { snapshot, pending: [] }
    })
    const saved = await store.read()
    if (saved?.snapshot.meeting_id !== id) throw new Error('No se pudo guardar la lista')
    return saved
  }

  async function mark(trade: string, item: string, total: number) {
    const key = uuid()
    await store.update(state => {
      const line = state?.snapshot.lines.find(l => l.trade_id === trade && l.item_id === item)
      if (!state || !line) throw new Error('Ficha no disponible')
      const pending = state.pending.filter(p => p.trade === trade && p.mark.item_id === item)
      const previous = pending.at(-1)?.mark.total ?? (line.direction === 'give' ? line.delivered : line.received)
      if (pending.some(p => p.conflict) || !Number.isSafeInteger(total) || total <= previous || total > line.quantity)
        throw new Error('Revisá la cantidad')
      state.pending.push({ trade, readyAt: now() + 5000, mark: {
        operation_id: key, item_id: item, revision: line.revision,
        meeting_revision: state.snapshot.meeting_revision, direction: line.direction, previous, total
      } })
      return state
    })
    return key
  }

  async function undo(key: string) {
    await store.update(state => {
      const p = state?.pending.find(x => x.mark.operation_id === key)
      if (!state || !p || now() >= p.readyAt) throw new Error('Ya venció el plazo para deshacer')
      if (state.pending.some(x => x.trade === p.trade && x.mark.item_id === p.mark.item_id && x.mark.previous >= p.mark.total))
        throw new Error('Deshacé primero la última marca')
      state.pending = state.pending.filter(x => x !== p)
      return state
    })
  }

  async function flush() {
    const state = await store.read()
    if (!state) return
    const blocked = new Set<string>()
    for (const p of state.pending) {
      const lineKey = JSON.stringify([p.trade,p.mark.item_id])
      if (p.conflict || p.readyAt > now() || blocked.has(lineKey)) {
        blocked.add(lineKey)
        continue
      }
      const response = await api('/trades/' + encodeURIComponent(p.trade) + '/deliveries', p.mark)
      if (response.status === 403) {
        await store.update(() => undefined)
        throw new Error('Acceso revocado')
      }
      if (!response.ok && response.status !== 409) throw new Error('Sincronización pendiente')
      const result = response.ok ? await response.json() : null
      if (!result) blocked.add(lineKey)
      await store.update(current => {
        const operation = current?.pending.find(x => x.mark.operation_id === p.mark.operation_id)
        if (!current || !operation) return current
        if (!result) {
          operation.conflict = true
          return current
        }
        for (const line of current.snapshot.lines) {
          if (line.trade_id !== p.trade) continue
          line.status = result.status
          if (line.item_id === p.mark.item_id) {
            line.delivered = result.delivered
            line.received = result.received
            line.mismatch = result.mismatch
          }
        }
        current.pending = current.pending.filter(x => x !== operation)
        // Persist the need for a fresh snapshot even if the next GET fails.
        current.refreshPending = true
        return current
      })
    }
    const latest = state.pending.length ? await store.read() : state
    if (latest?.refreshPending && !latest.pending.length) {
      await download(latest.snapshot.meeting_id)
    }
  }

  function sync() {
    syncing ??= flush().finally(() => { syncing = undefined })
    return syncing
  }

  function connect(onChange: (error?: unknown) => void) {
    const run = () => { if (navigator.onLine) void sync().then(() => onChange(), onChange) }
    window.addEventListener('online', run)
    const timer = window.setInterval(run, 5000)
    run()
    return () => { window.removeEventListener('online', run); window.clearInterval(timer) }
  }

  async function clear(discardPending = false) {
    if (syncing) await syncing.catch(() => undefined)
    generation++
    await store.update(state => {
      if (state?.pending.length && !discardPending) throw new Error('Confirmá si querés descartar los cambios pendientes')
      return undefined
    })
  }

  return { download, mark, undo, sync, connect, clear, read: () => store.read() }
}
