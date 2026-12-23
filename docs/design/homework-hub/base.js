// Homework Hub (rascunho de design): a tela em volta das Lições, igual para as três páginas desta pasta.
// Aqui ficam a entrada, a barra de cima, as configurações, a folha do celular e a escolha do modelo.
// A página de Lições em si está no licoes.js, carregado antes deste. Visual no base.css e no licoes.css.
// O desenho segue o do School Hub (docs/design/simulacao-de-notas), mas nada é carregado de lá.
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

// ícones de verdade, todos no mesmo traço (nada de ≈, ⓘ ou setas de texto)
const ICONES = {
  baixo: '<path d="M6 9l6 6 6-6"/>',
  frente: '<path d="M9 6l6 6-6 6"/>',
  fechar: '<path d="M6 6l12 12M18 6L6 18"/>',
  ok: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  config: '<path d="M10.58 5.86L10.80 2.88L13.20 2.88L13.42 5.86A6.3 6.3 0 0 1 15.34 6.66L17.60 4.70L19.30 6.40L17.34 8.66A6.3 6.3 0 0 1 18.14 10.58L21.12 10.80L21.12 13.20L18.14 13.42A6.3 6.3 0 0 1 17.34 15.34L19.30 17.60L17.60 19.30L15.34 17.34A6.3 6.3 0 0 1 13.42 18.14L13.20 21.12L10.80 21.12L10.58 18.14A6.3 6.3 0 0 1 8.66 17.34L6.40 19.30L4.70 17.60L6.66 15.34A6.3 6.3 0 0 1 5.86 13.42L2.88 13.20L2.88 10.80L5.86 10.58A6.3 6.3 0 0 1 6.66 8.66L4.70 6.40L6.40 4.70L8.66 6.66A6.3 6.3 0 0 1 10.58 5.86z"/><circle cx="12" cy="12" r="2.7"/>',
  sol: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.6v2.3M12 19.1v2.3M2.6 12h2.3M19.1 12h2.3M5.4 5.4L7 7M17 17l1.6 1.6M5.4 18.6L7 17M17 7l1.6-1.6"/>',
  lua: '<path d="M20.2 14.3A8.3 8.3 0 0 1 9.7 3.8a8.3 8.3 0 1 0 10.5 10.5z"/>',
  pessoa: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
}
const ic = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONES[n]}</svg>`

let nLogo = 0
const logo = () => { const k = ++nLogo; return `<span class="logo" aria-hidden="true"><svg viewBox="0 0 32 32"><g transform="translate(4.5 4.2) scale(.72)" color="#fff"><mask id="la${k}" maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32"><rect width="32" height="32" fill="#fff"/><path d="M16 10C17.6 13.8 17.6 16.4 16 17.6C14.4 16.4 14.4 13.8 16 10zM16 25.2C17.6 21.4 17.6 18.8 16 17.6C14.4 18.8 14.4 21.4 16 25.2z" transform="rotate(60 16 17.6)" fill="#000" stroke="#000" stroke-width="2.2"/><circle cx="16" cy="17.6" r="2.6" fill="#000"/></mask><mask id="lb${k}" maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32"><rect width="32" height="32" fill="#fff"/><circle cx="16" cy="17.6" r="2.4" fill="#000"/></mask><g mask="url(#la${k})" fill="currentColor"><path d="M16 3.4l6.6 2.9L16 9.2 9.4 6.3z"/><path d="M12.9 7.8v3.6c1-.4 2-.6 3.1-.6s2.1.2 3.1.6V7.8L16 9.2z"/><rect x="1.5" y="16.45" width="9.3" height="2.3" rx="1.15"/><rect x="21.2" y="16.45" width="9.3" height="2.3" rx="1.15"/><circle cx="16" cy="17.6" r="4.8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M13.3 22l-1.5 3.6M18.7 22l1.5 3.6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="11.5" cy="28" r="1.6"/><circle cx="20.5" cy="28" r="1.6"/></g><path d="M16 10C17.6 13.8 17.6 16.4 16 17.6C14.4 16.4 14.4 13.8 16 10zM16 25.2C17.6 21.4 17.6 18.8 16 17.6C14.4 18.8 14.4 21.4 16 25.2z" transform="rotate(60 16 17.6)" fill="currentColor" mask="url(#lb${k})"/><circle cx="16" cy="17.6" r="1.5" fill="currentColor"/><path d="M22.6 6.3v3.3" stroke="currentColor" stroke-width=".9" stroke-linecap="round"/></g></svg></span>` }
$('#logo-entrada').outerHTML = logo()

// ---------- estado ----------
const E = { modo: 'cel' }
const AREA = { nome: 'Homework Hub', desc: 'Lições e tarefas' }
// O licoes.js se registra em window.lpAlas.licoes, com html(ctx) e ligar(vista, ctx). O ctx é o que este arquivo empresta.
const licoes = window.lpAlas.licoes
const ctxAla = { $, $$, ic, E, parado, abrirFolha, fecharFolha }

