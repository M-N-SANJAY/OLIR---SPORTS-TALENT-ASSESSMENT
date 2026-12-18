import { cp, mkdir, rename, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const wasmSrc = path.join(rootDir, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm')
const outDir = path.join(rootDir, 'public', 'mediapipe')
const wasmDest = path.join(outDir, 'wasm')
const modelPath = path.join(outDir, 'pose_landmarker_lite.task')
const modelUrl =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'
const MIN_MODEL_BYTES = 5_000_000

async function main() {
  await mkdir(wasmDest, { recursive: true })
  const srcStat = await stat(wasmSrc)
  if (!srcStat.isDirectory()) {
    throw new Error(`MediaPipe WASM directory missing at ${wasmSrc}`)
  }

  await cp(wasmSrc, wasmDest, { recursive: true })
  console.log(`[setup:mediapipe] Copied WASM runtime -> ${wasmDest}`)

  let needsDownload = true
  try {
    const existing = await stat(modelPath)
    if (existing.size >= MIN_MODEL_BYTES) {
      needsDownload = false
      console.log(
        `[setup:mediapipe] Model already present (${existing.size} bytes) -> ${modelPath}`,
      )
    }
  } catch {
    needsDownload = true
  }

  if (needsDownload) {
    console.log(`[setup:mediapipe] Downloading ${modelUrl} ...`)
    const res = await fetch(modelUrl)
    if (!res.ok) {
      throw new Error(`Failed to download model: HTTP ${res.status} ${res.statusText}`)
    }
    const buffer = Buffer.from(await res.arrayBuffer())
    if (buffer.byteLength < MIN_MODEL_BYTES) {
      throw new Error(
        `Downloaded model appears truncated (${buffer.byteLength} bytes < ${MIN_MODEL_BYTES})`,
      )
    }
    const tmpPath = `${modelPath}.tmp`
    await writeFile(tmpPath, buffer)
    await rename(tmpPath, modelPath)
    console.log(`[setup:mediapipe] Saved model (${buffer.byteLength} bytes) -> ${modelPath}`)
  }
}

main().catch((err) => {
  console.error('[setup:mediapipe] ERROR:', err instanceof Error ? err.message : err)
  process.exit(1)
})
