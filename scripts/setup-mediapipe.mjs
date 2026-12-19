import { cp, mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const wasmSrc = path.join(rootDir, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm')
const outDir = path.join(rootDir, 'public', 'mediapipe')
const wasmDest = path.join(outDir, 'wasm')
export const MODEL_FILENAME = 'pose_landmarker_lite.task'
const modelPath = path.join(outDir, MODEL_FILENAME)
const modelUrl =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'
const MIN_MODEL_BYTES = 5_000_000

/**
 * Exact WASM runtime files resolved by FilesetResolver.forVisionTasks('/mediapipe/wasm')
 * (default useModule = false) in @mediapipe/tasks-vision@1.5.0.
 * Unused vision_wasm_module_internal.* and mask_tracker_wasm_* files are pruned.
 */
export const REQUIRED_WASM_FILES = [
  'vision_wasm_internal.js',
  'vision_wasm_internal.wasm',
]

export async function setupMediaPipe() {
  await mkdir(wasmDest, { recursive: true })
  const srcStat = await stat(wasmSrc)
  if (!srcStat.isDirectory()) {
    throw new Error(`MediaPipe WASM directory missing at ${wasmSrc}`)
  }

  const requiredSet = new Set(REQUIRED_WASM_FILES)
  const existingEntries = await readdir(wasmDest)
  let removedCount = 0
  for (const entry of existingEntries) {
    if (!requiredSet.has(entry)) {
      await rm(path.join(wasmDest, entry), { force: true, recursive: true })
      removedCount += 1
    }
  }

  for (const filename of REQUIRED_WASM_FILES) {
    const srcFile = path.join(wasmSrc, filename)
    const destFile = path.join(wasmDest, filename)
    const fileStat = await stat(srcFile)
    if (!fileStat.isFile() || fileStat.size <= 0) {
      throw new Error(`Required MediaPipe file missing or empty: ${srcFile}`)
    }
    await cp(srcFile, destFile, { force: true })
    const copiedStat = await stat(destFile)
    if (copiedStat.size <= 0) {
      throw new Error(`Copied MediaPipe file is empty: ${destFile}`)
    }
  }

  console.log(
    `[setup:mediapipe] Synced ${REQUIRED_WASM_FILES.length} required WASM files (pruned ${removedCount} unused entries) -> ${wasmDest}`,
  )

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

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectExecution) {
  setupMediaPipe().catch((err) => {
    console.error('[setup:mediapipe] ERROR:', err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
