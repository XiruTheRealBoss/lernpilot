// Código das três páginas desta pasta (celular.html, computador.html e reconhecer.html). Ver o começo do base.css.
{
'use strict'
const parado = matchMedia('(prefers-reduced-motion: reduce)').matches

// ---------- aparência: clara (padrão) ou escura ----------
// A pessoa escolhe em Configurações (a engrenagem na barra de cima). A escolha fica guardada neste navegador;
// onde não dá para guardar, vale só para a visita. A página nunca fica escura sozinha.
const TEMA_CHAVE = 'lp-tema'
let tema = 'claro'
try { if (localStorage.getItem(TEMA_CHAVE) === 'escuro') tema = 'escuro' } catch { /* sem armazenamento */ }
function aplicarTema(novo, guardar = false) {
  tema = novo === 'escuro' ? 'escuro' : 'claro'
  document.documentElement.classList.toggle('escuro', tema === 'escuro')
  // diz ao navegador qual é a aparência, para ele não escurecer a página clara por conta própria
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', tema === 'escuro' ? 'dark' : 'only light')
  if (guardar) { try { localStorage.setItem(TEMA_CHAVE, tema) } catch { /* sem armazenamento */ } }
}
aplicarTema(tema)
const $ = (s, el = document) => el.querySelector(s)
const $$ = (s, el = document) => [...el.querySelectorAll(s)]
const fmt = (n, c = 2) => n.toFixed(c).replace('.', ',')
const lerNota = (t) => {
  const s = String(t).trim().replace(',', '.')
  if (s === '') return null
  if (!/^\d{1,2}(\.\d{1,4})?$/.test(s)) return NaN
  const n = Number(s)
  return n >= 0 && n <= 10 ? n : NaN
}

// ícones de verdade, todos no mesmo traço (nada de ≈, ⓘ ou setas de texto)
const ICONES = {
  calc: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  baixo: '<path d="M6 9l6 6 6-6"/>',
  frente: '<path d="M9 6l6 6-6 6"/>',
  fechar: '<path d="M6 6l12 12M18 6L6 18"/>',
  sobe: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  desce: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  ok: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  nao: '<circle cx="12" cy="12" r="9"/><path d="M8.5 8.5l7 7"/>',
  config: '<path d="M10.58 5.86L10.80 2.88L13.20 2.88L13.42 5.86A6.3 6.3 0 0 1 15.34 6.66L17.60 4.70L19.30 6.40L17.34 8.66A6.3 6.3 0 0 1 18.14 10.58L21.12 10.80L21.12 13.20L18.14 13.42A6.3 6.3 0 0 1 17.34 15.34L19.30 17.60L17.60 19.30L15.34 17.34A6.3 6.3 0 0 1 13.42 18.14L13.20 21.12L10.80 21.12L10.58 18.14A6.3 6.3 0 0 1 8.66 17.34L6.40 19.30L4.70 17.60L6.66 15.34A6.3 6.3 0 0 1 5.86 13.42L2.88 13.20L2.88 10.80L5.86 10.58A6.3 6.3 0 0 1 6.66 8.66L4.70 6.40L6.40 4.70L8.66 6.66A6.3 6.3 0 0 1 10.58 5.86z"/><circle cx="12" cy="12" r="2.7"/>',
  sol: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.4 5.4L7 7M17 17l1.6 1.6M5.4 18.6L7 17M17 7l1.6-1.6"/>',
  lua: '<path d="M20.2 14.3A8.3 8.3 0 0 1 9.7 3.8a8.3 8.3 0 1 0 10.5 10.5z"/>',
  pessoa: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
  inicio: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>',
  licoes: '<path d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>',
  provas: '<path d="M7 3h7l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5M9.5 13h5M9.5 17h5"/>',
  notas: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
  avisos: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2 7 2 7H4s2-1 2-7zM10 20a2 2 0 0 0 4 0"/>',
}
const ic = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONES[n]}</svg>`
const STAR = '<svg class="i i-s estrela" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.75 5.6 6.15.9-4.45 4.33 1.05 6.12L12 16.87l-5.5 2.88 1.05-6.12L3.1 9.3l6.15-.9z"/></svg>'

let nLogo = 0
const logo = () => { const k = ++nLogo; return `<span class="logo" aria-hidden="true"><svg viewBox="0 0 32 32"><g transform="translate(4.5 4.2) scale(.72)" color="#fff"><mask id="la${k}" maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32"><rect width="32" height="32" fill="#fff"/><path d="M16 10C17.6 13.8 17.6 16.4 16 17.6C14.4 16.4 14.4 13.8 16 10zM16 25.2C17.6 21.4 17.6 18.8 16 17.6C14.4 18.8 14.4 21.4 16 25.2z" transform="rotate(60 16 17.6)" fill="#000" stroke="#000" stroke-width="2.2"/><circle cx="16" cy="17.6" r="2.6" fill="#000"/></mask><mask id="lb${k}" maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32"><rect width="32" height="32" fill="#fff"/><circle cx="16" cy="17.6" r="2.4" fill="#000"/></mask><g mask="url(#la${k})" fill="currentColor"><path d="M16 3.4l6.6 2.9L16 9.2 9.4 6.3z"/><path d="M12.9 7.8v3.6c1-.4 2-.6 3.1-.6s2.1.2 3.1.6V7.8L16 9.2z"/><rect x="1.5" y="16.45" width="9.3" height="2.3" rx="1.15"/><rect x="21.2" y="16.45" width="9.3" height="2.3" rx="1.15"/><circle cx="16" cy="17.6" r="4.8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M13.3 22l-1.5 3.6M18.7 22l1.5 3.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="11.5" cy="28" r="1.6"/><circle cx="20.5" cy="28" r="1.6"/></g><path d="M16 10C17.6 13.8 17.6 16.4 16 17.6C14.4 16.4 14.4 13.8 16 10zM16 25.2C17.6 21.4 17.6 18.8 16 17.6C14.4 18.8 14.4 21.4 16 25.2z" transform="rotate(60 16 17.6)" fill="currentColor" mask="url(#lb${k})"/><circle cx="16" cy="17.6" r="1.5" fill="currentColor"/><path d="M22.6 6.3v3.3" stroke="currentColor" stroke-width=".9" stroke-linecap="round"/></g></svg></span>` }
$('#logo-entrada').outerHTML = logo()

