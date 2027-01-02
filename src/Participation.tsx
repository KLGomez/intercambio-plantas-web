import { useEffect, useState } from 'react'
import { AccessError, decisions, labels, permissions, roles, rulesUrl,
  type Account, type Applicant, type Decision, type GroupApi, type Role, type Status } from './groups'

export type GroupProps = { account: Account; api: GroupApi; refresh: () => Promise<void> }
const actions: Record<Decision, string> = {
  approved: 'Aprobar', rejected: 'Rechazar', suspended: 'Suspender', revoked: 'Revocar'
}
const failure = (error: unknown) => error instanceof Error ? error.message : 'No se pudo actualizar el grupo.'

export function Group({ account, api, refresh, id, name }: GroupProps & { id: string; name: string }) {
  const { own, join, review } = permissions(account, id)
  const link = rulesUrl(import.meta.env.VITE_GROUP_RULES, id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function change(action: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try { await action(); await refresh() }
    catch (e) {
      setError(failure(e))
      if (e instanceof AccessError && [403, 409].includes(e.status)) await refresh().catch(() => {})
    } finally { setBusy(false) }
  }
  return <section className="group" aria-label={'Participación en ' + name}>
    {own && <p role="status">{labels[own.status]}{own.status === 'approved' && ' · ' + roles[own.role]}</p>}
    {join && <form onSubmit={e => {
      e.preventDefault()
      const accepted = new FormData(e.currentTarget).has('rules')
      void change(() => api.join(id, accepted))
    }}>
      {link ? <a href={link} target="_blank" rel="noopener noreferrer">Leer reglas de {name}</a> :
        <p>Pedile las reglas a la organización antes de solicitar ingreso.</p>}
      <label><input type="checkbox" name="rules" required /> Leí y acepto las reglas de {name}</label>
      <button disabled={busy}>Solicitar ingreso</button>
    </form>}
    {own?.status === 'pending' && <button disabled={busy} onClick={() => {
      if (confirm('¿Retirar tu solicitud de ingreso a ' + name + '?')) void change(() => api.withdraw(own))
    }}>Retirar solicitud</button>}
    {error && <p role="alert">{error}</p>}
    {review && <Review account={account} api={api} refresh={refresh} id={id} />}
  </section>
}

function Review({ account, api, refresh, id }: GroupProps & { id: string }) {
  const [open, setOpen] = useState(false)
  const [status, setStatus] = useState<Status>('pending')
  const [rows, setRows] = useState<Applicant[]>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState(0)
  const [notice, setNotice] = useState('')
  const reload = () => { setRows(undefined); setVersion(v => v + 1) }

  useEffect(() => {
    if (!open) return
    let active = true
    setRows(undefined)
    setError('')
    api.queue(id, status).then(items => { if (active) setRows(items) }).catch(e => {
      if (!active) return
      setError(failure(e))
      if (e instanceof AccessError && e.status === 403) void refresh().catch(() => {})
    })
    return () => { active = false }
  }, [api, id, status, open, version, refresh])

  async function apply(action: () => Promise<unknown>, description: string) {
    if (!confirm('¿Confirmás esta acción? ' + description)) return
    setBusy(true)
    setNotice('')
    try {
      await action()
      setNotice('Cambio guardado.')
      reload()
    } catch (e) {
      setRows(undefined)
      setError(failure(e))
      if (e instanceof AccessError && e.status === 403) await refresh().catch(() => {})
    } finally { setBusy(false) }
  }
  return <div className="review">
    <button className="undo" aria-expanded={open} disabled={busy} onClick={() => {
      setOpen(!open); setRows(undefined); setNotice('')
    }}>{open ? 'Cerrar participantes' : 'Gestionar participantes'}</button>
    {open && <>
      <label>Estado
        <select value={status} disabled={busy} onChange={e => {
          setStatus(e.target.value as Status); setRows(undefined); setNotice('')
        }}>
          <option value="pending">Pendientes</option>
          <option value="approved">Aprobados</option>
          {account.admin === 1 && <>
            <option value="rejected">Rechazados</option>
            <option value="suspended">Suspendidos</option>
            <option value="revoked">Revocados</option>
          </>}
        </select>
      </label>
      <button disabled={busy} onClick={reload}>Actualizar participantes</button>
      {notice && <p role="status">{notice}</p>}
      {error ? <p role="alert">{error}</p> : !rows ? <p>Cargando…</p> :
        !rows.length ? <p>No hay participantes en este estado.</p> :
        rows.map(person => <div key={person.uid + ':' + person.revision} className="person">
          <strong>{person.alias}</strong> · {roles[person.role]}
          {person.can_review === 1 && ' · Puede revisar'}
          {decisions(account, id, person).length > 0 && <form onSubmit={e => {
            e.preventDefault()
            const reason = String(new FormData(e.currentTarget).get('reason'))
            const decision = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value as Decision
            if (decisions(account, id, person).includes(decision))
              void apply(() => api.decide(id, person, decision, reason), actions[decision] + ' a ' + person.alias)
          }}>
            <input aria-label={'Motivo para ' + person.alias} name="reason" required maxLength={300}
              pattern=".*\S.*" placeholder="Motivo interno" />
            {decisions(account, id, person).map(decision =>
              <button key={decision} disabled={busy} value={decision}>{actions[decision]}</button>)}
          </form>}
          {account.admin === 1 && person.status === 'approved' && account.uid !== person.uid &&
            <RoleForm person={person} disabled={busy} save={(role, delegate) =>
              apply(() => api.role(id, person, role, delegate), person.alias + ' · ' + roles[role] +
                (delegate ? ' con permiso de revisión' : ' sin permiso de revisión'))} />}
        </div>)}
    </>}
  </div>
}

function RoleForm({ person, disabled, save }: {
  person: Applicant; disabled: boolean; save: (role: Role, delegate: boolean) => void
}) {
  const [role, setRole] = useState(person.role)
  const [delegate, setDelegate] = useState(person.can_review === 1)
  return <form onSubmit={e => { e.preventDefault(); save(role, delegate) }}>
    <select value={role} aria-label={'Rol de ' + person.alias} onChange={e => {
      setRole(e.target.value as Role); setDelegate(false)
    }}>
      {Object.entries(roles).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select>
    {role === 'organizer' && <label><input type="checkbox" checked={delegate}
      onChange={e => setDelegate(e.target.checked)} /> Puede revisar solicitudes</label>}
    <button disabled={disabled || (role === person.role && delegate === !!person.can_review)}>Guardar rol</button>
  </form>
}
