import { useEffect, useMemo, useState } from 'react'
import { categories, draft, preparePhoto, publication, type Album, type Listings, type Personal } from './listings'

export const failure = (e: unknown) => e instanceof Error && !(e instanceof TypeError)
  ? e.message : 'No se pudo conectar. Revisá tu conexión y volvé a intentar.'

function usePhoto(source?: Blob) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!source) { setUrl(''); return }
    const next = URL.createObjectURL(source)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [source])
  return url
}

export function Photo({ api, name, photo, group, ready }: {
  api: Listings; name: string; photo: string; group?: string; ready?: () => void
}) {
  const [source, setSource] = useState<Blob>()
  const [failed, setFailed] = useState(false)
  const url = usePhoto(source)
  useEffect(() => {
    let active = true
    setFailed(false)
    setSource(undefined)
    api.photo(photo, group).then(value => { if (active) setSource(value) })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [api, photo, group])
  return url && !failed ? <img className="plant-photo" src={url} alt={name} onLoad={ready}
    onError={() => setFailed(true)} /> :
    <div className="plant-photo fallback">{failed ? 'Sin foto disponible' : 'Cargando foto…'}</div>
}

const accept = 'image/jpeg,image/png,image/webp'

function Create({ api, album, done }: { api: Listings; album: Album; done: () => void }) {
  const [file, setFile] = useState<Blob>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const publish = useMemo(() => publication(api), [api])
  const preview = usePhoto(file)
  async function choose(image?: File) {
    setFile(undefined)
    setError('')
    if (!image) return
    setBusy(true)
    try { setFile(await preparePhoto(image)) }
    catch { setError('No pudimos preparar la foto. Probá con otro JPG, PNG o WebP.') }
    finally { setBusy(false) }
  }
  async function submit(form: FormData) {
    if (!file || busy) return
    setError('')
    setBusy(true)
    try {
      const data = draft(form)
      setPending(true)
      await publish(file, data)
      done()
    } catch (e) { setError(failure(e)) }
    finally { setBusy(false) }
  }
  return <form className="compose" onSubmit={e => { e.preventDefault(); void submit(new FormData(e.currentTarget)) }}>
    <fieldset disabled={busy}>
      <legend>Nueva publicación</legend>
      <label>Foto<input type="file" accept={accept} required onChange={e => choose(e.target.files?.[0])} /></label>
      {preview && <img className="plant-photo" src={preview} alt="Vista previa de tu foto" />}
      <label>Nombre común (opcional)<input name="name" maxLength={80} placeholder="Ej. Potus" /></label>
      <label>Nombre botánico (opcional)<input name="botanical" maxLength={100} /></label>
      <label>Categoría<select name="category">{Object.entries(categories).map(([id, label]) =>
        <option key={id} value={id}>{label}</option>)}</select></label>
      <div className="amount">
        <label>Cantidad<input name="quantity" required type="number" min={1} max={100000} defaultValue={1} /></label>
        <label>Unidad<input name="unit" required maxLength={40} placeholder="Ej. gajo" /></label>
      </div>
      <h3>Compartir en</h3>
      {album.groups.map(g => <label key={g.id}><input name="groups" type="checkbox" value={g.id} />
        {g.name} · {g.zone}</label>)}
      <label><input name="public" type="checkbox" /> Permitir que la organización muestre la miniatura,
        el nombre, la categoría y la zona en el catálogo público.</label>
      <button disabled={!file || busy}>{busy ? 'Procesando…' : pending ? 'Reintentar publicación' : 'Publicar en mis grupos'}</button>
    </fieldset>
    {error && <p role="alert">{error}</p>}
  </form>
}

export function MyAlbum({ api }: { api: Listings }) {
  const [album, setAlbum] = useState<Album>()
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState(0)
  const [notice, setNotice] = useState('')
  function refresh(message = '') {
    setEditing(false)
    setError('')
    setAlbum(undefined)
    setNotice(message)
    setVersion(v => v + 1)
  }
  useEffect(() => {
    let active = true
    api.album().then(value => { if (active) setAlbum(value) }).catch(e => { if (active) setError(failure(e)) })
    return () => { active = false }
  }, [api, version])
  async function update(action: () => Promise<unknown>) {
    setBusy(true)
    setNotice('')
    setError('')
    try { await action(); refresh('Ficha actualizada.') }
    catch (e) { setError(failure(e)) }
    finally { setBusy(false) }
  }
  function replace(item: Personal, file?: File) {
    if (file && confirm('¿Reemplazar la foto? La difusión pública deberá volver a aprobarse.'))
      void update(async () => api.replace(item, await preparePhoto(file)))
  }
  return <section className="album">
    <div className="sync"><h2>Mi álbum</h2>
      {!editing && <button disabled={busy} onClick={() => refresh()}>Actualizar</button>}</div>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!album && !error && <p>Cargando álbum…</p>}
    {album && <>
      <p>{album.used} de {album.limit} espacios ocupados</p>
      {!album.groups.length ? <p>Para publicar necesitás la aprobación de un grupo.</p> :
        album.used >= album.limit ? <p>Álbum completo. Podés reemplazar una foto o archivar una ficha sin reservas.</p> :
        <button disabled={busy} onClick={() => editing ? refresh() : setEditing(true)}>
          {editing ? 'Cancelar' : 'Nueva publicación'}</button>}
      {editing ? <Create api={api} album={album} done={() => refresh('Publicación guardada.')} /> :
        album.items.map(item => <article key={item.id + ':' + item.version}>
          {item.has_photo === 1 && <Photo api={api} photo={item.id} name={item.name} />}
          <small>{categories[item.category]} · {item.status === 'active' ? 'Activa' : 'Pausada'}</small>
          <h2>{item.name}</h2>
          {item.botanical && <p>{item.botanical}</p>}
          <dl>{[['Disponibles',item.available],['Reservas',item.reserved],['Entregas',item.delivered]].map(([label, n]) =>
            <div key={label}><dt>{label}</dt><dd>{n}</dd></div>)}</dl>
          <p>Unidad · {item.unit}</p>
          <div className="controls">
            <button disabled={busy} onClick={() => update(() => api.change(item, item.status === 'active' ? 'paused' : 'active'))}>
              {item.status === 'active' ? 'Pausar' : 'Reactivar'}</button>
            <button className="undo" disabled={busy || item.reserved > 0} onClick={() => {
              if (confirm('¿Archivar definitivamente ' + item.name + '? Se quitará la foto y el stock disponible.'))
                void update(() => api.change(item, 'archived'))
            }}>Archivar</button>
          </div>
          {item.reserved > 0 ? <p>Con reservas no se puede archivar ni cambiar la foto.</p> :
            item.has_photo === 1 && <label>Cambiar foto<input type="file" disabled={busy} accept={accept}
              onChange={e => { replace(item, e.target.files?.[0]); e.target.value = '' }} /></label>}
        </article>)}
    </>}
  </section>
}