// ---------- dados fictícios (formato do Lyceum) ----------
const MAT2 = [
  { id: 'A', nome: 'Prova A', tipo: 'Provas', peso: 20, nota: 7.0 },
  { id: 'B', nome: 'Prova B', tipo: 'Provas', peso: 20, nota: 7.6 },
  { id: 'T1', nome: 'Trabalho 1', tipo: 'Trabalhos', peso: 20, nota: 7.0 },
  { id: 'C', nome: 'Prova C', tipo: 'Provas', peso: 30, nota: null, data: 'qui, 18/12' },
  { id: 'T2', nome: 'Trabalho 2', tipo: 'Trabalhos', peso: 10, nota: null, data: 'sáb, 20/12' },
]
const MAT1 = [
  { grupo: 'Diversificadas', peso: 30, itens: [['Lista de exercícios', 8.0], ['Seminário', 8.5]] },
  { grupo: 'Provas', peso: 50, itens: [['Prova 1', 7.5], ['Prova 2', 7.8]] },
  { grupo: 'Sonstige Mitarbeit', peso: 20, itens: [['Participação', 8.0]] },
]
const media1 = MAT1.reduce((s, g) => s + g.peso * g.itens.reduce((a, i) => a + i[1], 0) / g.itens.length, 0) / 100
const OUTRAS = [
  ['Alemão', [8.4, 'bom'], [8.1, 'bom'], [8.25, 'bom']],
  ['Artes', [9.0, 'bom'], [8.8, 'bom'], [8.9, 'bom']],
  ['Biologia', [6.8, 'ok'], [7.0, 'ok'], [6.9, 'ok']],
  ['Educação Física', [9.2, 'bom'], [7.6, 'pre:5,40'], [8.4, 'ok']],
  ['Filosofia', [7.5, 'ok'], [7.2, 'ok'], [7.35, 'ok']],
  ['Física', [6.0, 'recd'], [5.6, 'pre:6,40'], [5.8, 'risco']],
  ['Geografia', [7.9, 'ok'], [8.3, 'bom'], [8.1, 'bom']],
  ['História', [8.0, 'bom'], [6.9, 'ok'], [7.45, 'ok']],
  ['Inglês', [9.4, 'bom'], [9.1, 'bom'], [9.25, 'bom']],
  ['Língua Portuguesa', [6.3, 'ok'], [5.8, 'pre:6,10'], [6.05, 'risco']],
  ['Química', [5.4, 'rec'], [6.2, 'ok'], [5.8, 'rec']],
  ['Sociologia', [7.1, 'ok'], [7.7, 'ok'], [7.4, 'ok']],
]
const selo = (s) => {
  if (s === 'bom') return `<span class="selo s-bom">${STAR} bom desempenho</span>`
  if (s === 'ok') return '<span class="selo s-ok">aprovado</span>'
  if (s === 'rec') return '<span class="selo s-rec">recuperação</span>'
  if (s === 'recd') return '<span class="selo s-recd">recuperado</span>'
  if (s === 'risco') return '<span class="selo s-risco">não garantido</span>'
  return `<span class="selo s-pre">precisa ${s.slice(4)}</span>`
}
const situ = (m) => m >= 8 ? 'bom' : m >= 6 ? 'ok' : 'rec'

// ---------- estado ----------
const E = { modo: 'cel', ala: 'notas', aba: 'boletim', per: 's2', sim: { C: '8', T2: '' }, alvo: 'C', meta: 'bom', outra: '7', materia: -1, gMat: -1, gPonto: 7, aberto: false, todas: false }
const ALAS = [['inicio', 'Início'], ['licoes', 'Lições'], ['provas', 'Provas'], ['notas', 'Notas'], ['avisos', 'Avisos']]
const PERS = [['s1', '1º semestre'], ['s2', '2º semestre'], ['ano', 'Ano']]

// ---------- contas (só para a demonstração; no app quem calcula é a engine do JP) ----------
function contas() {
  let S = 0, W = 0, Ss = 0, Ws = 0
  for (const a of MAT2) {
    const v = a.nota ?? lerNota(E.sim[a.id] ?? '')
    if (a.nota != null) { S += a.peso * a.nota; W += a.peso }
    if (v != null && !Number.isNaN(v)) { Ss += a.peso * v; Ws += a.peso }
  }
  return { atual: S / W, pctAtual: W, simul: Ss / Ws, pctSimul: Ws }
}
const metaValor = () => E.meta === 'bom' ? 8 : E.meta === 'passar' ? 6 : lerNota(E.outra)
function quantoPreciso() {
  const T = metaValor()
  const nomeMeta = E.meta === 'bom' ? 'o bom desempenho' : E.meta === 'passar' ? 'passar' : `média ${T != null && !Number.isNaN(T) ? fmt(T, 1) : '?'}`
  if (T == null || Number.isNaN(T)) return { cls: 'bad', num: ic('nao') + 'Meta inválida', txt: 'Digite uma meta entre 0 e 10.' }
  const alvo = MAT2.find((a) => a.id === E.alvo)
  let S = 0, W = 0; const faltando = []
  for (const a of MAT2) {
    if (a.id === alvo.id) continue
    const v = a.nota ?? lerNota(E.sim[a.id] ?? '')
    if (v != null && !Number.isNaN(v)) { S += a.peso * v; W += a.peso } else if (a.nota == null) faltando.push(a.nome)
  }
  const x = (T * (W + alvo.peso) - S) / alvo.peso
  const obs = faltando.length ? `Sem contar ${faltando.join(', ')}.` : ''
  if (x <= 0) return { cls: 'ok', num: ic('ok') + 'Garantido', txt: `Qualquer nota na ${alvo.nome} serve para ${nomeMeta}.`, obs }
  if (x > 10) {
    const max = (S + 10 * alvo.peso) / (W + alvo.peso)
    return { cls: 'bad', num: ic('nao') + 'Não dá', txt: `Tirando 10 na ${alvo.nome}, a média vai até ${fmt(max)}.`, obs }
  }
  return { cls: '', num: fmt(Math.ceil(x * 100 - 1e-9) / 100), txt: `na ${alvo.nome} para ${nomeMeta}`, obs }
}
function precisaPara(T) {
  const alvo = MAT2.find((a) => a.id === 'C')
  let S = 0, W = 0
  for (const a of MAT2) if (a.nota != null) { S += a.peso * a.nota; W += a.peso }
  const x = (T * (W + alvo.peso) - S) / alvo.peso
  return x <= 0 ? 'garantido' : x > 10 ? 'não dá' : fmt(Math.ceil(x * 100 - 1e-9) / 100)
}

