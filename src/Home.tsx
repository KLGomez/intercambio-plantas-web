import { Calendar } from './Calendar'
import { calendarClient } from './calendarClient'
import { Inbox, Unread } from './Inbox'
import { messages } from './messages'
import { tradeClient } from './tradeClient'
import { TradePanel } from './Negotiation'
import { MyAlbum } from './Album'
import { listings } from './listings'
import { groupApi, type Account as Profile } from './groups'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { profile, sessionFor, type Identity, type User } from './account'
import { firebaseIdentity } from './firebase'
import { Explore } from './Explore'
import { apiClient, meetingList } from './offline/list.ts'
import { openList } from './offline/storage.ts'
import { Meeting } from './Meeting'

type List = ReturnType<typeof meetingList>
const message = (e: unknown) => e instanceof Error ? e.message : 'No se pudo completar la operación.'

export function Home({ base }: { base: string }) {
  const [identity, setIdentity] = useState<Identity>()
  const [user, setUser] = useState<User | null>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let stop: (() => void) | undefined
    let active = true
    firebaseIdentity().then(auth => {
      if (!active) return
      setIdentity(auth)
      stop = auth.watch(next => { setUser(next); setError('') })
    }).catch(() => setError('El ingreso no está disponible. Podés explorar los encuentros públicos.'))
    return () => { active = false; stop?.() }
  }, [])

  function login(provider: 'google' | 'facebook') {
    setBusy(true)
    setError('')
    identity?.login(provider).catch(() => setError('No se inició la sesión. Volvé a intentarlo.'))
      .finally(() => setBusy(false))
  }
  if (user && identity) return <Account key={user.uid} uid={user.uid} base={base} auth={identity} />
  return <>
    <header><span>Intercambio de Plantas</span><h1>Encontrá tu grupo</h1>
      <p>Conocé los próximos encuentros de intercambio en tu zona.</p></header>
    <div className="content">
      {error && <p role="alert">{error}</p>}
      {identity && user === null && <section className="login">
        <h2>Ingresá para ver tu lista</h2>
        <button disabled={busy} onClick={() => login('google')}>Continuar con Google</button>
        <button disabled={busy} onClick={() => login('facebook')}>Continuar con Facebook</button>
      </section>}
      <Explore base={base} />
    </div>
  </>
}

