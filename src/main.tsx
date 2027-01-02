import { createRoot } from 'react-dom/client'
import { meetingList } from './offline/list.ts'
import { openList } from './offline/storage.ts'
import { Meeting } from './Meeting'
import { demoApi, resetDemo } from './demo'
import './style.css'

const root = createRoot(document.getElementById('root')!)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {
    document.getElementById('root')?.before('No se pudo preparar el acceso sin conexión.')
  })
}

async function start() {
  const store = await openList('demo:plantas-v1')
  const list = meetingList(store, demoApi)
  if (!await list.read() && navigator.onLine) await list.download('demo')
  root.render(<Meeting list={list} meetingId="demo" reset={resetDemo} />)
}
start().catch(() => root.render(<p role="alert">No pudimos abrir la lista. Revisá el almacenamiento del navegador y volvé a intentarlo.</p>))
