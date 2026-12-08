// Copies the zxing barcode-decoder .wasm (used by the ISBN scanner on browsers
// without a native BarcodeDetector, e.g. iPhone Safari) into public/ so it is
// served from our own domain instead of the library's default CDN.
// public/noprecache/ is excluded from the PWA precache, so the ~1 MB file is
// only downloaded when someone actually opens the scanner.
// Runs automatically before `npm run dev` and `npm run build`.
import { copyFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
const src = require.resolve('zxing-wasm/reader/zxing_reader.wasm')
const destDir = 'public/noprecache/zxing'
mkdirSync(destDir, { recursive: true })
copyFileSync(src, join(destDir, 'zxing_reader.wasm'))
console.log(`copied zxing_reader.wasm -> ${destDir}/`)
