import { readFile, writeFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'

// Only the application shell belongs in Cache Storage.
const paths = ['/index.html', ...(await readdir('dist/assets')).map(name => '/assets/' + name)]
const hash = createHash('sha256')
for (const path of paths) hash.update(await readFile('dist' + path))
const worker = await readFile('src/worker.js', 'utf8')
const version = hash.update(worker).digest('hex').slice(0, 16)
await writeFile('dist/sw.js', 'const files = ' + JSON.stringify(paths) +
  '; const cacheName = "plantas-shell-' + version + '";\n' + worker)