// ---------- montagem ----------
const raiz = $('#raiz')
function montarApp() {
  nLogo = 1
  raiz.innerHTML = `
  <div class="palco">
    <div class="app ${E.modo} play" id="app">
      <div class="appbar" data-in><button type="button" class="marca" id="ir-comeco" aria-label="Lernpilot: voltar ao começo">${logo()}Lernpilot</button><span class="appbar-dir"><button type="button" class="engrenagem" id="config-abrir" aria-label="Configurações" title="Configurações" aria-haspopup="dialog" aria-expanded="false">${ic('config')}</button>${ic('pessoa')}</span></div>
      <div class="demo" data-in>Demonstração · dados fictícios · <u>Sair</u></div>
      ${E.modo === 'desk' ? `<div class="alas-wrap" data-in>${alasHtml()}</div>` : ''}
      <div class="miolo"><div class="troca" id="troca"></div>${modeloHtml()}</div>
      ${E.modo === 'cel' ? `<div class="barra-baixo" data-in>${alasHtml()}</div>` : ''}
    </div>
  </div>
  <div class="config-fundo" id="config-fundo"></div>
  <div class="config ${E.modo}" id="config" role="dialog" aria-modal="true" aria-labelledby="config-t" aria-hidden="true" inert>
    ${E.modo === 'cel' ? '<div class="pega" aria-hidden="true"></div>' : ''}
    <header><h3 id="config-t">Configurações</h3><button type="button" id="config-x" aria-label="Fechar">${ic('fechar')}</button></header>
    <div class="config-corpo">
      <div class="config-item"><strong id="config-ap">Aparência</strong>
        <div class="seg-tema" role="group" aria-labelledby="config-ap">
          <button type="button" data-tema="claro" aria-pressed="${tema === 'claro'}">${ic('sol')}Clara</button>
          <button type="button" data-tema="escuro" aria-pressed="${tema === 'escuro'}">${ic('lua')}Escura</button>
        </div>
      </div>
    </div>
  </div>
  ${E.modo === 'cel' ? `<div class="folha-fundo" id="folha-fundo"></div>
  <div class="folha" id="folha" role="dialog" aria-modal="true" aria-labelledby="folha-t" aria-hidden="true">
    <div class="pega" aria-hidden="true"></div>
    <header id="folha-cab"><h3 id="folha-t">Todas as matérias</h3><button type="button" id="folha-x" aria-label="Fechar">${ic('fechar')}</button></header>
    <div class="rolar" id="folha-lista"></div>
  </div>` : ''}`
  const v = vista(); v.classList.remove('entra'); $('#troca').append(v)
  ligarVista(v)
  const partes = [...$$('#app > [data-in]').slice(0, 3), ...$$('[data-in]', $('#troca')), ...$$('#app > [data-in]').slice(3)]
  partes.forEach((p, i) => p.style.setProperty('--d', 80 + i * 70 + 'ms'))
  posicionarMarcas(false)
  $$('.alas button').forEach((b) => b.addEventListener('click', () => irAla(b.dataset.ala)))
  ligarFolha(); ligarSwipe(); ligarConfig()
  $('#ir-comeco').addEventListener('click', mostrarComeco)
  setTimeout(() => { $('#app')?.classList.remove('play'); reguaVista = false; atualizarSim(false, true); esperarRegua() }, parado ? 0 : 80 + partes.length * 70 + 300)
}
const alasHtml = () => `<nav class="alas" aria-label="School Hub"><span class="ind"></span>${ALAS.map(([id, t]) => `<button type="button" data-ala="${id}" ${E.ala === id ? 'aria-current="page"' : ''}>${E.modo === 'cel' ? ic(id) : ''}<span>${t}</span></button>`).join('')}</nav>`

function vista() {
  const v = document.createElement('div')
  v.className = 'vista entra'
  if (E.ala === 'notas') v.innerHTML = notasHtml()
  else if (E.ala === 'provas') v.innerHTML = provasHtml()
  else v.innerHTML = `<div class="card vazio" data-in><h3>${ALAS.find((a) => a[0] === E.ala)[1]}</h3><p>Continua como já é no School Hub.</p></div>`
  ;[...v.children].forEach((c, i) => c.style.setProperty('--i', Math.min(i, 4)))
  return v
}

// nome e média de cada matéria no período escolhido (Matemática primeiro): é a lista do seletor de matéria
function mediasDoPeriodo() {
  const c = contas(), k = { s1: 1, s2: 2, ano: 3 }[E.per]
  return [['Matemática', { s1: media1, s2: c.atual, ano: (media1 + c.atual) / 2 }[E.per]], ...OUTRAS.map((m) => [m[0], m[k][0]])]
}

function controlesHtml() {
  return `<div class="controles" data-in>
    <div class="seg abas" role="tablist" aria-label="Notas"><span class="ind"></span>
      <button type="button" role="tab" data-aba="boletim" aria-selected="${E.aba === 'boletim'}">Boletim</button>
      <button type="button" role="tab" data-aba="estat" aria-selected="${E.aba === 'estat'}">Estatísticas</button>
    </div>
    ${E.aba === 'boletim' ? `<div class="seg per" role="group" aria-label="Período"><span class="ind"></span>${PERS.map(([id, t]) => `<button type="button" data-per="${id}" aria-pressed="${E.per === id}" aria-label="${t}">${E.modo === 'cel' ? t.replace('semestre', 'sem.') : t}</button>`).join('')}</div>
    <label class="materia">Matéria<select id="materia">${mediasDoPeriodo().map(([n, v], i) => `<option value="${i - 1}" ${E.materia === i - 1 ? 'selected' : ''}>${n} · ${fmt(v)}</option>`).join('')}</select></label>` : ''}
  </div>`
}

const listaMaterias = () => OUTRAS.map((m, i) => {
  const [v, s] = m[{ s1: 1, s2: 2, ano: 3 }[E.per]]
  return `<div class="mat" style="--i:${i}"><span class="nome">${m[0]}</span><span class="dir">${selo(s)}<span class="val">${fmt(v)}</span></span></div>`
}).join('')

// ---------- gráfico mês a mês ----------
// Uma linha por matéria (ou a média de todas). Cada bolinha é um mês; tocar nela mostra a avaliação daquele mês
// e quanto a média mudou. Os meses são inventados, mas terminam nas médias do Boletim (junho = 1º sem., novembro = 2º).
const MESES = ['mar', 'abr', 'mai', 'jun', 'ago', 'set', 'out', 'nov']
function serieDe(k) { // k: 0 = Matemática, 1.. = OUTRAS
  if (k === 0) {
    const ev = [['Lista de exercícios', 8.0, 8.0], ['Prova 1', 7.5, 7.75], ['Seminário', 8.5, 8.0], ['Prova 2', 7.8, media1],
      ['Prova A', 7.0, 7.0], ['Prova B', 7.6, 7.3], ['Trabalho 1', 7.0, 7.2], [null, null, 7.2]]
    return ev.map(([av, nota, media]) => ({ av, nota, media }))
  }
  const m = OUTRAS[k - 1], s1 = m[1][0], s2 = m[2][0], jeito = (k * 7) % 3
  const desvios = [[-0.5, -0.1, 0.3, 0], [0.4, 0.1, -0.2, 0], [-0.2, 0.3, -0.3, 0]][jeito]
  const nomes = ['Prova 1', 'Trabalho 1', 'Prova 2', 'Prova 3', 'Prova A', 'Trabalho 2', 'Prova B', 'Prova C']
  const medias = [...desvios.map((d) => s1 + d), ...[...desvios].reverse().map((d, i) => s2 + (i === 3 ? 0 : -desvios[2 - i]))]
  return medias.map((media, i) => {
    const antes = i % 4 === 0 ? media : medias[i - 1]
    return { av: nomes[i], nota: Math.max(0, Math.min(10, Math.round((media + (media - antes) * 2.5) * 10) / 10)), media }
  })
}
function serieGeral() {
  const todas = Array.from({ length: OUTRAS.length + 1 }, (_, k) => serieDe(k))
  return MESES.map((_, i) => ({ av: null, nota: null, media: todas.reduce((s, x) => s + x[i].media, 0) / todas.length }))
}
function desenharGrafico() {
  const corpo = $('.vista:not(.sai) #graf-corpo'); if (!corpo) return
  const serie = E.gMat < 0 ? serieGeral() : serieDe(E.gMat)
  const px = (i) => (i / (MESES.length - 1)) * 100, py = (v) => ((10 - v) / 5) * 100 // escala de 5 a 10
  const caminho = serie.map((p, i) => `${i ? 'L' : 'M'}${px(i).toFixed(2)} ${py(p.media).toFixed(2)}`).join('')
  corpo.innerHTML = `<div class="grafico">
      <div class="g-area">
        <span class="g-marca" style="top:${py(6)}%"><i>6</i></span><span class="g-marca ouro" style="top:${py(8)}%"><i>8 ${STAR}</i></span>
        <div class="g-tela"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${caminho}"/></svg>
          ${serie.map((p, i) => `<button type="button" class="g-ponto" data-ponto="${i}" style="left:${px(i)}%;top:${py(p.media)}%;--i:${i}" aria-pressed="${i === E.gPonto}" aria-label="${MESES[i]}: média ${fmt(p.media)}"></button>`).join('')}</div>
      </div>
      <div class="g-meses" aria-hidden="true">${MESES.map((m) => `<span>${m}</span>`).join('')}</div>
      <div class="g-detalhe" id="graf-detalhe" aria-live="polite"></div>
    </div>`
  const detalhe = () => {
    const p = serie[E.gPonto], ant = E.gPonto % 4 === 0 ? null : serie[E.gPonto - 1], d = ant ? p.media - ant.media : 0
    const mud = !ant || Math.abs(d) < 0.005 ? '' : `<span class="delta ${d > 0 ? 'up' : 'down'}">${ic(d > 0 ? 'sobe' : 'desce', 'i-s')}${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}</span>`
    $('#graf-detalhe', corpo).innerHTML = `<span class="g-mes">${MESES[E.gPonto]}</span><span class="g-media"><b>${fmt(p.media)}</b> ${mud}</span>`
      + `<span class="sub">${p.av ? `${p.av}: nota ${fmt(p.nota, 1)}` : E.gMat < 0 ? 'Média de todas as matérias' : 'Sem nota nova neste mês'}</span>`
    $$('.g-ponto', corpo).forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.ponto) === E.gPonto))
  }
  $$('.g-ponto', corpo).forEach((b) => b.addEventListener('click', () => { E.gPonto = Number(b.dataset.ponto); detalhe() }))
  detalhe()
}