function Account({ base, auth, uid }: { base: string; auth: Identity; uid: string }) {
  const [list, setList] = useState<List>()
  const [selected, setSelected] = useState('')
  const [saved, setSaved] = useState('')
  const [account, setAccount] = useState<Profile | null>()
  const alias = account === null ? null : account?.alias
  const session = useMemo(() => sessionFor(auth, uid), [auth, uid])
  const media = useMemo(() => listings(base, session), [base, session])
  const trades = useMemo(() => tradeClient(base, session), [base, session])
  const messaging = useMemo(() => messages(base, session), [base, session])
  const calendar = useMemo(() => calendarClient(base, session), [base, session])
  const openCalendar = () => setSection('calendar')
  const [initialChat, setInitialChat] = useState(false)
  const [section, setSection] = useState<'meetings' | 'album' | 'trades' | 'inbox' | 'calendar'>('meetings')
  const [tradeId, setTradeId] = useState('')
  function openTrade(id: string, chat = false) {
    setInitialChat(chat)
    setTradeId(id)
    setSection('trades')
  }
  const api = useMemo(() => groupApi(base, session), [base, session])
  const refresh = useCallback(async () => {
    try {
      const next = await profile(base, session)
      if (!next && list) {
        await list.clear(true)
        setSaved('')
      }
      setAccount(next)
      setError('')
    } catch (e) {
      setAccount(undefined)
      setError(message(e))
      throw e
    }
  }, [base, session, list])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    let close: (() => void) | undefined
    async function open() {
      const store = await openList(JSON.stringify([base, import.meta.env.VITE_FIREBASE_PROJECT_ID, uid]))
      if (!active) { store.close(); return }
      close = store.close
      const client = meetingList(store, apiClient(base, uid, session))
      const cached = await client.read()
      if (!active) return
      setList(client)
      if (cached) setSaved(cached.snapshot.meeting_id)
      if (!navigator.onLine && cached && !attempt) {
        setSelected(cached.snapshot.meeting_id)
        return
      }
      const data = await profile(base, session)
      if (!active) return
      if (!data) {
        await client.clear(true)
        setSaved('')
        setSelected('')
      }
      setAccount(data)
    }
    open().catch(e => { if (active) setError(message(e)) })
    return () => { active = false; close?.() }
  }, [base, auth, uid, attempt, session])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await action() }
    catch (e) { setError(message(e)) }
    finally { setBusy(false) }
  }
  async function logout() {
    if (list) {
      const pending = (await list.read())?.pending.length
      if (pending && !confirm('Al salir perderás las marcas sin sincronizar. ¿Descartarlas y salir?')) return
      await list.clear(!!pending)
      setSaved('')
      setSelected('')
    }
    await auth.logout()
  }
  async function choose(id: string) {
    if (!list || busy) return
    if (saved && saved !== id && !confirm('Esta descarga reemplazará la lista guardada. ¿Continuar?')) return
    await run(async () => {
      try { await list.download(id) }
      finally { setSaved((await list.read())?.snapshot.meeting_id ?? '') }
      setSelected(id)
    })
  }
  return <>
    <div className="sync account">
      {selected ? <button disabled={busy} onClick={() => {
        setSelected('')
        setError('')
        setAttempt(n => n + 1)
        setList(undefined)
        setSaved('')
        setAccount(undefined)
      }}>← Encuentros</button> : <strong>{alias || 'Mi cuenta'}</strong>}
      <button disabled={busy} onClick={() => run(logout)}>Salir</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {list && selected ? <Meeting key={selected} list={list} meetingId={selected} /> :
      <div className="content">
        {saved && <button className="saved" disabled={busy} onClick={() => setSelected(saved)}>Abrir lista guardada</button>}
        {alias === null && <form onSubmit={e => {
          e.preventDefault()
          const name = String(new FormData(e.currentTarget).get('alias')).trim()
          if (name) void run(async () => setAccount(await profile(base, session, name)))
        }}>
          <input aria-label="Alias" name="alias" required maxLength={60} placeholder="Tu alias para el grupo" />
          <button disabled={busy}>Crear perfil</button>
        </form>}
        {alias === undefined && error && <button disabled={busy} onClick={() => window.location.reload()}>Reintentar</button>}
        {account && <button className="undo" disabled={busy} onClick={() => run(refresh)}>Actualizar mis permisos</button>}
        {account && <nav aria-label="Secciones">
          <button aria-pressed={section === 'meetings'} onClick={() => setSection('meetings')}>Encuentros</button>
          <button aria-pressed={section === 'album'} onClick={() => setSection('album')}>Mi álbum</button>
          <button aria-pressed={section === 'trades'} onClick={() => openTrade('')}>Mis trueques</button>
          <button aria-pressed={section === 'inbox'} onClick={() => setSection('inbox')}>
            Avisos {section !== 'inbox' && <Unread api={messaging} />}</button>
          <button aria-pressed={section === 'calendar'} onClick={openCalendar}>Calendario</button>
        </nav>}
        {account && section === 'album' ? <MyAlbum api={media} /> :
          account && section === 'calendar' ? <Calendar api={calendar} admin={!!account.admin} open={openTrade} /> :
          account && section === 'inbox' ? <Inbox calendar={openCalendar} api={messaging} open={openTrade} /> :
          account && section === 'trades' ? <TradePanel calendar={openCalendar} messaging={messaging} initialChat={initialChat} api={trades} id={tradeId} open={openTrade}
            download={id => saved === id ? setSelected(id) : void choose(id)} /> :
          <Explore base={base} media={media} negotiation={{ api: trades, open: openTrade }} groups={account ? { account, api, refresh } : undefined}
            select={alias && !busy ? choose : undefined} />}
      </div>}
  </>
}
