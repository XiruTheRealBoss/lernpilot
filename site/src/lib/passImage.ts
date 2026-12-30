/**
 * Draws the Wrapped boarding pass as a 1080×1920 PNG (story size), on the device. It gets only the fields the
 * card shows, so grades, subjects and attendance are in the image only when the student ticked them.
 */
export type PassInput = { year: string; fields: [string, string][]; badge: string; logo?: SVGSVGElement | null; plane?: SVGSVGElement | null }

const C = { night: '#04102b', blue: '#8fb4ff', flame: '#f26b1d', flameDark: '#d9560f', mute: '#5b6b88' }
const DISPLAY = "'Schibsted Grotesk', 'Public Sans', system-ui, sans-serif"
const SANS = "'Public Sans', system-ui, sans-serif"

// same deterministic barcode as the card on screen
export const bars = (s: string) => Array.from({ length: 33 }, (_, i) => 1 + ((s.charCodeAt(i % s.length) * (i + 3)) % 4))

const svgImage = (svg?: SVGSVGElement | null) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    if (!svg) return resolve(null)
    const copy = svg.cloneNode(true) as SVGSVGElement
    copy.setAttribute('color', C.night) // currentColor has nothing to inherit outside the page
    copy.setAttribute('width', '240') // Firefox draws nothing without a size
    copy.setAttribute('height', '240')
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy))
  })

/** Shrinks the font until the text fits the width. */
function fit(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, max: number) {
  let s = size
  do ctx.font = `${weight} ${s--}px ${family}`
  while (ctx.measureText(text).width > max && s > 16)
}

