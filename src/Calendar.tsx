import { useEffect, useState } from 'react'
import { CalendarConflict, dateLabel, dates, localValue, moveDates, rules, type CalendarApi, type Change,
  type Event, type Group, type Rule, type Schedule } from './calendarClient'
import { failure } from './Album'

type Run = (action: () => Promise<string>) => void
type Actions = { api: CalendarApi; run: Run; busy: boolean }

function RuleInput({ value }: { value?: Rule | null }) {
  return <label>Frecuencia
    <select name="recurrence" defaultValue={value || 'manual'}>
      {Object.entries(rules).map(([rule, label]) => <option key={rule} value={rule}>{label}</option>)}
    </select>
  </label>
}

function DateFields({ event }: { event?: Event }) {
  return <>
    <small>Horario de Buenos Aires (UTC−3)</small>
    <label>Inicio<input type="datetime-local" name="starts" required
      defaultValue={event && localValue(event.starts)} /></label>
    <label>Fin<input type="datetime-local" name="ends" required
      defaultValue={event && localValue(event.ends)} /></label>
  </>
}

export function ChangeCard({ change, api, busy, run, open }: Actions & {
  change: Change; open: (trade: string) => void
}) {
  const when = (stamp: number) => dateLabel(stamp, change.timezone)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10000)
    return () => clearInterval(timer)
  }, [])
  const expired = now >= change.reconfirm_by * 1000
  function respond(accept: boolean) {
    const question = accept ? '¿Confirmás el cambio al ' + when(change.starts) + '?' :
      '¿Cancelar el trueque con ' + change.alias + '? Se liberarán las unidades pendientes de entrega.'
    if (!confirm(question)) return
    run(async () => {
      const reply = await api.reply(change, accept)
      if (!accept) return 'Trueque cancelado. Se liberaron las reservas pendientes.'
      return reply.meeting_revision === change.revision ? 'Ambas personas confirmaron la nueva fecha.' :
        'Respuesta guardada. Falta que confirme ' + change.alias + '.'
    })
  }
  return <article>
    <small>{change.group_name} · {change.place}</small>
    <h2>Trueque con {change.alias}</h2>
    <p>Antes · {when(change.previous_start)}</p>
    <p><strong>Nuevo inicio · {when(change.starts)}</strong><br />Fin · {when(change.ends)}</p>
    <aside>{expired ? 'Venció el plazo de respuesta.' : 'Respondé antes del ' + when(change.reconfirm_by)}</aside>
    <p>La reserva se mantiene si ambos confirman a tiempo.</p>
    <div className="controls">
      <button disabled={busy || expired} onClick={() => respond(true)}>Confirmar fecha</button>
      <button disabled={busy || expired} className="undo" onClick={() => respond(false)}>No puedo asistir</button>
      <button disabled={busy} className="undo" onClick={() => open(change.trade_id)}>Ver trueque</button>
    </div>
  </article>
}