// Estatísticas: um exemplo com as mesmas notas fictícias do Boletim (ano inteiro, todas as matérias).
// Três blocos: o número geral, a média de cada matéria contra as marcas do 6 e do 8, e o que mudou entre os semestres.
function estatHtml() {
  const c = contas()
  const todas = [{ nome: 'Matemática', s1: media1, s2: c.atual, ano: (media1 + c.atual) / 2 },
    ...OUTRAS.map((m) => ({ nome: m[0], s1: m[1][0], s2: m[2][0], ano: m[3][0] }))]
  const geral = todas.reduce((s, m) => s + m.ano, 0) / todas.length
  const bons = todas.filter((m) => m.ano >= 8).length, baixas = todas.filter((m) => m.ano < 6).length
  const ordem = [...todas].sort((a, b) => b.ano - a.ano)
  const mud = todas.map((m) => ({ nome: m.nome, d: m.s2 - m.s1 })).sort((a, b) => b.d - a.d)
  const sobem = mud.filter((m) => m.d > 0.005).slice(0, 3), descem = mud.filter((m) => m.d < -0.005).slice(-3).reverse()
  const delta = (d) => `<span class="delta ${d > 0 ? 'up' : 'down'}">${ic(d > 0 ? 'sobe' : 'desce', 'i-s')}${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}</span>`
  const lista = (ms) => ms.map((m) => `<div class="linha"><span>${m.nome}</span>${delta(m.d)}</div>`).join('')
  return `<div class="grid" data-in>
    <div class="col">
      <div class="card"><div class="sub">Média geral do ano</div><div class="num-g">${fmt(geral)}</div>
        <div class="fatos"><span><b>${bons}</b> com bom desempenho ${STAR}</span><span><b>${baixas}</b> abaixo de 6</span></div></div>
      <div class="card" id="graf"><div class="cab"><h3>Mês a mês</h3>
        <select id="graf-mat" aria-label="Matéria do gráfico">${['Todas as matérias', 'Matemática', ...OUTRAS.map((m) => m[0])].map((n, i) => `<option value="${i - 1}" ${E.gMat === i - 1 ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div id="graf-corpo"></div></div>
      <div class="card"><h3>Do 1º para o 2º semestre</h3>
        <div class="mud"><div><div class="grupo">Subiram</div>${lista(sobem)}</div><div><div class="grupo">Desceram</div>${lista(descem)}</div></div></div>
    </div>
    <div class="col"><div class="card"><h3>Média por matéria</h3>
      <ul class="barras">${ordem.map((m, i) => `<li style="--i:${i}"><span class="nome">${m.nome}</span><span class="val">${fmt(m.ano)}</span><span class="trilho-b" aria-hidden="true"><span class="barra" style="width:${m.ano * 10}%"></span></span></li>`).join('')}</ul>
      <div class="escala" aria-hidden="true"><span style="left:60%">6</span><span class="ouro" style="left:80%">8 ${STAR}</span></div></div></div>
  </div>`
}

function notasHtml() {
  if (E.aba === 'estat') return controlesHtml() + estatHtml()
  let esquerda = '', direita = ''
  if (E.per === 's2') {
    const c = contas()
    esquerda = `<div class="card" data-in><div class="cab"><h3>Matemática</h3>${selo('pre:' + precisaPara(6))}</div>
      <div class="media-real"><b>${fmt(c.atual)}</b><span class="sub">média provisória · ${c.pctAtual}% das notas</span></div>
      ${MAT2.map((a) => `<div class="linha"><span>${a.nome} <small>· ${a.nota == null ? a.data : a.peso + '%'}</small></span><span class="${a.nota == null ? 'pend-r' : ''}">${a.nota == null ? '—' : fmt(a.nota, 1)}</span></div>`).join('')}
    </div>`
    direita = simHtml()
  } else if (E.per === 's1') {
    esquerda = `<div class="card" data-in><div class="cab"><h3>Matemática</h3>${selo(situ(media1))}</div>
      <div class="media-real"><b>${fmt(media1)}</b><span class="sub">final · semestre fechado</span></div>
      ${MAT1.map((g) => `<div class="grupo">${g.grupo} · ${g.peso}%</div>${g.itens.map((i) => `<div class="linha"><span>${i[0]}</span><span>${fmt(i[1], 1)}</span></div>`).join('')}`).join('')}
    </div>`
    direita = `<div class="card" data-in><h3 style="font-size:16px">Nada para simular</h3><p class="sub" style="margin:6px 0 0">O 1º semestre já fechou.</p></div>`
  } else {
    const c = contas()
    const ano = (media1 + c.atual) / 2
    const precisa = Math.ceil((8 * 2 - media1) * 100 - 1e-9) / 100
    esquerda = `<div class="card" data-in><div class="cab"><h3>Matemática</h3>${selo('risco')}</div>
      <div class="tri"><div><div class="t">1º sem.</div><div class="v">${fmt(media1)}</div></div><div><div class="t">2º sem.</div><div class="v">${fmt(c.atual)}</div></div><div class="ano"><div class="t">Ano</div><div class="v">${fmt(ano)}</div></div></div>
      <p class="sub" style="margin:12px 0 0">O 2º semestre ainda é provisório.</p>
    </div>`
    direita = `<div class="card meta-ano" data-in><div class="sub">Para fechar o ano com 8,0 ${STAR}, o 2º semestre precisa de</div><div class="num">${fmt(precisa)}</div><button class="ir" type="button" data-ir="s2" style="margin-top:12px">Simular o 2º semestre</button></div>`
  }
  if (E.materia >= 0) {
    const m = OUTRAS[E.materia]; const [v, st] = m[{ s1: 1, s2: 2, ano: 3 }[E.per]]
    const rot = { s1: 'final · semestre fechado', s2: 'média provisória', ano: 'média do ano · 2º ainda provisório' }[E.per]
    esquerda = `<div class="card" data-in><div class="cab"><h3>${m[0]}</h3>${selo(st)}</div>
      <div class="media-real"><b>${fmt(v)}</b><span class="sub">${rot}</span></div></div>`
    direita = `<div class="card" data-in><h3 style="font-size:16px">Nada para simular</h3><p class="sub" style="margin:6px 0 0">Só Matemática neste rascunho.</p></div>`
  }
  return controlesHtml() + `<div class="grid" data-in><div class="col">${esquerda}</div><div class="col">${direita}</div></div>`
}

function simHtml() {
  const pend = MAT2.filter((a) => a.nota == null)
  return `<div class="sim" id="sim" data-aberto="${E.aberto}">
    <button class="sim-topo" type="button" aria-expanded="${E.aberto}" id="sim-topo"><span class="ic">${ic('calc')}</span><strong>Simular notas</strong>${ic('baixo', 'seta')}</button>
    <div class="sim-corpo"><div>
      <div class="aviso" role="note">${ic('info')}<span>Simulação não oficial. Nada é salvo.</span></div>
      <div class="bloco"><div class="medias" aria-live="polite">
        <div class="media atual"><div class="t">Média atual</div><div class="v" id="m-atual">—</div><div class="d" id="m-atual-d"></div></div>
        <div class="media simul"><div class="t">Média simulada</div><div class="v" id="m-simul">—</div><div class="d" id="m-simul-d"></div></div>
      </div>
      <div class="regua" id="regua"><div class="trilho"><span class="enchido" id="enchido"></span><span class="pino atual" id="p-atual" style="left:0"></span><span class="pino simul" id="p-simul" style="left:0"></span><span class="marco" style="left:60%"><i></i>6</span><span class="marco ouro" id="marco8" style="left:80%"><i></i>8 ${STAR}</span></div><p class="falta" id="falta"></p></div></div>
      <div class="bloco"><div class="bloco-cab"><h4>Avaliações pendentes</h4><button type="button" class="limpar" id="limpar">Limpar</button></div>
        ${pend.map((a) => `<div class="pend"><span>${a.nome}<small>${a.peso}% · ${a.data}</small></span><input class="campo" inputmode="decimal" enterkeyhint="done" data-sim="${a.id}" value="${E.sim[a.id]}" placeholder="—" aria-label="Nota simulada: ${a.nome}"><button type="button" class="alvo" data-alvo="${a.id}" aria-pressed="${E.alvo === a.id}" aria-label="Usar ${a.nome} como alvo">alvo</button><p class="erro" id="erro-${a.id}" hidden>Digite uma nota de 0 a 10.</p></div>`).join('')}
      </div>
      <div class="bloco"><h4 style="margin-bottom:8px">Quanto preciso?</h4>
        <div class="metas" role="group" aria-label="Meta">
          <button type="button" class="mchip" data-meta="bom" aria-pressed="${E.meta === 'bom'}">${STAR} Bom desempenho · 8,0</button>
          <button type="button" class="mchip" data-meta="passar" aria-pressed="${E.meta === 'passar'}">Passar · 6,0</button>
          <button type="button" class="mchip" data-meta="outra" aria-pressed="${E.meta === 'outra'}">Outra</button>
          <input class="campo meta-outra" inputmode="decimal" id="outra" value="${E.outra}" aria-label="Outra meta" ${E.meta === 'outra' ? '' : 'hidden'}>
        </div>
        <div class="resposta" id="resposta" aria-live="polite"></div>
      </div>
    </div></div>
  </div>`
}

function provasHtml() {
  const outras = [
    ['Física', 'Prova 3', 'sex, 19/12', 'não dá', '6,40'],
    ['Língua Portuguesa', 'Prova 2', 'seg, 22/12', '9,30', '6,10'],
  ]
  const bloco = (t8, t6) => `<div class="precisa"><div class="bom"><div class="t">Para 8,0 ${STAR}</div><div class="v">${t8}</div></div><div><div class="t">Para passar</div><div class="v">${t6}</div></div></div>`
  return `<h2 data-in style="font-size:20px">Próximas provas</h2><div class="provas" data-in>
    <div class="card prova"><div class="cab"><h3>Matemática · Prova C</h3><span class="data">qui, 18/12</span></div>${bloco(precisaPara(8), precisaPara(6))}
      <button class="ir" type="button" data-ir="sim">Simular essa nota</button></div>
    ${outras.map((p) => `<div class="card prova"><div class="cab"><h3>${p[0]} · ${p[1]}</h3><span class="data">${p[2]}</span></div>${bloco(p[3], p[4])}</div>`).join('')}
  </div>`
}

// ---------- interação ----------
function mudarPeriodo(id) {
  if (E.per === id) return
  const ordem = PERS.map((p) => p[0]); const d = ordem.indexOf(id) > ordem.indexOf(E.per) ? 1 : -1
  E.per = id; trocar(d)
}
function ligarVista(v) {
  $$('[data-aba]', v).forEach((b) => b.addEventListener('click', () => { if (E.aba !== b.dataset.aba) { const d = b.dataset.aba === 'estat' ? 1 : -1; E.aba = b.dataset.aba; trocar(d) } }))
  $$('[data-per]', v).forEach((b) => b.addEventListener('click', () => mudarPeriodo(b.dataset.per)))
  $$('[data-ir]', v).forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.ir === 's2') { E.aberto = true; mudarPeriodo('s2') }
    else { E.aba = 'boletim'; E.per = 's2'; E.materia = -1; E.alvo = 'C'; E.aberto = true; irAla('notas', true) }
  }))
  const gm = $('#graf-mat', v)
  if (gm) { gm.addEventListener('change', () => { E.gMat = Number(gm.value); desenharGrafico() }); desenharGrafico() }
  const mat = $('#materia', v)
  if (mat) mat.addEventListener('change', () => { E.materia = Number(mat.value); trocar(1); $('.vista:not(.sai) #materia')?.focus() })
  const mais = $('#mais', v)
  if (mais && E.modo === 'cel') mais.addEventListener('click', abrirFolha)
  else if (mais) mais.addEventListener('click', () => { E.todas = !E.todas; mais.setAttribute('aria-expanded', E.todas); $('#lista', v).classList.toggle('aberta', E.todas) })
  const sim = $('#sim', v)
  if (!sim) return
  $('#sim-topo', v).addEventListener('click', () => { E.aberto = !E.aberto; sim.dataset.aberto = E.aberto; $('#sim-topo', v).setAttribute('aria-expanded', E.aberto) })
  $$('[data-sim]', v).forEach((i) => i.addEventListener('input', () => { E.sim[i.dataset.sim] = i.value; atualizarSim() }))
  $$('[data-alvo]', v).forEach((b) => b.addEventListener('click', () => { E.alvo = b.dataset.alvo; $$('[data-alvo]', v).forEach((x) => x.setAttribute('aria-pressed', x === b)); atualizarSim() }))
  $$('[data-meta]', v).forEach((b) => b.addEventListener('click', () => {
    E.meta = b.dataset.meta; $$('[data-meta]', v).forEach((x) => x.setAttribute('aria-pressed', x === b))
    const o = $('#outra', v); o.hidden = E.meta !== 'outra'; if (E.meta === 'outra') { o.style.animation = 'none'; o.offsetWidth; o.style.animation = ''; o.focus() }
    atualizarSim()
  }))
  $('#outra', v).addEventListener('input', (e) => { E.outra = e.target.value; atualizarSim() })
  $('#limpar', v).addEventListener('click', () => { E.sim = { C: '', T2: '' }; $$('[data-sim]', v).forEach((i) => { i.value = '' }); atualizarSim() })
}

let ultimoSimul = null, noBom = null, contagem = 0
// primeira: a entrada (a régua enche e a média conta). instante: ao trocar de aba, período ou ala, os números
// já aparecem prontos, sem reanimar, para a troca não virar um monte de coisa se mexendo ao mesmo tempo.
function atualizarSim(primeira = false, instante = false) {
  if (!$('#sim')) return
  for (const a of MAT2.filter((x) => x.nota == null)) {
    const n = lerNota(E.sim[a.id]); const ruim = Number.isNaN(n)
    $(`[data-sim="${a.id}"]`).setAttribute('aria-invalid', ruim); $(`#erro-${a.id}`).hidden = !ruim
  }
  const c = contas()
  $('#m-atual').textContent = fmt(c.atual); $('#m-atual-d').textContent = `provisória · ${c.pctAtual}%`
  const dif = c.simul - c.atual
  const d = $('#m-simul-d')
  d.innerHTML = Math.abs(dif) < 0.005 ? 'igual à atual' : `<span class="delta ${dif > 0 ? 'up' : 'down'}">${ic(dif > 0 ? 'sobe' : 'desce', 'i-s')}${dif > 0 ? '+' : ''}${fmt(dif)}</span> · ${c.pctSimul}%${E.modo === 'cel' ? '' : ' das notas'}`
  if (instante) { contagem++; $('#m-simul').textContent = fmt(c.simul) }
  else contar($('#m-simul'), primeira ? c.atual : (ultimoSimul ?? c.simul), c.simul)
  ultimoSimul = c.simul
  // enquanto a régua ainda não apareceu na tela, ela fica vazia, esperando (ver esperarRegua)
  const regua = $('#regua'); const semMov = instante || !reguaVista; if (semMov) regua.classList.add('parada')
  const k = reguaVista ? 10 : 0
  $('#enchido').style.width = c.simul * k + '%'
  $('#p-atual').style.left = c.atual * k + '%'; $('#p-simul').style.left = c.simul * k + '%'
  if (semMov) { regua.offsetWidth; regua.classList.remove('parada') }
  const bom = c.simul >= 8
  const f = $('#falta'); f.classList.toggle('ok', bom)
  f.innerHTML = bom ? `${ic('ok', 'i-s')} Com essas notas, você fica no <b>bom desempenho</b> ${STAR}` : `Faltam <b>${fmt(8 - c.simul)}</b> para o <b>bom desempenho</b> ${STAR}`
  // pico: só no momento em que passa a chegar no 8
  if (bom && noBom === false && !parado) { const m = $('#marco8'); m.classList.remove('pico'); m.offsetWidth; m.classList.add('pico') }
  noBom = bom
  const r = quantoPreciso(); const el = $('#resposta')
  el.className = 'resposta ' + r.cls
  el.innerHTML = `<div class="num">${r.num}</div><div class="txt">${r.txt}</div>${r.obs ? `<div class="passo">${r.obs}</div>` : ''}`
}
// a régua enche só quando aparece na tela: no celular ela fica lá embaixo, e sem isso a animação
// acontecia antes de a pessoa rolar até ela. No computador ela já está à vista, então enche logo.
let reguaVista = true, obsRegua = null
function esperarRegua() {
  obsRegua?.disconnect()
  const r = $('.vista:not(.sai) #regua')
  if (!r) return
  if (parado || !('IntersectionObserver' in window)) { reguaVista = true; atualizarSim(false, true); return }
  obsRegua = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return
    obsRegua.disconnect(); reguaVista = true; atualizarSim(true)
  }, { threshold: 0.6 })
  obsRegua.observe(r)
}
function contar(el, de, ate) {
  const meu = ++contagem
  if (parado || Math.abs(ate - de) < 0.001) { el.textContent = fmt(ate); return }
  const t0 = performance.now(), dur = 380
  const passo = (t) => {
    if (meu !== contagem) return // dá para interromper no meio: a próxima digitação manda
    const u = Math.min(1, (t - t0) / dur); el.textContent = fmt(de + (ate - de) * (1 - (1 - u) ** 3))
    if (u < 1 && el.isConnected) requestAnimationFrame(passo)
  }
  requestAnimationFrame(passo)
}

