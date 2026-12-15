import { mkdirSync, writeFileSync } from 'node:fs'
import { PNG } from 'pngjs'

function paint(size: number): Buffer {
  const png = new PNG({ width: size, height: size })
  const set = (x: number, y: number, r: number, g: number, b: number) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    const i = (size * y + x) << 2
    png.data[i] = r
    png.data[i + 1] = g
    png.data[i + 2] = b
    png.data[i + 3] = 255
  }
  const fill = (x0: number, y0: number, x1: number, y1: number, color: [number, number, number]) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) set(x, y, color[0], color[1], color[2])
  }
  const round = (x0: number, y0: number, x1: number, y1: number, radius: number, color: [number, number, number]) => {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const dx = x < x0 + radius ? x0 + radius - x : x >= x1 - radius ? x - (x1 - radius - 1) : 0
        const dy = y < y0 + radius ? y0 + radius - y : y >= y1 - radius ? y - (y1 - radius - 1) : 0
        if (dx * dx + dy * dy <= radius * radius) set(x, y, color[0], color[1], color[2])
      }
    }
  }
  fill(0, 0, size, size, [217, 234, 255])
  const m = Math.round(size * 0.08)
  round(m, m, size - m, size - m, Math.round(size * 0.22), [110, 166, 245])
  const lx = Math.round(size * 0.18)
  const ly = Math.round(size * 0.34)
  const lw = Math.round(size * 0.64)
  const lh = Math.round(size * 0.28)
  round(lx, ly, lx + lw, ly + lh, Math.round(size * 0.12), [240, 120, 190])
  const u = Math.max(2, Math.round(size / 32))
  const glyph = (ox: number, oy: number, rows: string[]) => {
    rows.forEach((row, y) => {
      ;[...row].forEach((cell, x) => {
        if (cell === '1') fill(ox + x * u, oy + y * u, ox + (x + 1) * u, oy + (y + 1) * u, [27, 42, 94])
      })
    })
  }
  const f = ['11110', '10000', '11100', '10000', '10000']
  const mGlyph = ['10001', '11011', '10101', '10001', '10001']
  const gw = 5 * u
  const gap = u * 2
  const ox = lx + Math.round((lw - (gw * 2 + gap)) / 2)
  const oy = ly + Math.round((lh - 5 * u) / 2)
  glyph(ox, oy, f)
  glyph(ox + gw + gap, oy, mGlyph)
  const cy = Math.round(size * 0.68)
  const cx = Math.round(size * 0.5)
  const r = Math.round(size * 0.1)
  for (let y = cy - r; y < cy + r; y++) {
    for (let x = cx - r; x < cx + r; x++) {
      const d = (x - cx) ** 2 + (y - cy) ** 2
      if (d < r * r && d > (r - u * 2) ** 2) set(x, y, 255, 255, 255)
    }
  }
  return PNG.sync.write(png)
}

mkdirSync('public/icons', { recursive: true })
writeFileSync('public/icons/icon-192.png', paint(192))
writeFileSync('public/icons/icon-512.png', paint(512))
console.log('wrote public/icons')
