import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const publicDir = path.resolve(__dirname, '..', 'public')

// Stitch OLIR Color System V2 Brand Logo tokens (Light primary + Dark maskable outer ground)
const MASKABLE_BG = [0x17, 0x1d, 0x18] // #171d18 (deep organic forest-slate)
const OLIVE_TILE = [0x4f, 0x79, 0x47] // #4f7947 (brand olive green tile)
const OLIVE_BORDER = [0x3f, 0x67, 0x39] // #3f6739 (1px architectural hover/border green)
const OUTER_WHITE = [0xff, 0xff, 0xff] // #ffffff (outer 270° arc, diagonal ray, core dot)
const INNER_SOFT = [0xe3, 0xee, 0xdf] // #e3eedf (inner counter-arc)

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
    raw[rowStart] = 0
    rgba.copy(raw, rowStart + 1, y * stride, y * stride + stride)
  }
  const compressed = deflateSync(raw, { level: 9 })

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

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

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax
  const pay = py - ay
  const bax = bx - ax
  const bay = by - ay
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)))
  return Math.hypot(pax - bax * h, pay - bay * h)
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
 * Evaluates a single normalized coordinate u, v in [0, 1] for the approved
 * Stitch OLIR geometric aperture mark (viewBox 0 0 24 24):
 * - Outer 270° arc: M12 3.75 A8.25 8.25 0 1 0 20.25 12 (stroke #E9E8EE, sw 1.9)
 * - Inner counter-arc: M12 7.4 A4.6 4.6 0 1 1 7.4 12 (stroke #A59FA1, sw 1.6)
 * - Diagonal ray: M14.75 9.25 L18.75 5.25 (stroke #E9E8EE, sw 1.7)
 * - Core dot: cx=12, cy=12, r=1.8 (fill #E9E8EE)
 */
function sampleOlirIcon(u, v, maskable) {
  let r = 0
  let g = 0
  let b = 0
  let a = 0

  if (maskable) {
    // Full-bleed solid deep forest-slate background for W3C maskable safe-zone icons.
    ;[r, g, b, a] = [MASKABLE_BG[0], MASKABLE_BG[1], MASKABLE_BG[2], 1]
    const dInnerTile = sdRoundedRect(u, v, 0.5, 0.5, 0.36, 0.36, 0.08)
    if (dInnerTile <= 0) {
      ;[r, g, b, a] = [OLIVE_TILE[0], OLIVE_TILE[1], OLIVE_TILE[2], 1]
      if (dInnerTile >= -0.016) {
        ;[r, g, b, a] = blendColor(r, g, b, a, OLIVE_BORDER[0], OLIVE_BORDER[1], OLIVE_BORDER[2], 1)
      }
    }
  } else {
    // Architectural Olive-Green square tile with crisp border.
    const dTile = sdRoundedRect(u, v, 0.5, 0.5, 0.48, 0.48, 0.11)
    if (dTile <= 0) {
      ;[r, g, b, a] = [OLIVE_TILE[0], OLIVE_TILE[1], OLIVE_TILE[2], 1]
      if (dTile >= -0.022) {
        ;[r, g, b, a] = blendColor(r, g, b, a, OLIVE_BORDER[0], OLIVE_BORDER[1], OLIVE_BORDER[2], 1)
      }
    }
  }

  if (a === 0) return [0, 0, 0, 0]

  // Map u, v into the 24×24 SVG coordinate space inside the brand tile.
  const tileSpan = maskable ? 0.44 : 0.62
  const gx = 12 + ((u - 0.5) / tileSpan) * 24
  const gy = 12 + ((v - 0.5) / tileSpan) * 24

  const dx = gx - 12
  const dy = gy - 12
  const dist = Math.hypot(dx, dy)

  // Outer 270° arc: from (12, 3.75) CCW to (20.25, 12) => gap strictly in top-right quadrant (dx > 0 && dy < 0).
  const outerR = 8.25
  const outerHalf = 0.95
  const inOuterArc = !(dx > 0 && dy < 0) && Math.abs(dist - outerR) <= outerHalf
  const outerCapTop = Math.hypot(gx - 12, gy - 3.75) <= outerHalf
  const outerCapRight = Math.hypot(gx - 20.25, gy - 12) <= outerHalf
  if (inOuterArc || outerCapTop || outerCapRight) {
    ;[r, g, b, a] = blendColor(r, g, b, a, OUTER_WHITE[0], OUTER_WHITE[1], OUTER_WHITE[2], 1)
  }

  // Inner counter-arc: from (12, 7.4) CW to (7.4, 12) => drawn everywhere EXCEPT top-left quadrant (dx < 0 && dy < 0).
  const innerR = 4.6
  const innerHalf = 0.8
  const inInnerArc = !(dx < 0 && dy < 0) && Math.abs(dist - innerR) <= innerHalf
  const innerCapTop = Math.hypot(gx - 12, gy - 7.4) <= innerHalf
  const innerCapLeft = Math.hypot(gx - 7.4, gy - 12) <= innerHalf
  if (inInnerArc || innerCapTop || innerCapLeft) {
    ;[r, g, b, a] = blendColor(r, g, b, a, INNER_SOFT[0], INNER_SOFT[1], INNER_SOFT[2], 1)
  }

  // Diagonal precision ray: (14.75, 9.25) -> (18.75, 5.25), rounded caps, strokeWidth 1.7.
  const dRay = sdSegment(gx, gy, 14.75, 9.25, 18.75, 5.25)
  if (dRay <= 0.85) {
    ;[r, g, b, a] = blendColor(r, g, b, a, OUTER_WHITE[0], OUTER_WHITE[1], OUTER_WHITE[2], 1)
  }

  // Center core dot: cx=12, cy=12, r=1.8.
  if (dist <= 1.8) {
    ;[r, g, b, a] = blendColor(r, g, b, a, OUTER_WHITE[0], OUTER_WHITE[1], OUTER_WHITE[2], 1)
  }

  return [r, g, b, a]
}

function renderIconPng(size, maskable) {
  const samples = 4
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
  <rect x="2" y="2" width="60" height="60" rx="8" fill="#4f7947" stroke="#3f6739" stroke-width="2" />
  <g transform="translate(12 12) scale(1.6667)">
    <path d="M12 3.75A8.25 8.25 0 1 0 20.25 12" fill="none" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" />
    <path d="M12 7.4A4.6 4.6 0 1 1 7.4 12" fill="none" stroke="#e3eedf" stroke-width="1.6" stroke-linecap="round" />
    <path d="M14.75 9.25L18.75 5.25" fill="none" stroke="#ffffff" stroke-width="1.7" stroke-linecap="round" />
    <circle cx="12" cy="12" r="1.8" fill="#ffffff" />
  </g>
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