// ---------- montagem ----------
const raiz = $('#raiz')
function montarApp() {
  nLogo = 1
  raiz.innerHTML = `
  <div class="palco">
    <div class="app ${E.modo} play" id="app">
      <div class="appbar" data-in><button type="button" class="marca" id="ir-comeco" aria-label="Lernpilot, ${AREA.nome}: voltar ao começo">${logo()}<span class="marca-area">Lernpilot<small>${AREA.nome}</small></span></button><span class="appbar-dir"><button type="button" class="engrenagem" id="config-abrir" aria-label="Configurações" title="Configurações" aria-haspopup="dialog" aria-expanded="false">${ic('config')}</button>${ic('pessoa')}</span></div>
      <div class="demo" data-in>Demonstração · dados fictícios · <u>Sair</u></div>
      <div class="miolo"><div class="troca" id="troca"></div>${modeloHtml()}</div>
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
  <div class="folha" id="folha" role="dialog" aria-modal="true" aria-labelledby="folha-t" aria-hidden="true" inert>
    <div class="pega" aria-hidden="true"></div>
    <header id="folha-cab"><h3 id="folha-t"></h3><button type="button" id="folha-x" aria-label="Fechar">${ic('fechar')}</button></header>
    <div class="rolar" id="folha-lista"></div>
  </div>` : ''}`
  const v = document.createElement('div')
  v.className = 'vista'; v.innerHTML = licoes.html(ctxAla)
  $('#troca').append(v); licoes.ligar(v, ctxAla)
  const partes = $$('#app [data-in]') // os cartões entram um depois do outro
  partes.forEach((p, i) => p.style.setProperty('--d', 80 + i * 70 + 'ms'))
  ligarFolha(); ligarConfig()
  $('#ir-comeco').addEventListener('click', mostrarComeco)
  const app = $('#app')
  setTimeout(() => {
    // a classe sai quando o último cartão termina de subir, mesmo num aparelho lento
    Promise.allSettled(app.getAnimations({ subtree: true }).filter((a) => a.animationName === 'surgir').map((a) => a.finished)).then(() => app.classList.remove('play'))
  }, parado ? 0 : 80 + partes.length * 70 + 300)
}

// ---------- celular: folha que sobe de baixo e dá para arrastar para fechar ----------
// Recebe o título, o conteúdo e o botão que abriu (é para ele que o foco volta).
let folhaDono = null
function abrirFolha(titulo, html, dono) {
  const f = $('#folha'); if (!f) return
  folhaDono = dono
  $('#folha-t').textContent = titulo
  $('#folha-lista').innerHTML = html
  f.style.setProperty('--arrasto', '0px')
  f.inert = false; $('.palco').inert = true // com a folha aberta, o foco não vai para a página de trás
  f.classList.add('aberta'); f.setAttribute('aria-hidden', 'false'); $('#folha-fundo').classList.add('aberta')
  setTimeout(() => $('#folha-x').focus(), 50)
}
function fecharFolha() {
  const f = $('#folha'); if (!f) return
  $('.palco').inert = false; f.inert = true // fechada, a folha só saiu da tela: sem isto o Tab ainda entrava nela
  f.classList.remove('aberta'); f.setAttribute('aria-hidden', 'true'); $('#folha-fundo').classList.remove('aberta')
  if (folhaDono?.isConnected) folhaDono.focus()
}
function ligarFolha() {
  const f = $('#folha'); if (!f) return
  $('#folha-x').addEventListener('click', fecharFolha)
  $('#folha-fundo').addEventListener('click', fecharFolha)
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && f.classList.contains('aberta')) fecharFolha() })
  f.addEventListener('keydown', (e) => { // o foco dá a volta dentro da folha
    if (e.key !== 'Tab') return
    const alvos = $$('button,input,select,textarea', f).filter((x) => x.offsetWidth), prim = alvos[0], ult = alvos[alvos.length - 1]
    if (e.shiftKey && document.activeElement === prim) { e.preventDefault(); ult.focus() }
    else if (!e.shiftKey && document.activeElement === ult) { e.preventDefault(); prim.focus() }
  })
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
// guardando onde a pessoa estava (dia, filtros, lições feitas e anotações)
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
// A primeira tela tem o botão do Homework Hub, como a do School Hub tem o dele. Não há login.
const ENTROU_CHAVE = 'lp-homework-entrou'
const entrada = $('#entrada')
function entrar() {
  try { sessionStorage.setItem(ENTROU_CHAVE, '1') } catch { /* sem armazenamento */ }
  // monta de novo a cada entrada: a animação dos cartões acontece sempre que a pessoa vem da tela de começo
  const peloBotao = !!document.activeElement?.closest('#entrada')
  montarApp(); scrollTo(0, 0)
  raiz.inert = false; entrada.inert = true; entrada.classList.add('fora')
  if (peloBotao) $('#ir-comeco').focus()
}
// o nome "Lernpilot" na barra de cima volta para o começo
function mostrarComeco() {
  try { sessionStorage.removeItem(ENTROU_CHAVE) } catch { /* sem armazenamento */ }
  raiz.inert = true; entrada.inert = false; entrada.classList.remove('fora')
  $('.area', entrada).focus()
}
if (NA_MOLDURA) {
  $('#areas').innerHTML = `<button type="button" class="area"><span><strong>${AREA.nome}</strong><small>${AREA.desc}</small></span>${ic('frente')}</button>`
  $('.area', entrada).addEventListener('click', entrar)
  // quem já entrou nesta visita (e só trocou de modelo ou recarregou) não precisa tocar de novo
  let jaEntrou = false
  try { jaEntrou = sessionStorage.getItem(ENTROU_CHAVE) === '1' } catch { /* sem armazenamento */ }
  if (jaEntrou) setTimeout(entrar, parado ? 0 : 400)
}
}