export function EventCard({ event, group, run, api, busy }: Actions & { event: Event; group: Group }) {
  const [moving, setMoving] = useState(false)
  const when = (value: number) => dateLabel(value, group.timezone)
  const active = event.status === 'confirmed' || event.status === 'tentative'
  const future = event.starts > Date.now() / 1000
  const labels = { tentative: 'Tentativo', confirmed: 'Confirmado', closed: 'Finalizado', cancelled: 'Cancelado' }
  function update(action: 'confirm' | 'publish' | 'cancel') {
    const prompt = { publish: '¿Publicar el encuentro?', confirm: '¿Confirmar esta fecha?',
      cancel: '¿Cancelar el encuentro? Se cancelarán los trueques abiertos y se liberarán las reservas pendientes.' }
    if (!confirm(prompt[action] + ' ' + event.place + ' · ' + when(event.starts))) return
    run(async () => {
      await api.update(event, action)
      return { publish: 'Fecha publicada.', confirm: 'Fecha confirmada.', cancel: 'Encuentro cancelado.' }[action]
    })
  }
  return <article>
    <small>{event.load_status === 'draft' ? 'Borrador' : 'Publicado'} · {labels[event.status]}</small>
    <h2>{event.place}</h2>
    <p>{when(event.starts)} – {when(event.ends)}</p>
    {event.previous_start && <p>Fecha anterior · {when(event.previous_start)}</p>}
    {event.reconfirm_by && active && <p>Plazo para reconfirmar · {when(event.reconfirm_by)}</p>}
    {active && event.ends > Date.now() / 1000 && <div className="controls">
      {future && event.load_status === 'draft' &&
        <button disabled={busy} onClick={() => update('publish')}>Publicar</button>}
      {future && event.status === 'tentative' &&
        <button disabled={busy} onClick={() => update('confirm')}>Confirmar fecha</button>}
      <button disabled={busy} onClick={() => setMoving(!moving)}>{moving ? 'Cerrar edición' : 'Reprogramar'}</button>
      <button disabled={busy} className="undo" onClick={() => update('cancel')}>Cancelar encuentro</button>
    </div>}
    {moving && <form onSubmit={e => {
      e.preventDefault()
      const form = new FormData(e.currentTarget)
      run(async () => {
        const range = moveDates(form)
        if (!confirm('¿Mover el encuentro al ' + when(range.starts) + '? Las dos partes deberán reconfirmar las reservas.')) return ''
        await api.update(event, 'reschedule', range)
        return 'Fecha reprogramada. Se generaron los avisos correspondientes.'
      })
    }}>
      <DateFields event={event} />
      <label>Plazo para reconfirmar<input type="datetime-local" required name="deadline" /></label>
      <p>Si alguien no responde a tiempo, se cancelará el trueque y se liberará el stock pendiente.</p>
      <button disabled={busy}>Guardar nueva fecha</button>
    </form>}
  </article>
}

function Manage({ data, ...actions }: Actions & { data: Schedule }) {
  const { api, run, busy } = actions
  const { group, meetings } = data
  const [past, setPast] = useState(false)
  const recurring = !!group.recurrence && group.recurrence !== 'manual'
  const visible = meetings.filter(m => past === (m.ends <= Date.now() / 1000 ||
    m.status === 'cancelled' || m.status === 'closed'))
  return <>
    <details>
      <summary>Configurar frecuencia</summary>
      <form onSubmit={e => {
        e.preventDefault()
        const rule = new FormData(e.currentTarget).get('recurrence') as Rule
        run(async () => {
          await api.schedule(group, rule)
          return 'Frecuencia actualizada para los próximos encuentros que crees.'
        })
      }}>
        <RuleInput value={group.recurrence} />
        <button disabled={busy}>Guardar frecuencia</button>
      </form>
    </details>
    <details>
      <summary>Crear encuentro</summary>
      <form onSubmit={e => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        run(async () => {
          const values = dates(form)
          const months = Number(form.get('months') || 1)
          const publish = form.has('publish')
          if (publish && !confirm('¿Publicar ' + months + ' fecha(s) en ' + group.name + '?')) return ''
          const result = await api.create(group.id, {
            ...values, place: String(form.get('place')).trim(), months, publish,
            source: String(form.get('source') || '').trim() || undefined,
            status: form.has('confirmed') ? 'confirmed' : 'tentative'
          })
          return 'Fechas creadas en ' + group.name + ' · ' + result.length
        })
      }}>
        <label>Lugar<input name="place" required maxLength={150} /></label>
        <DateFields />
        {recurring && <label>Meses, incluido el primero · {rules[group.recurrence!]}
          <input name="months" type="number" min={1} max={12} defaultValue={1} required /></label>}
        {!group.integrated && <label>Fuente interna<input required name="source" maxLength={500} /></label>}
        <label><input name="confirmed" type="checkbox" /> Fecha confirmada</label>
        <label><input name="publish" type="checkbox" /> Publicar ahora</label>
        <p>Sin marcar las opciones, se guarda un borrador tentativo.</p>
        <button disabled={busy}>Guardar encuentro</button>
      </form>
    </details>
    <nav aria-label="Fechas del grupo">
      <button aria-pressed={!past} onClick={() => setPast(false)}>Próximas</button>
      <button aria-pressed={past} onClick={() => setPast(true)}>Historial</button>
    </nav>
    {!visible.length && <p className="empty">No hay fechas en esta sección.</p>}
    {visible.map(event => <EventCard key={event.id + ':' + event.revision} {...actions} group={group} event={event} />)}
  </>
}

