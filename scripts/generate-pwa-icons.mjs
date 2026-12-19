import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const publicDir = path.resolve(__dirname, '..', 'public')

const BG_COLOR = [0x0d, 0x10, 0x14] // #0d1014
const LIME_COLOR = [0xc8, 0xff, 0x2e] // #c8ff2e

// Precomputed CRC-32 table for standard PNG chunk checksums.
const CRC_TABLE = new Uint32Array(256)
for (let n = 0; n < 256; n += 1) {
  let c = n
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  CRC_TABLE[n] = c >>> 0
}

function crc32(buffer) {
  let c = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) {
    c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii')
  const lenBuf = Buffer.alloc(4)
  lenBuf.writeUInt32BE(data.length, 0)
  const crcInput = Buffer.concat([typeBuf, data])
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(crcInput), 0)
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf])
}

function encodeRgbaPng(width, height, rgba) {
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1)
    raw[rowStart] = 0 // Filter type 0 (None)
    rgba.copy(raw, rowStart + 1, y * stride, y * stride + stride)
  }
  const compressed = deflateSync(raw, { level: 9 })

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // color type: RGBA
  ihdr[10] = 0 // compression
  ihdr[11] = 0 // filter
  ihdr[12] = 0 // interlace

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ])
}

function sdRoundedRect(px, py, cx, cy, halfW, halfH, radius) {
  const qx = Math.abs(px - cx) - (halfW - radius)
  const qy = Math.abs(py - cy) - (halfH - radius)
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    radius
  )
}

function blendColor(dstR, dstG, dstB, dstA, srcR, srcG, srcB, srcA) {
  const a = srcA + dstA * (1 - srcA)
  if (a <= 0) return [0, 0, 0, 0]
  return [
    (srcR * srcA + dstR * dstA * (1 - srcA)) / a,
    (srcG * srcA + dstG * dstA * (1 - srcA)) / a,
    (srcB * srcA + dstB * dstA * (1 - srcA)) / a,
    a,
  ]
}

/**
 * Evaluates a single normalized coordinate u, v in [0, 1] for the OLIR
 * geometric beacon/aperture mark (no font dependency across platforms).
 */
function sampleOlirIcon(u, v, maskable) {
  let r = 0
  let g = 0
  let b = 0
  let a = 0

  if (maskable) {
    // Full-bleed solid charcoal background for W3C maskable icons.
    r = BG_COLOR[0]
    g = BG_COLOR[1]
    b = BG_COLOR[2]
    a = 1
  } else {
    // Rounded-square dark badge filling the 64x64 viewBox cleanly.
    const dTile = sdRoundedRect(u, v, 0.5, 0.5, 0.48, 0.48, 0.21)
    if (dTile <= 0) {
      r = BG_COLOR[0]
      g = BG_COLOR[1]
      b = BG_COLOR[2]
      a = 1

      // Subtle lime inner border ring matching the SVG favicon.
      const ringDist = Math.abs(dTile + 0.025) - 0.012
      if (ringDist <= 0) {
        ;[r, g, b, a] = blendColor(r, g, b, a, LIME_COLOR[0], LIME_COLOR[1], LIME_COLOR[2], 0.36)
      }
    }
  }

  if (a === 0) return [0, 0, 0, 0]

  // Scale emblem strictly inside central 80% safe zone (radius <= 0.36) for maskable.
  const scale = maskable ? 0.68 : 0.92
  const x = (u - 0.5) / scale
  const y = (v - 0.5) / scale

  // Subtle dark-lime radial glow halo behind the aperture mark.
  const distCenter = Math.hypot(x, y)
  if (distCenter < 0.42) {
    const glow = (1 - distCenter / 0.42) * 0.14
    ;[r, g, b, a] = blendColor(r, g, b, a, LIME_COLOR[0], LIME_COLOR[1], LIME_COLOR[2], glow)
  }

  // Outer electric-lime athletic beacon ring with crisp open top aperture gap.
  const ringR = 0.255
  const ringHalfThick = 0.052
  const notchHalfAngle = 0.56
  const inRingBand = Math.abs(distCenter - ringR) <= ringHalfThick
  const angle = Math.atan2(y, x) // -PI..PI, top is -PI/2
  const inTopNotch = Math.abs(angle + Math.PI / 2) < notchHalfAngle && y < 0
  if (inRingBand && !inTopNotch) {
    ;[r, g, b, a] = blendColor(r, g, b, a, LIME_COLOR[0], LIME_COLOR[1], LIME_COLOR[2], 1)
  }

  // Rounded caps on the top aperture gap.
  const capAngle = -Math.PI / 2 + notchHalfAngle
  const capL = Math.hypot(x - Math.cos(-Math.PI - capAngle) * ringR, y - Math.sin(-Math.PI - capAngle) * ringR)
  const capR = Math.hypot(x - Math.cos(capAngle) * ringR, y - Math.sin(capAngle) * ringR)
  if (capL <= ringHalfThick || capR <= ringHalfThick) {
    ;[r, g, b, a] = blendColor(r, g, b, a, LIME_COLOR[0], LIME_COLOR[1], LIME_COLOR[2], 1)
  }

  // Rising inner spark diamond / core representing ஒளிர் ("radiance / shine").
  const sparkY = y + 0.015
  const diamond = Math.abs(x) * 1.18 + Math.abs(sparkY) * 0.92
  if (diamond <= 0.118) {
    ;[r, g, b, a] = blendColor(r, g, b, a, LIME_COLOR[0], LIME_COLOR[1], LIME_COLOR[2], 1)
  }

  // Small radiant apex dot cleanly framed inside the top aperture notch.
  const apexDist = Math.hypot(x, y + 0.27)
  if (apexDist <= 0.044) {
    ;[r, g, b, a] = blendColor(r, g, b, a, LIME_COLOR[0], LIME_COLOR[1], LIME_COLOR[2], 1)
  }

  return [r, g, b, a]
}

