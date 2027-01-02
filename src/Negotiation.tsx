import { Conversation } from './Conversation'
import type { Messaging } from './messages'
import { useEffect, useState } from 'react'
import { failure } from './Album'
import type { Encounter } from './account'
import type { Private } from './listings'
import { controls, proposal, statuses, type Detail, type Line, type Option,
  type Side, type Summary, type Trades } from './tradeClient'

export type RequestProps = { api: Trades; meetings: Encounter[]; open: (id: string) => void }

function date(meeting: Pick<Encounter, 'starts' | 'timezone'>) {
  return new Date(meeting.starts * 1000).toLocaleString('es-AR', {
    timeZone: meeting.timezone, dateStyle: 'medium', timeStyle: 'short'
  })
}

export function RequestForm({ item, api, meetings, open }: RequestProps & { item: Private }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (item.mine !== 0 || !meetings.length || item.available < 1) return null
  return <details className="trade">
    <summary>Solicitar intercambio</summary>
    <form onSubmit={async e => {
      e.preventDefault()
      if (busy) return
      const form = new FormData(e.currentTarget)
      setBusy(true)
      setError('')
      try {
        open(await api.start({ item_id: item.id, meeting_id: String(form.get('meeting')),
          quantity: Number(form.get('quantity')) }))
      } catch (err) { setError(failure(err)); setBusy(false) }
    }}>
      <label>Encuentro<select name="meeting" required>
        {meetings.map(m => <option key={m.id} value={m.id}>{date(m)} · {m.place}</option>)}
      </select></label>
      <label>Cantidad ({item.unit})<input type="number" min={1} max={Math.min(100000, item.available)}
        name="quantity" defaultValue={1} required /></label>
      <p>El stock se reserva cuando ambos aceptan la misma propuesta.</p>
      <button disabled={busy}>Enviar solicitud a {item.alias}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  </details>
}

function Picker({ api, trade, lines, add }: {
  api: Trades; trade: Detail; lines: Line[]; add: (line: Line) => void
}) {
  const [query, setQuery] = useState<{ side: Side; page: number }>({ side: 'mine', page: 1 })
  const [items, setItems] = useState<Option[]>()
  const [error, setError] = useState('')
  const { side, page } = query
  useEffect(() => {
    let active = true
    setItems(undefined)
    setError('')
    api.album(trade.id, query.side, query.page).then(rows => { if (active) setItems(rows) })
      .catch(e => { if (active) setError(failure(e)) })
    return () => { active = false }
  }, [api, trade.id, query])
  return <section>
    <h3>Agregar fichas del grupo</h3>
    <nav aria-label="Elegir álbum">
      <button type="button" aria-pressed={side === 'mine'} onClick={() => setQuery({ side: 'mine', page: 1 })}>Ofrezco</button>
      <button type="button" aria-pressed={side === 'theirs'} onClick={() => setQuery({ side: 'theirs', page: 1 })}>Pido</button>
    </nav>
    {error && <p role="alert">{error}</p>}
    {!items && !error && <p>Cargando fichas…</p>}
    {items?.length === 0 && <p>Sin fichas disponibles en esta página.</p>}
    {items?.map(item => {
      const included = lines.some(l => l.item_id === item.id)
      return <div key={item.id} className="trade-row">
        <div><strong>{item.name}</strong><br />{item.available} disponibles · {item.unit}</div>
        <button type="button" disabled={included || lines.length >= 40}
          onClick={() => add({ item_id: item.id, quantity: 1, unit: item.unit, name: item.name,
            outgoing: Number(side === 'mine'), delivered: 0 })}>{included ? 'En la propuesta' : 'Agregar'}</button>
      </div>
    })}
    {(page > 1 || items?.length === 12) && <div className="controls">
      <button type="button" disabled={page === 1} onClick={() => setQuery({ side, page: page - 1 })}>Anterior</button>
      <button type="button" disabled={items?.length !== 12} onClick={() => setQuery({ side, page: page + 1 })}>Siguiente</button>
    </div>}
  </section>
}

function Editor({ trade, api, save, close, busy }: {
  trade: Detail; api: Trades; save: (action: () => Promise<unknown>) => void; close: () => void; busy: boolean
}) {
  const [kind, setKind] = useState(trade.kind)
  const [lines, setLines] = useState(trade.lines)
  const [error, setError] = useState('')
  return <form onSubmit={e => {
    e.preventDefault()
    try { proposal(kind, lines) } catch (e) { setError(failure(e)); return }
    save(() => api.propose(trade, kind, lines))
  }}>
    <fieldset disabled={busy}>
      <label>Tipo de acuerdo<select value={kind} onChange={e => setKind(e.target.value as Detail['kind'])}>
        <option value="swap">Trueque</option><option value="gift">Entrega solidaria</option>
      </select></label>
      {lines.map(line => <div className="trade-row" key={line.item_id}>
        <label>{line.outgoing ? 'Entrego' : 'Recibo'} · {line.name} ({line.unit})
          <input type="number" min={1} max={100000} required value={line.quantity || ''}
            onChange={e => setLines(lines.map(l => l === line ? { ...l, quantity: Number(e.target.value) } : l))} />
        </label>
        <button type="button" className="undo" onClick={() => setLines(lines.filter(l => l !== line))}>Quitar</button>
      </div>)}
      <Picker api={api} trade={trade} lines={lines} add={line => setLines([...lines, line])} />
      <p>Enviar reemplaza la propuesta anterior. Las dos personas deberán aceptar esta versión.</p>
      {error && <p role="alert">{error}</p>}
      <div className="controls"><button>Enviar propuesta</button>
        <button className="undo" type="button" onClick={close}>Descartar edición</button></div>
    </fieldset>
  </form>
}