export function Calendar({ api, admin, open }: { api: CalendarApi; admin: boolean; open: (id: string) => void }) {
  const [groups, setGroups] = useState<Group[]>()
  const [chosen, setChosen] = useState('')
  const [data, setData] = useState<Schedule>()
  const [changes, setChanges] = useState<Change[]>()
  const [version, setVersion] = useState(0)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const id = groups?.find(g => g.id === chosen)?.id ?? groups?.[0]?.id

  useEffect(() => {
    let active = true
    api.groups().then(rows => { if (active) setGroups(rows) }).catch(e => { if (active) setError(failure(e)) })
    api.pending().then(rows => { if (active) setChanges(rows) }).catch(e => { if (active) setError(failure(e)) })
    return () => { active = false }
  }, [api, version])
  useEffect(() => {
    if (!id) return
    let active = true
    api.calendar(id).then(info => { if (active) setData(info) }).catch(e => { if (active) setError(failure(e)) })
    return () => { active = false }
  }, [api, id, version])

  function reload() {
    setData(undefined)
    setChanges(undefined)
    setGroups(undefined)
    setVersion(v => v + 1)
  }
  async function run(action: () => Promise<string>) {
    if (busy) return
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const result = await action()
      if (result) { setNotice(result); reload() }
    } catch (e) {
      setError(failure(e))
      if (e instanceof CalendarConflict) reload()
    } finally { setBusy(false) }
  }
  const actions = { api, busy, run }
  return <section className="calendar">
    <div className="sync"><h2>Calendario</h2>
      <button disabled={busy} onClick={() => { setError(''); setNotice(''); reload() }}>Actualizar</button></div>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {!changes && !error && <p>Cargando fechas…</p>}
    {changes && <section>
      <h3>Reservas por reconfirmar</h3>
      {!changes.length && <p>No tenés cambios de fecha pendientes.</p>}
      {changes.map(change => <ChangeCard key={change.trade_id + ':' + change.revision} {...actions} change={change} open={open} />)}
    </section>}
    {admin && <details>
      <summary>Crear grupo</summary>
      <form key={version} onSubmit={e => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        run(async () => {
          const group = await api.createGroup(String(form.get('name')).trim(), String(form.get('zone')).trim(),
            !form.has('external'), form.get('recurrence') as Rule)
          setChosen(group.id)
          return 'Grupo creado.'
        })
      }}>
        <label>Nombre<input name="name" required maxLength={100} /></label>
        <label>Zona<input name="zone" required maxLength={100} /></label>
        <RuleInput />
        <label><input type="checkbox" name="external" /> Grupo externo, solo informativo</label>
        <button disabled={busy}>Crear grupo</button>
      </form>
    </details>}
    {groups && groups.length > 0 && <>
      <h3>Organizar encuentros</h3>
      <label>Grupo<select disabled={busy} value={id} onChange={e => {
        setData(undefined); setError(''); setNotice(''); setChosen(e.target.value)
      }}>
        {groups.map(g => <option key={g.id} value={g.id}>{g.name} · {g.zone}</option>)}
      </select></label>
      {data && data.group.id === id && <Manage key={id} data={data} {...actions} />}
    </>}
  </section>
}
