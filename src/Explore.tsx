import type { RequestProps } from './Negotiation'
import { Group, type GroupProps } from './Participation'
import { permissions } from './groups'
import { Catalog } from './Catalog'
import { listings, type Listings } from './listings'
import { useEffect, useMemo, useState } from 'react'
import { type Encounter, upcoming } from './account'

export function Explore({ base, select, groups, media, negotiation }: { negotiation?: Omit<RequestProps, 'meetings'>; base: string; media?: Listings; groups?: GroupProps; select?: (id: string) => void }) {
  const publicApi = useMemo(() => listings(base), [base])
  const [expanded, setExpanded] = useState('')
  const [zone, setZone] = useState('')
  const [query, setQuery] = useState({ zone: '' })
  const [rows, setRows] = useState<Encounter[]>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setRows(undefined)
    setFailed(false)
    upcoming(base, query.zone, controller.signal).then(data => {
      if (!controller.signal.aborted) setRows(data)
    }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [base, query])

  function catalog(id: string) {
    const access = groups && permissions(groups.account, id)
    const member = !!(access?.approved && media)
    const moderate = member && (groups?.account.admin === 1 || access?.own?.role === 'organizer')
    return <>
      <button className="catalog-toggle" aria-expanded={expanded === id}
        onClick={() => setExpanded(expanded === id ? '' : id)}>
        {expanded === id ? 'Cerrar catálogo' : member ? 'Ver catálogo del grupo' : 'Ver catálogo público'}
      </button>
      {expanded === id && <Catalog key={id + ':' + member} group={id}
        request={member && negotiation ? { ...negotiation, meetings: (rows ?? []).filter(m =>
          m.group_id === id && m.integrated && m.status === 'confirmed') } : undefined}
        api={member && media ? media : publicApi} member={member} moderate={moderate} />}
    </>
  }
  return <section>
    <h2>Próximos encuentros</h2>
    <form onSubmit={e => { e.preventDefault(); setQuery({ zone }) }}>
      <input type="search" maxLength={100} aria-label="Zona" placeholder="Buscar por zona"
        value={zone} onChange={e => setZone(e.target.value)} />
      <button>Buscar</button>
    </form>
    {failed ? <p role="alert">No pudimos cargar los encuentros. Revisá la conexión y repetí la búsqueda.</p>
      : !rows ? <p role="status">Buscando encuentros…</p>
      : !rows.length ? <p>No hay encuentros publicados para esta búsqueda.</p>
      : rows.map((row, index) => <article key={row.id}>
        <small>{row.status === 'confirmed' ? 'Confirmado' : 'Fecha tentativa'} · {row.zone}</small>
        <h2>{row.name}</h2>
        <p>{row.place}</p>
        <p>{new Date(row.starts * 1000).toLocaleString('es-AR', {
          dateStyle: 'full', timeStyle: 'short', timeZone: row.timezone
        })}</p>
        {row.integrated && rows.findIndex(item => item.group_id === row.group_id) === index && catalog(row.group_id)}
        {groups && row.integrated && rows.findIndex(item => item.group_id === row.group_id) === index &&
          <Group key={row.group_id} {...groups} id={row.group_id} name={row.name} />}
        {groups && permissions(groups.account, row.group_id).approved && select && row.integrated && row.status === 'confirmed' &&
          <button onClick={() => select(row.id)}>Descargar mi lista</button>}
      </article>)}
  </section>
}
