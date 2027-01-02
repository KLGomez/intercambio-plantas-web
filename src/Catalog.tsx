import { RequestForm, type RequestProps } from './Negotiation'
import { useEffect, useState } from 'react'
import { categories, type Entry, type Listings, type Private, type Results, type Review } from './listings'
import { failure, Photo } from './Album'

type Props = { request?: RequestProps; api: Listings; group: string; member: boolean; moderate: boolean }

export function CatalogCard({ request, api, group, member, moderate, item, review, busy }: Props & {
  item: Entry | Private; review: (item: Private, decision: Review) => void; busy: boolean
}) {
  const [loaded, setLoaded] = useState(false)
  const detail = member && 'id' in item ? item : undefined
  return <div className="listing">
    <Photo api={api} group={group} name={item.name} photo={item.photo} ready={() => setLoaded(true)} />
    <small>{categories[item.category]} · {item.zone}</small>
    <h2>{item.name}</h2>
    {detail && <>
      {detail.botanical && <p>{detail.botanical}</p>}
      <p>{detail.mine ? 'Tu publicación' : detail.alias} · {detail.available} disponibles ({detail.unit})</p>
      {request && detail.mine === 0 && <RequestForm {...request} item={detail} />}
      {moderate && detail.mine === 0 && <div className="controls">
        {detail.opted_in === 1 && (detail.reviewed === 1 ?
          <button disabled={busy} onClick={() => review(detail, 'withdraw')}>Retirar del público</button> :
          <button disabled={busy || !loaded} onClick={() => review(detail, 'approve')}>Aprobar difusión pública</button>)}
        <button className="undo" disabled={busy} onClick={() => review(detail, 'hide')}>Ocultar en el grupo</button>
      </div>}
    </>}
  </div>
}

export function Catalog(props: Props) {
  const { api, group, member } = props
  const [text, setText] = useState('')
  const [query, setQuery] = useState({ q: '', page: 1 })
  const [data, setData] = useState<Results>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  function search(q: string, page = 1) {
    setText(q)
    setData(undefined)
    setQuery({ q, page })
  }
  useEffect(() => {
    let active = true
    setError('')
    setData(undefined)
    api.search(group, query.q, query.page).then(rows => { if (active) setData(rows) })
      .catch(e => { if (active) setError(failure(e)) })
    return () => { active = false }
  }, [api, group, query])
  async function review(item: Private, decision: Review) {
    const action = { approve: 'Mostrar públicamente', withdraw: 'Retirar del catálogo público',
      hide: 'Ocultar en todo este grupo' }[decision]
    if (!confirm('¿' + action + ' la ficha «' + item.name + '»?')) return
    setBusy(true)
    try { await api.review(group, item, decision); search(query.q, query.page) }
    catch (e) { setError(failure(e)); setData(undefined) }
    finally { setBusy(false) }
  }
  return <section className="catalog">
    <h3>{member ? 'Catálogo del grupo' : 'Catálogo público'}</h3>
    <form onSubmit={e => { e.preventDefault(); search(text) }}>
      <input type="search" aria-label="Buscar en el catálogo" maxLength={100} placeholder="Nombre o categoría"
        value={text} onChange={e => setText(e.target.value)} />
      <button disabled={busy}>Buscar</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p role="status">Buscando fichas…</p>}
    {data && <>
      {!!data.suggestions.length && <div>También podés buscar
        {data.suggestions.map(word => <button key={word} className="undo" disabled={busy}
          onClick={() => search(word)}>{word}</button>)}</div>}
      {!data.items.length && <p>{query.page === 1 ? 'No hay fichas para mostrar.' : 'No hay más resultados.'}</p>}
      {data.items.map(item => <CatalogCard key={item.photo + ':' + ('version' in item ? item.version : '')}
        {...props} item={item} review={review} busy={busy} />)}
      {(data.items.length === 12 || query.page > 1) && <div className="controls">
        <button disabled={busy || query.page === 1} onClick={() => search(query.q, query.page - 1)}>Anterior</button>
        <span>Pág. {query.page}</span>
        <button disabled={busy || data.items.length < 12} onClick={() => search(query.q, query.page + 1)}>Siguiente</button>
      </div>}
    </>}
  </section>
}
