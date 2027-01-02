import { useEffect, useState } from 'react'
import { noticeTitle, terminal, type Messaging, type Notice } from './messages'
import { failure } from './Album'

export function NoticeRow({ notice, busy, read, open, calendar }: {
  calendar: () => void; notice: Notice; busy: boolean; read: () => void; open: (id: string, chat: boolean) => void
}) {
  const chat = notice.kind === 'chat.message'
  const unread = notice.read_at === null
  const time = new Date(notice.created_at * 1000)
  return <li className={unread ? 'notice unread' : 'notice'}>
    <strong>{noticeTitle(notice.kind)}</strong>
    <span>{unread ? 'Sin leer' : 'Leído'} · <time dateTime={time.toISOString()}>
      {time.toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' })}</time></span>
    <div className="controls">
      {(chat || notice.kind.startsWith('trade.')) && <button disabled={busy}
        onClick={() => open(notice.ref, chat)}>{chat ? 'Abrir chat' : 'Ver trueque'}</button>}
      {notice.kind === 'meeting.rescheduled' && <button disabled={busy} onClick={calendar}>Revisar fechas</button>}
      {unread && <button className="undo" disabled={busy} onClick={read}>Marcar como leído</button>}
    </div>
  </li>
}

export function Inbox({ api, open, calendar }: { calendar: () => void; api: Messaging; open: (id: string, chat: boolean) => void }) {
  const [query, setQuery] = useState({ page: 1, unread: true })
  const [rows, setRows] = useState<Notice[]>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { page, unread } = query
  useEffect(() => {
    let active = true
    let loading = false
    async function load() {
      if (loading) return
      loading = true
      try {
        const result = await api.inbox(query.page, query.unread)
        if (active) { setRows(result); setError('') }
      } catch (e) {
        if (active) {
          if (terminal(e)) setRows(undefined)
          setError(failure(e))
        }
      } finally { loading = false }
    }
    void load()
    const poll = () => { if (!document.hidden && navigator.onLine && query.page === 1) void load() }
    const timer = window.setInterval(poll, 30000)
    window.addEventListener('online', poll)
    document.addEventListener('visibilitychange', poll)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('online', poll)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [api, query])

  function change(page: number, unread: boolean) {
    setRows(undefined)
    setError('')
    setQuery({ page, unread })
  }
  async function read(notice: Notice) {
    setBusy(true)
    try {
      await api.read(notice.event_id)
      change(unread ? 1 : page, unread)
    } catch (e) {
      if (terminal(e)) setRows(undefined)
      setError(failure(e))
    } finally { setBusy(false) }
  }
  return <section>
    <div className="sync"><h2>Avisos</h2>
      <button disabled={busy} onClick={() => change(page, unread)}>Actualizar</button></div>
    <nav aria-label="Filtrar avisos">
      <button disabled={busy} aria-pressed={unread} onClick={() => change(1, true)}>Sin leer</button>
      <button disabled={busy} aria-pressed={!unread} onClick={() => change(1, false)}>Todos</button>
    </nav>
    {error && <p role="alert">{error}</p>}
    {!rows && !error && <p role="status">Cargando avisos…</p>}
    {rows && <>
      {!rows.length && <p className="empty">{page > 1 ? 'No hay más avisos.' :
        unread ? 'Estás al día. No tenés avisos pendientes.' : 'Todavía no tenés avisos.'}</p>}
      <ul>{rows.map(notice => <NoticeRow calendar={calendar} key={notice.event_id} notice={notice} busy={busy}
        read={() => read(notice)} open={open} />)}</ul>
      {(page > 1 || rows.length === 50) && <div className="controls">
        <button disabled={busy || page === 1} onClick={() => change(page - 1, unread)}>Anterior</button>
        <span>Pág. {page}</span>
        <button disabled={busy || rows.length < 50} onClick={() => change(page + 1, unread)}>Siguiente</button>
      </div>}
    </>}
  </section>
}

export function Unread({ api }: { api: Messaging }) {
  const [count, setCount] = useState(0)
  useEffect(() => {
    let active = true
    let busy = false
    async function check() {
      if (busy || document.hidden || !navigator.onLine) return
      busy = true
      try {
        const items = await api.inbox(1, true)
        if (active) setCount(items.length)
      } catch { if (active) setCount(0) }
      finally { busy = false }
    }
    void check()
    const timer = window.setInterval(check, 30000)
    window.addEventListener('online', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('online', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [api])
  return count ? <span className="badge">{count === 50 ? '50+' : count}</span> : null
}