function trocar(dir, rolar = false) {
  const troca = $('#troca'); if (!troca) return
  $$('.vista.sai', troca).forEach((x) => x.remove())
  const velho = $('.vista', troca)
  const h0 = troca.offsetHeight // se outra troca ainda estava no meio, parte da altura em que ela está
  const novo = vista(); novo.style.setProperty('--dx', dir)
  if (velho) {
    // controles que existem antes e depois não piscam
    if ($('.abas', velho) && $('.abas', novo)) { velho.classList.add('fixa'); novo.classList.add('fixa') }
    if ($('.per', velho) && $('.per', novo)) { velho.classList.add('fixaper'); novo.classList.add('fixaper') }
    velho.classList.add('sai'); setTimeout(() => velho.remove(), 200)
  }
  troca.append(novo); ligarVista(novo); ultimoSimul = null; noBom = null; atualizarSim(false, true); if (!reguaVista) esperarRegua()
  posicionarMarcas(true)
  // a altura vai da antiga para a nova aos poucos, em vez de pular
  clearTimeout(tAltura); troca.style.transition = 'none'; troca.style.height = ''
  const h1 = troca.offsetHeight
  let espera = 120
  if (!parado && Math.abs(h1 - h0) > 2) {
    troca.style.height = h0 + 'px'; troca.offsetHeight; troca.style.transition = ''; troca.style.height = h1 + 'px'
    tAltura = setTimeout(() => { troca.style.height = '' }, 500); espera = 480
  } else troca.style.transition = ''
  if (rolar) { const s = $('#sim'); if (s) setTimeout(() => s.scrollIntoView({ behavior: parado ? 'auto' : 'smooth', block: 'start' }), parado ? 0 : espera) }
}
let tAltura = 0
function irAla(id, rolar = false) {
  if (E.ala === id && !rolar) return
  const ordem = ALAS.map((a) => a[0]); const d = ordem.indexOf(id) >= ordem.indexOf(E.ala) ? 1 : -1
  E.ala = id
  $$('.alas button').forEach((b) => { if (b.dataset.ala === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current') })
  trocar(d, rolar)
  if (!rolar) scrollTo({ top: 0, behavior: parado ? 'auto' : 'smooth' })
}

// ---------- celular: deslizar troca o período ----------
function ligarSwipe() {
  const troca = $('#troca'); if (!troca || E.modo !== 'cel') return
  let x0 = null, y0 = 0
  troca.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' || e.target.closest('input,button,select')) return; x0 = e.clientX; y0 = e.clientY })
  troca.addEventListener('pointerup', (e) => {
    if (x0 == null) return
    const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null
    if (E.ala !== 'notas' || E.aba !== 'boletim' || Math.abs(dx) < 60 || Math.abs(dy) > 40) return
    const ordem = PERS.map((p) => p[0]); const i = ordem.indexOf(E.per) + (dx < 0 ? 1 : -1)
    if (ordem[i]) mudarPeriodo(ordem[i])
  })
  troca.addEventListener('pointercancel', () => { x0 = null })
}

// ---------- celular: folha que sobe de baixo e dá para arrastar para fechar ----------
function abrirFolha() {
  const f = $('#folha'); if (!f) return
  $('#folha-t').textContent = `Todas as matérias · ${PERS.find((p) => p[0] === E.per)[1]}`
  $('#folha-lista').innerHTML = listaMaterias()
  f.style.setProperty('--arrasto', '0px')
  f.classList.add('aberta'); f.setAttribute('aria-hidden', 'false'); $('#folha-fundo').classList.add('aberta')
  setTimeout(() => $('#folha-x').focus(), 50)
}
function fecharFolha() {
  const f = $('#folha'); if (!f) return
  f.classList.remove('aberta'); f.setAttribute('aria-hidden', 'true'); $('#folha-fundo').classList.remove('aberta')
  $('#mais')?.focus()
}
function ligarFolha() {
  const f = $('#folha'); if (!f) return
  $('#folha-x').addEventListener('click', fecharFolha)
  $('#folha-fundo').addEventListener('click', fecharFolha)
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && f.classList.contains('aberta')) fecharFolha() })
  const cab = $('#folha-cab'); let y0 = null
  cab.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; y0 = e.clientY; f.classList.add('arrastando'); cab.setPointerCapture(e.pointerId) })
  cab.addEventListener('pointermove', (e) => {
    if (y0 == null) return
    const dy = e.clientY - y0
    // para baixo acompanha o dedo; para cima estica pouco e resiste (efeito elástico)
    f.style.setProperty('--arrasto', (dy > 0 ? dy : -Math.sqrt(-dy) * 3) + 'px')
  })
  const soltar = (e) => {
    if (y0 == null) return
    const dy = e.clientY - y0; y0 = null; f.classList.remove('arrastando')
    if (dy > 110) fecharFolha(); else f.style.setProperty('--arrasto', '0px')
  }
  cab.addEventListener('pointerup', soltar); cab.addEventListener('pointercancel', soltar)
}

