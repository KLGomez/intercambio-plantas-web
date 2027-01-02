import { readFile, writeFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'

import { loadEnv } from 'vite'
import { modules } from './src/sdk.js'
const config = loadEnv('production', process.cwd())
const sdk = config.VITE_FIREBASE_API_KEY && config.VITE_API_BASE_URL ? modules : []
const paths = ['/index.html', ...(await readdir('dist/assets')).map(name => '/assets/' + name)]
const hash = createHash('sha256')
for (const path of paths) hash.update(await readFile('dist' + path))
const worker = await readFile('src/worker.js', 'utf8')
const version = hash.update(JSON.stringify(sdk)).update(worker).digest('hex').slice(0, 16)
await writeFile('dist/sw.js', 'const files = ' + JSON.stringify([...paths, ...sdk]) +
  '; const cacheName = "plantas-shell-' + version + '";\n' + worker)

