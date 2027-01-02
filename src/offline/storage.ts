import type { State, Storage } from './list.ts'

export async function openList(uid: string): Promise<Storage & {close(): void}> {
  if (!uid) throw new Error('Falta la cuenta')
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('intercambio-plantas', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('listas')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  db.onversionchange = () => db.close()

  function transaction(change?: (state?: State) => State | undefined): Promise<State | undefined> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('listas', change ? 'readwrite' : 'readonly')
      const store = tx.objectStore('listas')
      const request = store.get(uid)
      let result: State | undefined
      tx.onabort = () => reject(tx.error ?? new Error('Operación interrumpida'))
      tx.oncomplete = () => resolve(result)
      request.onsuccess = () => {
        result = request.result
        if (!change) return
        try {
          result = change(result)
          if (result) store.put(result, uid)
          else store.delete(uid)
        } catch (error) {
          tx.abort()
          reject(error)
        }
      }
    })
  }
  return {
    read: () => transaction(),
    update: async change => { await transaction(change) },
    close: () => db.close()
  }
}