// ---------- vidro da barra de baixo ----------
// Refração nas bordas, como uma lente: um filtro SVG de deslocamento aplicado ao que passa por trás.
// Só o Chromium (Chrome, Samsung Internet, Edge) aceita filtro SVG no fundo; nos outros fica o vidro fosco do CSS.
const VIDRO = { forca: 22, borda: 18, fosco: 2.2, verde: 1.5, azul: 3 }
let vidroPode = null, vidroTam = ''
function ligarVidro() {
  const barra = $('.cel .barra-baixo .alas'); if (!barra) return
  if (vidroPode === null) {
    const ua = navigator.userAgent, t = document.createElement('div')
    t.style.backdropFilter = 'url(#x)'
    vidroPode = !(/AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg\//.test(ua)) && !/Firefox\//.test(ua) && t.style.backdropFilter !== ''
  }
  if (!vidroPode) return
  const w = barra.offsetWidth, h = barra.offsetHeight; if (!w || !h) return
  barra.classList.add('vidro')
  if (vidroTam === w + 'x' + h && $('#lp-vidro')) return
  vidroTam = w + 'x' + h
  // mapa: no centro fica neutro (nada se mexe); perto da borda empurra a imagem para dentro, como uma lente
  const r = h / 2, tela = document.createElement('canvas'); tela.width = w; tela.height = h
  const ctx = tela.getContext('2d'), img = ctx.createImageData(w, h), d = img.data
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const cx = Math.min(Math.max(x + 0.5, r), w - r), vx = x + 0.5 - cx, vy = y + 0.5 - r, dist = Math.hypot(vx, vy) || 1
    const k = Math.min(1, Math.max(0, 1 - (r - dist) / VIDRO.borda)), t = k * k * (3 - 2 * k), i = (y * w + x) * 4
    d[i] = 127.5 - (vx / dist) * t * 127.5; d[i + 1] = 127.5 - (vy / dist) * t * 127.5; d[i + 2] = 128; d[i + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  const canal = (n, extra, m) => `<feDisplacementMap in="SourceGraphic" in2="mapa" scale="${VIDRO.forca + extra}" xChannelSelector="R" yChannelSelector="G" result="d${n}"/><feColorMatrix in="d${n}" type="matrix" values="${m}" result="c${n}"/>`
  let svg = $('#lp-vidro-svg')
  if (!svg) { svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.id = 'lp-vidro-svg'; svg.setAttribute('aria-hidden', 'true'); svg.style.cssText = 'position:absolute;width:0;height:0;pointer-events:none'; document.body.appendChild(svg) }
  svg.innerHTML = `<defs><filter id="lp-vidro" color-interpolation-filters="sRGB" x="0%" y="0%" width="100%" height="100%">
    <feImage x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="mapa" href="${tela.toDataURL()}"/>
    ${canal(1, 0, '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0')}${canal(2, VIDRO.verde, '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0')}${canal(3, VIDRO.azul, '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0')}
    <feBlend in="c1" in2="c2" mode="screen" result="rg"/><feBlend in="rg" in2="c3" mode="screen" result="tudo"/><feGaussianBlur in="tudo" stdDeviation="${VIDRO.fosco}"/></filter></defs>`
}

// marcas que deslizam até o botão escolhido
let marcaAnterior = null
function posicionarMarcas(animar) {
  ligarVidro()
  const pares = [['.alas', '[aria-current]'], ['.abas', '[aria-selected=true]'], ['.per', '[aria-pressed=true]']]
  for (const [g, s] of pares) for (const grupo of $$(g)) {
    if (grupo.closest('.vista.sai')) continue
    const ind = $('.ind', grupo), b = $(s, grupo); if (!ind || !b) continue
    if (!animar) ind.style.transition = 'none'
    ind.style.left = b.offsetLeft + 'px'; ind.style.width = b.offsetWidth + 'px'
    if (!animar) { ind.offsetWidth; ind.style.transition = '' }
  }
  if (animar && marcaAnterior) for (const [g, s] of pares.slice(1)) {
    const grupo = $$(g).find((x) => !x.closest('.vista.sai')); const ant = marcaAnterior[g]; if (!grupo || !ant) continue
    const ind = $('.ind', grupo), b = $(s, grupo)
    ind.style.transition = 'none'; ind.style.left = ant.left + 'px'; ind.style.width = ant.width + 'px'; ind.offsetWidth
    ind.style.transition = ''; ind.style.left = b.offsetLeft + 'px'; ind.style.width = b.offsetWidth + 'px'
  }
  marcaAnterior = {}
  for (const g of ['.abas', '.per']) { const grupo = $$(g).find((x) => !x.closest('.vista.sai')); const b = grupo && $('[aria-selected=true],[aria-pressed=true]', grupo); if (b) marcaAnterior[g] = { left: b.offsetLeft, width: b.offsetWidth } }
}
addEventListener('resize', () => posicionarMarcas(false))

// ---------- configurações ----------
// Por enquanto só a aparência. É aqui que entram as próximas opções de personalização.
function ligarConfig() {
  const painel = $('#config'), fundo = $('#config-fundo'), abrir = $('#config-abrir'); if (!painel || !abrir) return
  const marcar = () => $$('[data-tema]', painel).forEach((b) => b.setAttribute('aria-pressed', b.dataset.tema === tema))
  const fechar = () => {
    if (!painel.classList.contains('aberta')) return
    painel.classList.remove('aberta'); fundo.classList.remove('aberta'); painel.setAttribute('aria-hidden', 'true'); painel.inert = true
    abrir.setAttribute('aria-expanded', 'false'); abrir.focus()
  }
  abrir.addEventListener('click', () => {
    marcar(); painel.inert = false; painel.setAttribute('aria-hidden', 'false'); painel.classList.add('aberta'); fundo.classList.add('aberta')
    abrir.setAttribute('aria-expanded', 'true'); setTimeout(() => $('[data-tema][aria-pressed=true]', painel)?.focus(), 50)
  })
  $('#config-x').addEventListener('click', fechar); fundo.addEventListener('click', fechar)
  painel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { fechar(); return }
    if (e.key !== 'Tab') return // o foco dá a volta dentro do painel
    const botoes = $$('button', painel), prim = botoes[0], ult = botoes[botoes.length - 1]
    if (e.shiftKey && document.activeElement === prim) { e.preventDefault(); ult.focus() }
    else if (!e.shiftKey && document.activeElement === ult) { e.preventDefault(); prim.focus() }
  })
  $$('[data-tema]', painel).forEach((b) => b.addEventListener('click', () => {
    // as cores passam de uma aparência para a outra aos poucos, em vez de trocar de uma vez
    const raiz = document.documentElement
    if (!parado && b.dataset.tema !== tema) { raiz.classList.add('trocando-tema'); clearTimeout(ligarConfig.t); ligarConfig.t = setTimeout(() => raiz.classList.remove('trocando-tema'), 500) }
    aplicarTema(b.dataset.tema, true); marcar()
  }))
}