/** The night landing behind the pass: dusk, horizon, runway lights in perspective. */
function landing(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const hz = 1400
  const sky = ctx.createLinearGradient(0, 0, 0, hz)
  sky.addColorStop(0, C.night)
  sky.addColorStop(0.7, '#12398a')
  sky.addColorStop(1, C.flameDark)
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, hz)
  ctx.fillStyle = C.night
  ctx.fillRect(0, hz, W, H - hz)
  const half = (y: number) => 40 + ((y - hz) / (H - hz)) * 620
  const poly = (...p: number[]) => {
    ctx.beginPath()
    for (let i = 0; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1])
    ctx.fill()
  }
  ctx.fillStyle = '#0a1838'
  poly(W / 2 - half(hz), hz, W / 2 + half(hz), hz, W / 2 + half(H), H, W / 2 - half(H), H)
  const at = (t: number) => hz + (H - hz) * t * t
  ctx.fillStyle = 'rgba(255,255,255,.85)'
  for (const t of [0.62, 0.76, 0.9]) {
    const [y0, y1] = [at(t), at(t + 0.07)]
    const [w0, w1] = [half(y0) * 0.05, half(y1) * 0.05]
    poly(W / 2 - w0, y0, W / 2 + w0, y0, W / 2 + w1, y1, W / 2 - w1, y1)
  }
  for (const t of [0.2, 0.34, 0.48, 0.62, 0.77])
    for (const side of [-1, 1]) {
      const y = at(t)
      const x = W / 2 + side * (half(y) + 10)
      for (const [r, color] of [[8 + t * 32, 'rgba(255,138,61,.25)'], [3 + t * 11, '#ffd8b8']] as const) {
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.arc(x, y, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
}

export async function passImage({ year, fields, badge, logo, plane }: PassInput): Promise<Blob> {
  await document.fonts?.ready
  const [logoImg, planeImg] = await Promise.all([svgImage(logo), svgImage(plane)])
  const W = 1080, H = 1920, x0 = 80, cw = W - 2 * x0
  const canvas = (h: number) => {
    const cv = document.createElement('canvas')
    cv.width = W
    cv.height = h
    return [cv, cv.getContext('2d')!] as const
  }
  const all: [string, string][] = [['Passageiro', 'Eu'], ...fields]
  const rows = Math.ceil(all.length / 2)
  const TOP = 400, STUB = 220
  const tear = TOP + 40 + rows * 126
  const cardH = tear + STUB

  // the pass on its own layer, so the cuts at the tear line are real holes
  const [passCv, ctx] = canvas(cardH)
  const [L, R] = [x0 + 52, x0 + cw - 52]
  const text = (t: string, x: number, y: number, weight: number, size: number, color: string, family = DISPLAY, align: CanvasTextAlign = 'left') => {
    ctx.font = `${weight} ${size}px ${family}`
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.fillText(t, x, y)
  }
  ctx.beginPath()
  ctx.roundRect(x0, 0, cw, cardH, 44)
  ctx.clip()
  ctx.fillStyle = '#fff'
  ctx.fillRect(x0, 0, cw, cardH)
  ctx.fillStyle = C.flame
  ctx.fillRect(x0, 0, cw, TOP)

  if (logoImg) ctx.drawImage(logoImg, L, 44, 66, 66)
  text('Lernpilot', L + (logoImg ? 86 : 0), 92, 700, 42, C.night)
  text(`Embarque ${year}`, R, 92, 700, 42, C.night, DISPLAY, 'right')

  text('FEV', L - 6, 284, 700, 150, C.night)
  const fevEnd = L + ctx.measureText('FEV').width
  text('DEZ', R + 4, 284, 700, 150, C.night, DISPLAY, 'right')
  const dezStart = R - ctx.measureText('DEZ').width
  const mid = (fevEnd + dezStart) / 2
  ctx.fillStyle = C.night
  for (let d = planeImg ? 68 : 10; mid + d < dezStart - 12; d += 20)
    for (const x of [mid - d, mid + d]) {
      ctx.beginPath()
      ctx.arc(x, 232, 5, 0, Math.PI * 2)
      ctx.fill()
    }
  if (planeImg) ctx.drawImage(planeImg, mid - 52, 178, 104, 104)
  text('1º dia de aula', L, 350, 500, 36, C.night, SANS)
  text('Férias', R, 350, 500, 36, C.night, SANS, 'right')

  const colW = (R - L - 40) / 2
  all.forEach(([k, v], i) => {
    const x = L + (i % 2) * (colW + 40)
    const y = TOP + 74 + Math.floor(i / 2) * 126
    text(k, x, y, 400, 32, C.mute, SANS)
    fit(ctx, v, 700, 50, DISPLAY, colW)
    ctx.fillStyle = C.night
    ctx.fillText(v, x, y + 54)
  })

  ctx.strokeStyle = C.blue
  ctx.lineWidth = 5
  ctx.setLineDash([16, 14])
  ctx.beginPath()
  ctx.moveTo(x0 + 48, tear)
  ctx.lineTo(x0 + cw - 48, tear)
  ctx.stroke()

  text('Brevê', L, tear + 84, 400, 32, C.mute, SANS)
  fit(ctx, badge, 700, 56, DISPLAY, 460)
  ctx.fillStyle = C.flameDark
  ctx.fillText(badge, L, tear + 146)
  const code = bars(fields.join() || year)
  const unit = 330 / code.reduce((t, w) => t + w + 1.5, -1.5)
  let bx = R - 330
  ctx.fillStyle = C.night
  code.forEach((w, i) => {
    if (i % 2 === 0) ctx.fillRect(bx, tear + 48, w * unit, 124)
    bx += (w + 1.5) * unit
  })
  ctx.globalCompositeOperation = 'destination-out'
  for (const cx of [x0, x0 + cw]) {
    ctx.beginPath()
    ctx.arc(cx, tear, 32, 0, Math.PI * 2)
    ctx.fill()
  }

  const [cv, out] = canvas(H)
  landing(out, W, H)
  const y0 = 440
  out.fillStyle = '#fff'
  out.font = `700 200px ${DISPLAY}`
  out.fillText(year, x0 - 8, 270)
  const line = 'Meu ano letivo, do embarque ao pouso'
  fit(out, line, 600, 56, DISPLAY, cw)
  out.fillText(line, x0, 366)
  out.drawImage(passCv, 0, y0)

  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png'))
}
