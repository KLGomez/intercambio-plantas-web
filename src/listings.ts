import type { sessionFor } from './account.ts'

export const categories = { plant: 'Planta', cutting: 'Gajo', seeds: 'Semillas', pot: 'Maceta', supply: 'Insumo' }
type Category = keyof typeof categories
type Session = ReturnType<typeof sessionFor>
type Item = { name: string; category: Category; botanical?: string; unit: string; available: number; id: string; version: number }
export type Personal = Item & { reserved: number; delivered: number; status: 'active' | 'paused'; has_photo: number }
export type Album = { items: Personal[]; groups: { id: string; name: string; zone: string }[]; used: number; limit: number }
export type Entry = { name: string; category: Category; zone: string; photo: string }
export type Private = Entry & Item & { alias: string; opted_in: number; reviewed: number; mine: number }
export type Results = { items: (Entry | Private)[]; suggestions: string[] }
export type Review = 'approve' | 'hide' | 'withdraw'
export type Draft = { category: Category; unit: string; quantity: number; groups: string[]
  name?: string; botanical?: string; public: boolean }
type Upload = { upload_id: string; expires_at: number }

export function draft(form: FormData): Draft {
  const value = (key: string) => String(form.get(key) ?? '').trim()
  const category = value('category') as Category
  const groups = [...new Set(form.getAll('groups').map(String).filter(Boolean))]
  const quantity = Number(value('quantity'))
  if (!groups.length || groups.length > 50) throw Error('Elegí entre 1 y 50 grupos.')
  if (!Object.hasOwn(categories, category) || !value('unit') || !Number.isSafeInteger(quantity)
      || quantity < 1 || quantity > 100000) throw Error('Revisá la categoría, la unidad y la cantidad.')
  return { name: value('name') || undefined, botanical: value('botanical') || undefined,
    category, unit: value('unit'), quantity, groups, public: form.has('public') }
}

export async function preparePhoto(file: File): Promise<Blob> {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw Error('Elegí una foto JPG, PNG o WebP.')
  const image = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height))
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw Error('No se pudo preparar la foto.')
    context.fillStyle = 'white'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.84))
    if (!blob || blob.type !== 'image/webp' || blob.size > 4194304)
      throw Error('No se pudo convertir la foto a WebP de hasta 4 MiB.')
    return blob
  } finally { image.close() }
}

export function listings(base: string, session?: Session) {
  async function request(path: string, method = 'GET', body?: object) {
    const send = async (force: boolean) => {
      const headers = new Headers()
      if (session) headers.set('Authorization', 'Bearer ' + (await session(force)).token)
      else if (!path.startsWith('/public/') || method !== 'GET') throw Error('Iniciá sesión para continuar.')
      if (body) headers.set('Content-Type', body instanceof Blob ? 'image/webp' : 'application/json')
      return fetch(base + path, { method, headers, cache: 'no-store', redirect: 'error', credentials: 'omit',
        body: body instanceof Blob ? body : body && JSON.stringify(body) })
    }
    let response = await send(false)
    if (response.status === 401 && session) response = await send(true)
    if (!response.ok) {
      const messages: Record<number, string> = {
        401: 'Volvé a iniciar sesión.', 403: 'Revisá tus permisos de acceso al grupo.',
        404: 'La ficha o la foto ya no está disponible.', 413: 'La foto supera los 4 MiB.',
        409: path === '/me/photos' ? 'No quedan espacios para fotos.' : 'La ficha o tus permisos cambiaron. Actualizá la vista.',
        422: method === 'GET' ? 'Buscá por nombre o categoría.' : 'Revisá la foto y los datos de la ficha.',
        503: 'El servicio no está disponible. Probá más tarde.'
      }
      throw Error(messages[response.status] || 'No se pudo completar la operación.')
    }
    return response
  }
  const id = encodeURIComponent
  const catalog = (group: string) => (session ? '' : '/public') + '/groups/' + id(group) + '/items'
  const own = (item: Personal) => '/me/album/' + id(item.id)
  async function json<T>(path: string, method?: string, body?: object): Promise<T> {
    return (await request(path, method, body)).json()
  }
  return {
    async album() {
      const data = await json<Album>('/me/album')
      if (!Array.isArray(data.groups)) throw Error('El servidor todavía no admite la publicación por grupo.')
      return data
    },
    upload: (file: Blob) => json<Upload>('/me/photos', 'POST', file),
    publish: (upload_id: string, data: Draft) => json<Personal>('/me/album', 'POST', { ...data, upload_id }),
    replace: (item: Personal, file: Blob) => json(own(item) + '/photo?revision=' + item.version, 'PUT', file),
    change: (item: Personal, status: 'active' | 'paused' | 'archived') =>
      json(own(item), 'PATCH', { status, revision: item.version }),
    async search(group: string, query: string, page: number): Promise<Results> {
      const params = new URLSearchParams({ page: String(page) })
      if (query.trim()) params.set('q', query.trim())
      const data = await json<Results>(catalog(group) + '?' + params)
      if (!session) data.items = data.items.map(({ name, category, zone, photo }) => ({ name, category, zone, photo }))
      return data
    },
    review: (group: string, item: Private, decision: Review) =>
      json(catalog(group) + '/' + id(item.id) + '/review', 'PATCH', { decision, revision: item.version }),
    async photo(key: string, group?: string) {
      const path = group ? catalog(group) + '/' + id(key) + (session ? '/photo' : '/thumbnail')
        : '/me/album/' + id(key) + '/photo'
      const blob = await (await request(path)).blob()
      if (blob.type !== 'image/webp') throw Error('Foto inválida.')
      return blob
    }
  }
}
export type Listings = ReturnType<typeof listings>

// Keep the upload key after a lost publication response. The API uses it as the item id.
export function publication(api: Listings) {
  let saved: { file: Blob; upload: Upload } | undefined
  return async (file: Blob, data: Draft) => {
    if (saved?.file !== file) saved = { file, upload: await api.upload(file) }
    // Retry the same key even after expiry: the first request may have succeeded.
    const result = await api.publish(saved.upload.upload_id, data).catch(error => {
      if (saved && Date.now() >= saved.upload.expires_at * 1000)
        throw Error('La carga venció. Revisá tu álbum antes de volver a elegir la foto.')
      throw error
    })
    saved = undefined
    return result
  }
}