export function tradeStatus(trade: Summary) {
  if (trade.reconfirmation === 'pending') return 'Reconfirmá la nueva fecha'
  if (trade.reconfirmation === 'waiting') return 'Falta que confirme ' + trade.alias
  if (trade.reconfirmation === 'expired') return 'Plazo de reconfirmación vencido'
  return statuses[trade.status]
}

export function Terms({ trade }: { trade: Detail }) {
  return <>
    <h2>{trade.alias}</h2>
    <p>{date(trade)} · {trade.place}</p>
    <strong>{tradeStatus(trade)}</strong>
    <p>{trade.status === 'pending' ? (trade.requested_by_me ? 'Solicitud enviada' : 'Solicitud recibida')
      : trade.kind === 'gift' ? 'Entrega solidaria' : 'Trueque'} · Versión {trade.revision}</p>
    {[1, 0].map(direction => {
      const rows = trade.lines.filter(line => line.outgoing === direction)
      return rows.length > 0 && <section key={direction}>
        <h3>{direction ? 'Entrego' : 'Recibo'}</h3>
        {rows.map(l => <div key={l.item_id} className="trade-row">
          <span>{l.name} · {l.unit}</span><strong>× {l.quantity}</strong>
        </div>)}
      </section>
    })}
    {trade.status === 'negotiating' && <aside>
      {trade.my_acceptance === trade.revision ? 'Ya aceptaste' : 'Falta tu aceptación'} · {
        trade.their_acceptance === trade.revision ? trade.alias + ' aceptó' : 'Falta la aceptación de ' + trade.alias}
    </aside>}
  </>
}

type PanelProps = { calendar: () => void; messaging: Messaging; initialChat: boolean; api: Trades; id: string; open: (id: string) => void; download: (id: string) => void }

export function TradePanel({ calendar, messaging, initialChat, api, id, open, download }: PanelProps) {
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [list, setList] = useState<Summary[]>()
  const [trade, setTrade] = useState<Detail>()
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let active = true
    setError('')
    setTrade(undefined)
    setList(undefined)
    setEditing(false)
    async function load() {
      if (id) {
        const result = await api.detail(id)
        if (active) setTrade(result)
      } else {
        const result = await api.list(page)
        if (active) setList(result)
      }
    }
    load().catch(e => { if (active) setError(failure(e)) })
    return () => { active = false }
  }, [api, id, version, page])
  function refresh() { setVersion(v => v + 1) }
  async function save(action: () => Promise<unknown>) {
    if (busy) return
    setBusy(true)
    setNotice('')
    try { await action() }
    catch (err) { setNotice(failure(err)) }
    finally { setBusy(false); refresh() }
  }
  const options = trade && controls(trade)
  return <section className="trade">
    <div className="sync">
      {id ? <button disabled={busy} onClick={() => { setNotice(''); open('') }}>← Mis trueques</button>
        : <h2>Mis trueques</h2>}
      {!editing && <button disabled={busy} onClick={() => { setNotice(''); refresh() }}>Actualizar</button>}
    </div>
    {notice && <p role="alert">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {!list && !trade && !error && <p role="status">Cargando…</p>}
    {!id && list && <>
      {!list.length && <p>{page === 1 ? 'Todavía no tenés trueques. Elegí una ficha en el catálogo de tu grupo.' : 'No hay más trueques.'}</p>}
      {list.map(row => <button className="trade-card" key={row.id} onClick={() => open(row.id)}>
        <strong>{row.alias} · {tradeStatus(row)}</strong>
        <span>{date(row)} · {row.place}</span>
        <span>{row.requested_by_me ? 'Enviado' : 'Recibido'} · Ver detalle →</span>
      </button>)}
      {(page > 1 || list.length === 20) && <div className="controls">
        <button disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
        <button disabled={list.length < 20} onClick={() => setPage(page + 1)}>Siguiente</button>
      </div>}
    </>}
    {trade && trade.id === id && options && <article>
      <Terms trade={trade} />
      {!editing && <Conversation key={trade.id} api={messaging} trade={trade} initial={initialChat} />}
      {editing ? <Editor trade={trade} api={api} save={save} busy={busy} close={() => setEditing(false)} /> :
        <div className="controls">
          {options.editing && <button disabled={busy} onClick={() => setEditing(true)}>
            {trade.status === 'pending' ? 'Armar propuesta' : 'Hacer contrapropuesta'}</button>}
          {options.accept && <button disabled={busy} onClick={() => {
            if (confirm('¿Aceptar la versión ' + trade.revision + '? Al aceptar ambos se reservarán las cantidades.'))
              void save(() => api.accept(trade))
          }}>Aceptar propuesta</button>}
          {trade.reconfirmation === 'pending' && <button disabled={busy} onClick={calendar}>Revisar fecha</button>}
          {options.reserved && !trade.reconfirmation && <button disabled={busy} onClick={() => download(trade.meeting_id)}>Abrir Mi lista</button>}
          {options.close && <button className="undo" disabled={busy} onClick={() => {
            if (confirm('¿' + options.close + ' con ' + trade.alias + '?' +
              (options.reserved ? ' Se liberarán solo las cantidades pendientes de entrega.' : '')))
              void save(() => api.cancel(trade))
          }}>{options.close}</button>}
        </div>}
    </article>}
  </section>
}