function renderIconPng(size, maskable) {
  const samples = 4 // 4x4 supersampled anti-aliasing
  const inv = 1 / samples
  const invArea = inv * inv
  const rgba = Buffer.alloc(size * size * 4)

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let accR = 0
      let accG = 0
      let accB = 0
      let accA = 0

      for (let sy = 0; sy < samples; sy += 1) {
        const v = (py + (sy + 0.5) * inv) / size
        for (let sx = 0; sx < samples; sx += 1) {
          const u = (px + (sx + 0.5) * inv) / size
          const [sr, sg, sb, sa] = sampleOlirIcon(u, v, maskable)
          accR += sr * sa
          accG += sg * sa
          accB += sb * sa
          accA += sa
        }
      }

      const finalA = accA * invArea
      const offset = (py * size + px) * 4
      if (finalA > 0) {
        rgba[offset] = Math.min(255, Math.round(accR / accA))
        rgba[offset + 1] = Math.min(255, Math.round(accG / accA))
        rgba[offset + 2] = Math.min(255, Math.round(accB / accA))
        rgba[offset + 3] = Math.min(255, Math.round(finalA * 255))
      }
    }
  }

  return encodeRgbaPng(size, size, rgba)
}

function buildFaviconSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="OLIR">
  <rect x="2" y="2" width="60" height="60" rx="14" fill="#0d1014" stroke="#c8ff2e" stroke-opacity="0.38" stroke-width="2" />
  <circle cx="32" cy="32" r="21" fill="#c8ff2e" fill-opacity="0.08" />
  <path d="M23.9 19.1A15.2 15.2 0 1 0 40.1 19.1" fill="none" stroke="#c8ff2e" stroke-width="6" stroke-linecap="round" />
  <polygon points="32,23.6 38.2,31.1 32,38.6 25.8,31.1" fill="#c8ff2e" />
  <circle cx="32" cy="16.1" r="2.6" fill="#c8ff2e" />
</svg>
`
}

async function main() {
  const outputs = [
    ['favicon.svg', Buffer.from(buildFaviconSvg(), 'utf8')],
    ['apple-touch-icon-180x180.png', renderIconPng(180, false)],
    ['pwa-192x192.png', renderIconPng(192, false)],
    ['pwa-512x512.png', renderIconPng(512, false)],
    ['pwa-maskable-512x512.png', renderIconPng(512, true)],
  ]

  for (const [name, data] of outputs) {
    const outPath = path.join(publicDir, name)
    await writeFile(outPath, data)
    console.log(`[icons] Wrote ${name} (${data.length} bytes)`)
  }
}

main().catch((err) => {
  console.error('[icons] ERROR:', err instanceof Error ? err.message : err)
  process.exit(1)
})