// ---------- qual modelo abrir ----------
// celular.html e computador.html dizem qual é o modelo (data-modo no <html>).
// O reconhecer.html não diz nada: aí a página reconhece o aparelho sozinha.
// Tablet conta como celular; notebook, PC e Chromebook contam como computador.
function reconhecerAparelho() {
  const ua = navigator.userAgent
  // 1) o próprio navegador avisa que é celular (Chrome e Edge no Android)
  if (navigator.userAgentData?.mobile) return 'cel'
  // 2) pelo nome do aparelho: celulares e tablets
  if (/Android|iPhone|iPad|iPod|Windows Phone|Mobile|Tablet|Silk|Kindle|PlayBook/i.test(ua)) return 'cel'
  // 3) o iPad se apresenta como Mac; o que entrega é a tela de toque
  if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return 'cel'
  // 4) Chromebook é computador, mesmo os que têm tela de toque
  if (/CrOS/.test(ua)) return 'desk'
  // 5) só toque, sem mouse nem trackpad
  if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) return 'cel'
  // notebook e PC caem aqui, inclusive notebook com tela de toque: têm teclado e trackpad
  return 'desk'
}
const LARGURA_MIN_DESK = 760 // abaixo disso as duas colunas do modelo de computador não cabem
const pedido = document.documentElement.dataset.modo // 'cel', 'desk' ou nada (reconhecer.html)
const fixo = pedido === 'cel' || pedido === 'desk'
const aparelho = reconhecerAparelho()
// Sem modelo fixo, quem escolhe é o tamanho da tela (pedido do time: o site se ajusta sozinho).
// O tipo de aparelho só serve para detalhes de toque (classe .toque), não para escolher o modelo.
const modeloPelaTela = () => (innerWidth < LARGURA_MIN_DESK ? 'cel' : 'desk')
E.modo = fixo ? pedido : modeloPelaTela()
// se a janela muda de tamanho (ou o celular vira de lado) e passa da largura de corte, o modelo troca na hora,
// guardando onde a pessoa estava (ala, período, matéria, notas simuladas)
if (!fixo) addEventListener('resize', () => {
  const novo = modeloPelaTela()
  if (novo === E.modo || !$('#app')) return
  E.modo = novo; montarApp(); $('#app')?.classList.remove('play')
})
document.documentElement.classList.toggle('toque', aparelho === 'cel')
document.documentElement.classList.toggle('auto', !fixo) // sem modelo fixo: o modelo de celular ocupa a tela toda em qualquer largura

