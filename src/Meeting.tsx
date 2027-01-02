import { useEffect, useState } from 'react'
import { sections, type State, type Line, type meetingList } from './offline/list.ts'

type Props = { list: ReturnType<typeof meetingList>; meetingId: string; reset?: () => void }

export function Meeting({ list, meetingId, reset }: Props) {
  const [data, setData] = useState<State>()
  const [online, setOnline] = useState(navigator.onLine)
  const [error, setError] = useState('')
  const [now, setNow] = useState(Date.now)
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState<'all' | 'give' | 'receive'>('all')

  useEffect(() => {
    let active = true
    const status = () => setOnline(navigator.onLine)
    const read = async (failure?: unknown) => {
      try {
        const saved = await list.read()
        if (!active) return
        setData(saved)
        if (failure) setError(failure instanceof Error ? failure.message : 'Error de sincronización')
        else if (!saved?.pending.length && saved && !saved.refreshPending) setError('')
      } catch { if (active) setError('No pudimos leer la lista guardada.') }
    }
    // Refresh access and quantities on opening and reconnecting a private list.
    const refresh = async () => {
      if (reset || !navigator.onLine) return
      try {
        const saved = await list.read()
        if (!active || !saved || saved.pending.length || saved.refreshPending) return
        await list.download(meetingId)
        await read()
      } catch (e) { await read(e) }
    }
    void read()
    void refresh()
    window.addEventListener('online', refresh)
    const disconnect = list.connect(read)
    window.addEventListener('online', status)
    window.addEventListener('offline', status)
    return () => {
      active = false
      disconnect()
      window.removeEventListener('online', refresh)
      window.removeEventListener('online', status)
      window.removeEventListener('offline', status)
    }
  }, [list, meetingId, reset])

  useEffect(() => {
    const next = data?.pending.find(p => p.readyAt > now)
    if (!next) return
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, next.readyAt - Date.now()))
    return () => clearTimeout(timer)
  }, [data, now])

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await action()
      setData(await list.read())
      setNow(Date.now())
    } catch (e) {
      setData(await list.read().catch(() => undefined))
      setError(e instanceof Error ? e.message : 'No se pudo guardar el cambio.')
    } finally { setBusy(false) }
  }

  const snapshot = data?.snapshot
  const pending = data?.pending ?? []
  function progress(line: Line) {
    const changes = pending.filter(p => p.trade === line.trade_id && p.mark.item_id === line.item_id)
    const last = changes.at(-1)
    const total = last?.mark.total ?? (line.direction === 'give' ? line.delivered : line.received)
    return { last, total, conflict: changes.some(p => p.conflict) }
  }
  const done = snapshot?.lines.filter(line => progress(line).total === line.quantity).length ?? 0
  function row(line: Line) {
    const { last, total, conflict } = progress(line)
    const give = line.direction === 'give'
    const complete = total === line.quantity
    return <li key={line.item_id}>
      <div className="detail">
        <strong>{line.name || 'Sin nombre'}</strong>
        <span>{total} de {line.quantity} · {line.unit}</span>
        {conflict ? <em>El acuerdo cambió. Revisalo antes de continuar.</em>
          : last ? <em>Pendiente de sincronizar</em>
          : line.mismatch ? <em>Las cantidades difieren. Consultá con {line.alias}.</em> : null}
      </div>
      <div className="actions">
        {last && last.readyAt > now && <button className="undo" disabled={busy}
          onClick={() => run(() => list.undo(last.mark.operation_id))}>Deshacer</button>}
        {!conflict && (!complete ? <button disabled={busy}
          onClick={() => run(() => list.mark(line.trade_id, line.item_id, total + 1))}>
          {give ? 'Entregué' : 'Recibí'} 1</button> : <b>✓ {give ? 'Entregado' : 'Recibido'}</b>)}
      </div>
    </li>
  }
  const format = (seconds: number, options: Intl.DateTimeFormatOptions) =>
    new Date(seconds * 1000).toLocaleString('es-AR', { ...options, timeZone: snapshot?.timezone })
  const time = { hour: '2-digit', minute: '2-digit' } as const
  return <>
    <header>
      <div className="top"><span>Intercambio de Plantas</span><span>{online ? '● En línea' : '○ Sin conexión'}</span></div>
      <h1>Mi lista</h1>
      {snapshot && <>
        <h2>{snapshot.place}</h2>
        <p>{format(snapshot.starts, { weekday: 'long', day: 'numeric', month: 'long' })} · {format(snapshot.starts, time)} a {format(snapshot.ends, time)}</p>
        <progress value={done} max={snapshot.lines.length || 1} />
        <small>{done} de {snapshot.lines.length} artículos completos en mi lista</small>
      </>}
    </header>
    <div className="content">
      {reset && <aside>Demo local · Datos de ejemplo</aside>}
      <div className="sync" role="status">
        {pending.length ? pending.length === 1 ? '1 marca pendiente' : pending.length + ' marcas pendientes' :
          data?.refreshPending ? 'Falta actualizar la lista' :
          snapshot ? 'Guardada en este dispositivo · ' + format(snapshot.synced_at, time) : 'Sin lista guardada'}
        <button disabled={busy || !online || !!pending.length}
          onClick={() => run(() => list.download(meetingId))}>{snapshot ? 'Actualizar' : 'Descargar'}</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {data && <>
        <nav aria-label="Mostrar acuerdos">
          {(['all', 'give', 'receive'] as const).map((key, i) =>
            <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {['Todo', 'Entrego', 'Recibo'][i]}</button>)}
        </nav>
        {Array.from(sections(data), ([id, group]) => {
          if (filter !== 'all' && !group[filter].length) return null
          return <article key={id}>
            <h2><i>{group.alias[0]}</i>{group.alias}</h2>
            {(['give', 'receive'] as const).map(dir =>
              (filter === 'all' || filter === dir) && group[dir].length > 0 &&
              <section key={dir}><h3>{dir === 'give' ? '↗ Entrego' : '↙ Recibo'}</h3>
                <ul>{group[dir].map(row)}</ul></section>)}
          </article>
        })}
        {(reset || pending.some(p => p.conflict)) && <button className="undo" disabled={busy || !online}
          onClick={() => {
            if (!confirm('Se borrarán todas las marcas locales pendientes de este encuentro. ¿Continuar?')) return
            void run(async () => {
              await list.clear(true)
              reset?.()
              await list.download(meetingId)
            })
          }}>{reset ? 'Reiniciar demo' : 'Descartar pendientes y volver a descargar'}</button>}
      </>}
    </div>
  </>
}
