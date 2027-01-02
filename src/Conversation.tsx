import { useCallback, useEffect, useRef, useState } from 'react'
import { mergePage, terminal, type Message, type Messaging, type Page } from './messages'
import type { Detail } from './tradeClient'
import { failure } from './Album'

const timestamp = (seconds: number) => new Date(seconds * 1000).toLocaleString('es-AR',
  { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function Bubbles({ rows, alias }: { rows: Message[]; alias: string }) {
  return <div role="log" aria-label={'Mensajes con ' + alias}>
    {rows.map(row => <div key={row.id} className={row.mine ? 'bubble own' : 'bubble'}>
      <small>{row.mine ? 'Vos' : alias} · {timestamp(row.sent_at)}</small>
      <p>{row.body}</p>
    </div>)}
  </div>
}

type ChatProps = { api: Messaging; trade: Detail; close: (reason: string) => void }

function Thread({ api, trade, close }: ChatProps) {
  const [page, setPage] = useState<Page>()
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [loading, setLoading] = useState(false)
  const [wait, setWait] = useState(api.wait)
  const [error, setError] = useState('')
  const [sendError, setSendError] = useState('')
  const key = useRef('')
  const alive = useRef(false)
  const reading = useRef(false)
  const scroll = useRef<HTMLDivElement>(null)
  const jump = useRef(true)
  const deadline = useRef(Infinity)
  const expire = useCallback(() => {
    if (!alive.current) return
    alive.current = false
    close('La conversación ya no está disponible.')
  }, [close])
  const load = useCallback(async (before?: string) => {
    if (reading.current || !alive.current) return
    reading.current = true
    setLoading(true)
    const started = Date.now()
    try {
      const next = await api.history(trade.id, before)
      if (!alive.current) return
      deadline.current = started + (next.expires_at - next.server_time) * 1000
      if (Date.now() >= deadline.current) return expire()
      const box = scroll.current
      const height = box?.scrollHeight ?? 0
      const follow = jump.current || !box || height - box.scrollTop - box.clientHeight < 60
      setPage(current => mergePage(current, next, !!before))
      setError('')
      requestAnimationFrame(() => {
        const view = scroll.current
        if (!view) return
        if (before) view.scrollTop += view.scrollHeight - height
        else if (follow) view.scrollTop = view.scrollHeight
        jump.current = false
      })
    } catch (e) {
      if (terminal(e)) expire()
      else if (alive.current) setError(failure(e))
    } finally {
      reading.current = false
      if (alive.current) setLoading(false)
    }
  }, [api, trade.id, expire])
  useEffect(() => {
    alive.current = true
    const poll = () => {
      if (Date.now() >= deadline.current) return expire()
      if (!document.hidden && navigator.onLine) void load()
    }
    void load()
    const timer = window.setInterval(poll, 10000)
    const tick = window.setInterval(() => {
      if (Date.now() >= deadline.current) expire()
      setWait(api.wait())
    }, 1000)
    window.addEventListener('online', poll)
    document.addEventListener('visibilitychange', poll)
    return () => {
      alive.current = false
      clearInterval(timer)
      clearInterval(tick)
      window.removeEventListener('online', poll)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [api, load, expire])

  async function send() {
    if (Date.now() >= deadline.current) return expire()
    if (sending || !draft.trim() || !page || api.wait()) return
    setSending(true)
    setSendError('')
    key.current ||= crypto.randomUUID()
    try {
      await api.send(trade.id, draft, key.current)
      if (!alive.current) return
      key.current = ''
      setDraft('')
      jump.current = true
      await load()
    } catch (e) {
      if (terminal(e)) expire()
      else if (alive.current) {
        setWait(api.wait())
        setSendError(failure(e))
      }
    } finally { if (alive.current) setSending(false) }
  }
  const length = [...draft].length
  return <div className="thread">
    <div className="sync"><h3>Chat con {trade.alias}</h3>
      <button disabled={loading} onClick={() => load()}>Actualizar</button></div>
    {error && <p role="alert">{error}</p>}
    {!page && !error && <p role="status">Cargando mensajes…</p>}
    {page && <>
      <p>Disponible hasta el {timestamp(page.expires_at)}. Requiere conexión.</p>
      {page.before && <button className="undo" disabled={loading}
        onClick={() => load(page.before ?? undefined)}>Ver mensajes anteriores</button>}
      <div className="history" ref={scroll}>
        {!page.messages.length && <p>Coordiná dónde encontrarse o cómo llevar las plantas.</p>}
        <Bubbles rows={page.messages} alias={trade.alias} />
      </div>
      <form onSubmit={e => { e.preventDefault(); void send() }}>
        <textarea aria-label="Mensaje" placeholder="Escribí un mensaje" rows={3} autoComplete="off"
          disabled={sending} value={draft} onChange={e => {
            key.current = ''
            setDraft([...e.target.value].slice(0, 300).join(''))
            setSendError('')
          }} />
        <div className="sync"><span>{length}/300</span>
          <button disabled={!draft.trim() || sending || wait > 0}>
            {sending ? 'Enviando…' : wait ? 'Esperá ' + wait + ' s' : 'Enviar'}</button></div>
        {sendError && !wait && <p role="alert">{sendError}</p>}
      </form>
    </>}
  </div>
}

export function Conversation({ api, trade, initial }: { api: Messaging; trade: Detail; initial: boolean }) {
  const [blocked, setBlocked] = useState(!!trade.blocked_by_me)
  const [open, setOpen] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState('')
  const close = useCallback((message: string) => { setOpen(false); setReason(message) }, [])
  const available = !blocked && !['cancelled','rejected'].includes(trade.status)
  async function toggleBlock() {
    const warning = blocked ? '¿Quitar tu bloqueo a ' + trade.alias + '? Solo se retira el bloqueo de tu cuenta.' :
      '¿Bloquear a ' + trade.alias + ' en todos los grupos? Se cierran los chats y se mantienen las reservas.'
    if (!confirm(warning)) return
    setBusy(true)
    close('')
    try {
      const result = await api.block(trade.id, !blocked)
      setBlocked(result.blocked)
    } catch (e) { setReason(failure(e)) }
    finally { setBusy(false) }
  }
  return <section className="conversation">
    <div className="controls">
      {available && <button disabled={busy} onClick={() => { setReason(''); setOpen(!open) }}>
        {open ? 'Cerrar chat' : 'Abrir chat'}</button>}
      <button className="undo" disabled={busy} onClick={toggleBlock}>
        {blocked ? 'Desbloquear' : 'Bloquear'} a {trade.alias}</button>
    </div>
    {reason && <p role="status">{reason}</p>}
    {available && open && <Thread trade={trade} api={api} close={close} />}
  </section>
}