function modeloHtml() {
  const nome = { cel: 'celular', desk: 'computador' }
  const outro = E.modo === 'cel' ? 'desk' : 'cel'
  const arquivo = { cel: 'celular.html', desk: 'computador.html' }
  return `<p class="modelo"><a href="${arquivo[outro]}">Ver o modelo de ${nome[outro]}</a>${fixo ? ' · <a href="reconhecer.html">Reconhecer meu aparelho</a>' : ''}${escurecido ? '<br>Seu navegador está escurecendo este site. As cores certas são as claras.' : ''}</p>`
}

// ---------- abrir ----------
// Estas páginas rodam sempre dentro da moldura do index.html (lá está explicado por quê).
// Abertas por fora, elas mesmas vão para a moldura.
const NA_MOLDURA = window.name === 'lp-claro'
// Se mesmo assim o navegador ainda escurece a página, a cor de sistema "Canvas" vem escura. Só serve para avisar.
const escurecido = (() => {
  const d = document.createElement('div'); d.style.cssText = 'position:absolute;width:0;height:0;background-color:Canvas'
  document.documentElement.append(d); const c = getComputedStyle(d).backgroundColor.match(/\d+(\.\d+)?/g); d.remove()
  return !!c && (+c[0] + +c[1] + +c[2]) / 3 < 128
})()
if (!NA_MOLDURA) location.replace('index.html#' + (location.pathname.split('/').pop().replace(/\.html?$/, '') || 'reconhecer'))
// a tela escura com o logo fica um instante e some enquanto o app entra

// ---------- começo ----------
// A primeira tela mostra as áreas do Lernpilot; a pessoa toca em uma para entrar. Não há login.
// Por enquanto só existe o School Hub; as outras áreas entram nesta lista quando forem desenhadas.
const AREAS = [{ id: 'hub', nome: 'School Hub', desc: 'Lições, provas, notas e avisos' }]
const entrada = $('#entrada')
let montado = false
function entrar() {
  try { sessionStorage.setItem('lp-entrou', '1') } catch { /* sem armazenamento */ }
  if (!montado) { montarApp(); montado = true }
  raiz.inert = false; entrada.inert = true; entrada.classList.add('fora')
  if (montado && document.activeElement?.closest('#entrada')) $('#ir-comeco')?.focus()
}
// o nome "Lernpilot" na barra de cima volta para o começo
function mostrarComeco() {
  try { sessionStorage.removeItem('lp-entrou') } catch { /* sem armazenamento */ }
  raiz.inert = true; entrada.inert = false; entrada.classList.remove('fora')
  $('.area', entrada)?.focus()
}
if (NA_MOLDURA) {
  $('#areas').innerHTML = AREAS.map((a) => `<button type="button" class="area" data-area="${a.id}"><span><strong>${a.nome}</strong><small>${a.desc}</small></span>${ic('frente')}</button>`).join('')
  $$('.area', entrada).forEach((b) => b.addEventListener('click', entrar))
  // quem já entrou nesta visita (e só trocou de modelo ou recarregou) não precisa tocar de novo
  let jaEntrou = false
  try { jaEntrou = sessionStorage.getItem('lp-entrou') === '1' } catch { /* sem armazenamento */ }
  if (jaEntrou) setTimeout(entrar, parado ? 0 : 400)
}
}
