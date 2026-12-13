/**
 * Draws the Wrapped boarding pass as a 1080×1920 PNG (story size), on the device. It gets only the fields the
 * card shows, so a grade is in the image only when the student turned "Mostrar minhas notas" on.
 */
export type PassInput = { year: string; fields: [string, string][]; badge: string; logo?: SVGSVGElement | null }

const C = { night: '#04102b', navy: '#071a44', blue: '#8fb4ff', flame: '#f26b1d', flameDark: '#d9560f', line: '#dfe6f2', mute: '#5b6b88' }
const DISPLAY = "'Schibsted Grotesk', 'Public Sans', system-ui, sans-serif"
const SANS = "'Public Sans', system-ui, sans-serif"

// same deterministic barcode as the card on screen
export const bars = (s: string) => Array.from({ length: 34 }, (_, i) => 1 + ((s.charCodeAt(i % s.length) * (i + 3)) % 4))

const svgImage = (svg: SVGSVGElement) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg))
  })

/** Shrinks the font until the text fits the width. */
function fit(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, family: string, max: number) {
  let s = size
  do ctx.font = `${weight} ${s--}px ${family}`
  while (ctx.measureText(text).width > max && s > 16)
}

export async function passImage({ year, fields, badge, logo }: PassInput): Promise<Blob> {
  await document.fonts?.ready
  const W = 1080, H = 1920, x0 = 80, cw = W - 2 * x0
  const cv = document.createElement('canvas')
  cv.width = W
  cv.height = H
  const ctx = cv.getContext('2d')!

  ctx.fillStyle = C.night
  ctx.fillRect(0, 0, W, H)
  // a few fixed stars, like the night sky on screen
  for (let i = 0; i < 70; i++) {
    ctx.globalAlpha = 0.25 + ((i * 37) % 60) / 100
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.arc((i * 431) % W, (i * 977) % H, 1.5 + (i % 3), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1

  const all: [string, string][] = [['Passageiro', 'Você'], ...fields]
  const rows = Math.ceil(all.length / 2)
  const cardH = 120 + 200 + rows * 120 + 40 + 190
  const y0 = Math.max(300, (H - cardH) / 2)

  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'alphabetic'
  ctx.font = `700 64px ${DISPLAY}`
  ctx.fillText(`Meu ano letivo ${year}`, x0, y0 - 70)

  // card
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x0, y0, cw, cardH, 40)
  ctx.fillStyle = '#fff'
  ctx.fill()
  ctx.clip()
  ctx.fillStyle = C.navy
  ctx.fillRect(x0, y0, cw, 120)
  ctx.restore()

  const logoImg = logo ? await svgImage(logo) : null
  if (logoImg) ctx.drawImage(logoImg, x0 + 40, y0 + 30, 60, 60)
  ctx.fillStyle = '#fff'
  ctx.font = `600 40px ${DISPLAY}`
  ctx.fillText('Lernpilot', x0 + (logoImg ? 116 : 40), y0 + 74)
  ctx.fillStyle = C.blue
  ctx.font = `400 30px ${SANS}`
  ctx.textAlign = 'right'
  ctx.fillText(`Cartão de embarque ${year}`, x0 + cw - 40, y0 + 72)

  // FEV → DEZ
  let y = y0 + 120 + 130
  ctx.fillStyle = C.night
  ctx.font = `700 110px ${DISPLAY}`
  ctx.fillText('DEZ', x0 + cw - 50, y)
  ctx.textAlign = 'left'
  ctx.fillText('FEV', x0 + 50, y)
  ctx.fillStyle = C.mute
  ctx.font = `400 30px ${SANS}`
  ctx.fillText('1º dia de aula', x0 + 50, y + 46)
  ctx.textAlign = 'right'
  ctx.fillText('Férias', x0 + cw - 50, y + 46)
  ctx.textAlign = 'left'
  ctx.strokeStyle = C.flame
  ctx.lineWidth = 5
  ctx.setLineDash([12, 12])
  ctx.beginPath()
  ctx.moveTo(x0 + 330, y - 40)
  ctx.lineTo(x0 + 540, y - 40)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = C.flame
  ctx.beginPath()
  ctx.moveTo(x0 + 545, y - 62)
  ctx.lineTo(x0 + 590, y - 40)
  ctx.lineTo(x0 + 545, y - 18)
  ctx.lineTo(x0 + 556, y - 40)
  ctx.closePath()
  ctx.fill()

  // fields, two columns
  y = y0 + 120 + 200 + 50
  const colW = (cw - 100 - 40) / 2
  all.forEach(([k, v], i) => {
    const x = x0 + 50 + (i % 2) * (colW + 40)
    const ry = y + Math.floor(i / 2) * 120
    ctx.fillStyle = C.mute
    ctx.font = `400 30px ${SANS}`
    ctx.fillText(k, x, ry)
    ctx.fillStyle = C.night
    fit(ctx, v, 600, 46, DISPLAY, colW)
    ctx.fillText(v, x, ry + 54)
  })

  // perforation
  y = y0 + 120 + 200 + rows * 120 + 40
  ctx.strokeStyle = C.line
  ctx.lineWidth = 4
  ctx.setLineDash([14, 12])
  ctx.beginPath()
  ctx.moveTo(x0 + 40, y)
  ctx.lineTo(x0 + cw - 40, y)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = C.night
  for (const cx of [x0, x0 + cw]) {
    ctx.beginPath()
    ctx.arc(cx, y, 30, 0, Math.PI * 2)
    ctx.fill()
  }

  // pilot badge + barcode
  ctx.fillStyle = C.mute
  ctx.font = `400 30px ${SANS}`
  ctx.fillText('Brevê', x0 + 50, y + 75)
  ctx.fillStyle = C.flameDark
  fit(ctx, badge, 700, 56, DISPLAY, 520)
  ctx.fillText(badge, x0 + 50, y + 140)
  const code = bars(fields.join())
  let bx = x0 + cw - 50 - code.reduce((t, w) => t + w * 2.5 + 3.75, 0)
  code.forEach((w, i) => {
    if (i % 2 === 0) {
      ctx.fillStyle = C.night
      ctx.fillRect(bx, y + 55, w * 2.5, 100)
    }
    bx += w * 2.5 + 3.75
  })

  ctx.fillStyle = 'rgba(255,255,255,.6)'
  ctx.font = `400 30px ${SANS}`
  ctx.fillText('Feito no Lernpilot', x0, y0 + cardH + 90)

  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png'))
}
