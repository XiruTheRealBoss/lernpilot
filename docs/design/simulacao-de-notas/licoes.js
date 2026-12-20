// Homework Hub: a página de Lições (rascunho de design). É uma área separada do School Hub, que serve de modelo visual. Visual no licoes.css.
// Este arquivo é carregado antes do base.js e só se registra em window.lpAlas; quem monta a tela é o base.js.
//
// O que a página mostra, nesta ordem: a semana, as atrasadas, o dia escolhido e, fechados, os outros grupos.
// Cada lição mostra só o título, a matéria e a data; descrição, professor e anotação abrem com um toque. É a mesma ordem que o app já usa em /tarefas (Atrasadas, dia, outros dias da semana,
// mais tarde, sem data, feitas). As regras de prazo e de grupo são do módulo school-hub (Ícaro); aqui é só desenho.
// Mudança de UX para o celular: os filtros saem da frente da lista e vão para uma folha que sobe de baixo.
// Lições fictícias. Nada é salvo nem enviado, e nenhuma conta (Classroom, Google, Apple) está ligada.
{
'use strict'

// d = dias a partir de hoje (negativo = atrasada, null = sem data). h = hora do prazo, quando há.
const LICOES = [
  { id: 'l1', t: 'Lista 7: funções do 2º grau', m: 'Matemática', prof: 'Prof. Weber', d: -2, desc: 'Exercícios 1 a 12 da lista. Entregar em folha separada, com as contas.' },
  { id: 'l2', t: 'Relatório do experimento de titulação', m: 'Química', prof: 'Prof.ª Duarte', d: -1, desc: 'Relatório em dupla: objetivo, materiais, resultados e conclusão. Até duas páginas.' },
  { id: 'l3', t: 'Redação: carta argumentativa', m: 'Língua Portuguesa', prof: 'Prof.ª Moraes', d: 0, h: '23h59', desc: 'Tema: uso do celular na escola. De 20 a 30 linhas, com título.' },
  { id: 'l4', t: 'Exercícios das páginas 112 a 114', m: 'Física', prof: 'Prof. Tanaka', d: 0, desc: 'Movimento uniformemente variado. Fazer no caderno, com os gráficos.' },
  { id: 'l5', t: 'Vokabeln da Lektion 9', m: 'Alemão', prof: 'Frau Becker', d: 0, h: '7h30', desc: 'Estudar o vocabulário da lição 9 para a conversa em sala.' },
  { id: 'l6', t: 'Mapa mental: Era Vargas', m: 'História', prof: 'Prof. Lima', d: 1, desc: 'Uma página, à mão ou no computador, com os três períodos do governo.' },
  { id: 'l7', t: 'Reading log, chapter 4', m: 'Inglês', prof: 'Ms. Carter', d: 2, desc: 'Resumo de dez linhas e cinco palavras novas do capítulo.' },
  { id: 'l8', t: 'Questionário de citologia', m: 'Biologia', prof: 'Prof.ª Nunes', d: 3, desc: 'Quinze perguntas sobre organelas. Pode consultar o livro.' },
  { id: 'l9', t: 'Trabalho em grupo: biomas do Brasil', m: 'Geografia', prof: 'Prof. Reis', d: 5, desc: 'Cada grupo apresenta um bioma em cinco minutos. Entregar o roteiro.' },
  { id: 'l10', t: 'Resenha do filme visto em aula', m: 'Filosofia', prof: 'Prof.ª Prado', d: 9, desc: 'Uma página relacionando o filme com o texto sobre ética.' },
  { id: 'l11', t: 'Portfólio do semestre', m: 'Artes', prof: 'Prof. Sato', d: 16, desc: 'Juntar os quatro trabalhos do semestre e escrever um parágrafo sobre cada um.' },
  { id: 'l12', t: 'Ler o capítulo 6', m: 'Sociologia', prof: 'Prof.ª Farias', d: null, desc: 'Leitura para a discussão sobre trabalho e tecnologia. Sem entrega.' },
  { id: 'l13', t: 'Exercícios de porcentagem', m: 'Matemática', prof: 'Prof. Weber', d: -3, desc: 'Lista 6, exercícios pares.' },
  { id: 'l14', t: 'Pesquisa: energia nuclear', m: 'Física', prof: 'Prof. Tanaka', d: -1, desc: 'Meia página com duas vantagens e dois riscos.' },
]
const STATUS = [['todas', 'Todas'], ['pend', 'Pendentes'], ['atras', 'Atrasadas'], ['feitas', 'Feitas'], ['semdata', 'Sem data']]
const GRUPOS = [['semana', 'Resto da semana'], ['depois', 'Mais tarde'], ['semdata', 'Sem data'], ['feitas', 'Feitas']]
const MATERIAS = [...new Set(LICOES.map((l) => l.m))].sort((a, b) => a.localeCompare(b, 'pt-BR'))

// estado da ala: vale enquanto a página está aberta (troca de ala ou de modelo não perde nada)
const S = { dia: 0, feitas: new Set(['l5', 'l13', 'l14']), aberta: null, notas: {}, painel: false,
  grupos: { semana: false, depois: false, semdata: false, feitas: false },
  filtro: { materia: 'todas', status: 'todas', busca: '' } }
let ctx = null, vistaAtual = null, tPintar = 0

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const svg = (d, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`
const I_FILTRO = '<path d="M4 7h8M18 7h2M4 17h2M12 17h8"/><circle cx="15" cy="7" r="2.6"/><circle cx="9" cy="17" r="2.6"/>'
const I_BUSCA = '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>'

// O desenho de cada escolha do filtro: linha fina, na cor do texto.
const DESENHOS = {
  todas: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>',
  'Alemão': '<path d="M6 20l6-13 6 13M8.2 15.5h7.6M9 3.5h.01M15 3.5h.01"/>',
  'Artes': '<path d="M12 3a9 9 0 1 0 0 18c1.6 0 2.1-1.1 1.7-2.3-.5-1.5.4-2.7 2-2.7H18a3 3 0 0 0 3-3c0-5.600-4-10-9-10z"/><path d="M7.500 12h.01M9.500 7.800h.01M14.500 7.800h.01"/>',
  'Biologia': '<path d="M6.500 17.500C3.500 10 9 4 20 4c.5 11-5.500 16.500-13.500 13.500zM4 21c1.500-5 5-8.500 10-10.500"/>',
  'Filosofia': '<path d="M9.500 17h5M10.500 20.500h3M8.700 14a6 6 0 1 1 6.600 0c-.6.6-.8 1.500-.8 3h-5c0-1.500-.2-2.400-.8-3z"/>',
  'Física': '<circle cx="12" cy="12" r="1"/><ellipse cx="12" cy="12" rx="9.500" ry="3.800"/><ellipse cx="12" cy="12" rx="9.500" ry="3.800" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9.500" ry="3.800" transform="rotate(120 12 12)"/>',
  'Geografia': '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18"/>',
  'História': '<path d="M4 9l8-5 8 5zM6 12v5M10 12v5M14 12v5M18 12v5M4 20h16"/>',
  'Inglês': '<path d="M5 4h14a1.500 1.500 0 0 1 1.500 1.500v9A1.500 1.500 0 0 1 19 16h-7l-5 4.500V16H5a1.500 1.500 0 0 1-1.500-1.500v-9A1.500 1.500 0 0 1 5 4zM8 8.500h8M8 12h5"/>',
  'Língua Portuguesa': '<path d="M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19zM13.500 7l3.500 3.500"/>',
  'Matemática': '<path d="M4.500 7h6M7.500 4v6M14 7h6M5.300 14.800l4.400 4.400M9.700 14.800l-4.400 4.400M14 15.300h6M14 18.700h6"/>',
  'Química': '<path d="M9 3h6M10.500 3v6.500L5 18.600A1.600 1.600 0 0 0 6.400 21h11.200a1.600 1.600 0 0 0 1.400-2.400L13.500 9.500V3M7.800 15h8.400"/>',
  'Sociologia': '<circle cx="9" cy="8" r="3.300"/><path d="M3 20c.6-4 3-6 6-6s5.400 2 6 6M16 5a3.300 3.300 0 0 1 0 6M18 14.500c1.700.9 2.700 2.700 3 5.500"/>',
  pend: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/>',
  atras: '<path d="M12 4l9 16H3zM12 10v4.500M12 17.300h.01"/>',
  feitas: '<path d="M5 12.500l4.500 4.500L19 7"/>',
  semdata: '<rect x="4" y="5" width="16" height="15" rx="2.500"/><path d="M4 10h16M8.500 3v4M15.500 3v4"/>',
}
const selo = (id) => svg(DESENHOS[id] ?? DESENHOS.todas, 'lic-selo')
// ---------- datas (só para escrever o prazo; quem decide o que é atrasado no app é o school-hub) ----------
const diaDe = (d) => { const x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() + d); return x }
const semana = (x, tam = 'short') => new Intl.DateTimeFormat('pt-BR', { weekday: tam }).format(x).replace('.', '')
const diaMes = (x) => `${String(x.getDate()).padStart(2, '0')}/${String(x.getMonth() + 1).padStart(2, '0')}`
const nomeDia = (d) => {
  if (d === 0) return 'Hoje'
  if (d === 1) return 'Amanhã'
  const s = semana(diaDe(d), 'long')
  return `${s[0].toUpperCase()}${s.slice(1)}, ${diaMes(diaDe(d))}`
}

// ---------- o que aparece ----------
const feita = (l) => S.feitas.has(l.id)
const nFiltros = () => (S.filtro.materia !== 'todas') + (S.filtro.status !== 'todas') + (S.filtro.busca.trim() !== '')
function partes() {
  const f = S.filtro, busca = f.busca.trim().toLowerCase()
  const noStatus = (l) => f.status === 'todas' || (f.status === 'feitas' ? feita(l)
    : !feita(l) && (f.status === 'pend' || (f.status === 'atras' ? l.d != null && l.d < 0 : l.d == null)))
  const base = LICOES.filter((l) => (f.materia === 'todas' || l.m === f.materia) && (!busca || l.t.toLowerCase().includes(busca)))
  const vis = base.filter(noStatus)
  const pend = vis.filter((l) => !feita(l))
  return {
    vis,
    // busca, Atrasadas, Feitas e Sem data não dependem do dia: viram uma lista só, aberta, sem a semana
    corrida: busca !== '' || ['atras', 'feitas', 'semdata'].includes(f.status),
    atras: pend.filter((l) => l.d != null && l.d < 0),
    dia: pend.filter((l) => l.d === S.dia),
    doDia: base.filter((l) => l.d === S.dia),
    semana: pend.filter((l) => l.d != null && l.d >= 0 && l.d <= 6 && l.d !== S.dia).sort((a, b) => a.d - b.d),
    depois: pend.filter((l) => l.d != null && l.d > 6),
    semdata: pend.filter((l) => l.d == null),
    feitas: vis.filter(feita),
    carga: Array.from({ length: 7 }, (_, d) => pend.filter((l) => l.d === d).length),
  }
}

// ---------- pedaços da tela ----------
function linha(l, onde) {
  const ok = feita(l), aberta = S.aberta === l.id
  // matéria e data em todas as linhas. "Atrasada" só é escrito onde o título do cartão ainda não diz isso
  const tarde = l.d != null && l.d < 0 && !ok, dito = onde === 'atras' || S.filtro.status === 'atras'
  const data = l.d == null ? 'sem data' : diaMes(diaDe(l.d)) + (l.h ? `, ${l.h}` : '')
  const quando = tarde ? `<span class="tarde">${dito ? '' : 'atrasada, '}${data}</span>` : data
  return `<li class="lic ${ok ? 'feita' : ''}" data-id="${l.id}">
    <button type="button" class="lic-check" role="checkbox" aria-checked="${ok}" aria-label="Marcar &quot;${esc(l.t)}&quot; como feita"><span>${ctx.ic('ok')}</span></button>
    <button type="button" class="lic-abre" aria-expanded="${aberta}" aria-controls="det-${l.id}">
      <span class="lic-t">${esc(l.t)}</span><span class="lic-s">${l.m} · ${quando}</span>${ctx.ic('baixo', 'seta')}
    </button>
    <div class="lic-det ${aberta ? 'aberta' : ''}" id="det-${l.id}" ${aberta ? '' : 'inert'}><div>
      <p>${esc(l.desc)}</p><p class="sub">${l.prof}</p>
      <textarea class="lic-nota" rows="2" data-nota="${l.id}" placeholder="Anotação" aria-label="Anotação de &quot;${esc(l.t)}&quot;">${esc(S.notas[l.id] ?? '')}</textarea>
    </div></div>
  </li>`
}
const lista = (ls, onde) => `<ul class="lic-lista" data-lista="${onde}">${ls.map((l) => linha(l, onde)).join('')}</ul>`

const diaHtml = (p) => `<h3 tabindex="-1" data-cab="dia">${nomeDia(S.dia)}</h3>
    ${p.dia.length ? lista(p.dia, 'dia') : `<p class="sub lic-vazio">${p.doDia.length ? 'Tudo feito' : 'Nenhuma lição'}${nFiltros() ? ' com esse filtro' : ''}.</p>`}`

function corpoHtml(p) {
  if (!p.vis.length) return `<div class="card vazio lic-nada" data-in><h3 tabindex="-1" data-cab="nada">Nenhuma lição encontrada</h3><button type="button" class="limpar" data-limpar>Limpar filtros</button></div>`
  if (p.corrida) {
    const st = S.filtro.status, nome = S.filtro.busca.trim() ? 'Resultados' : STATUS.find((s) => s[0] === st)[1]
    const ordem = [...p.vis].sort((a, b) => feita(a) - feita(b) || (a.d ?? 999) - (b.d ?? 999))
    return `<div class="card lic-corrida ${st === 'atras' ? 'lic-atras' : ''}" data-in><div class="cab"><h3 tabindex="-1" data-cab="corrida">${nome}</h3><span class="sub">${ordem.length}</span></div>${lista(ordem, 'corrida')}</div>`
  }
  const atras = p.atras.length ? `<div class="card lic-atras" data-in><h3 tabindex="-1" data-cab="atras">Atrasadas</h3>${lista(p.atras, 'atras')}</div>` : ''
  const dia = `<div class="card lic-dia" data-in>${diaHtml(p)}</div>`
  const grupos = GRUPOS.filter(([id]) => p[id].length).map(([id, nome]) => `<section class="lic-grupo">
      <h3><button type="button" class="lic-g" data-grupo="${id}" data-cab="${id}" aria-expanded="${S.grupos[id]}" aria-controls="grupo-${id}">${nome}<span class="n">${p[id].length}</span>${ctx.ic('baixo', 'seta')}</button></h3>
      <div class="lic-dobra ${S.grupos[id] ? 'aberta' : ''}" id="grupo-${id}" ${S.grupos[id] ? '' : 'inert'}>${lista(p[id], id)}</div>
    </section>`).join('')
  return `<div class="col">${atras}${dia}</div>${grupos ? `<div class="col"><div class="card lic-grupos" data-in>${grupos}</div></div>` : ''}`
}

// Os dois campos de escolha do filtro: nome, o que cada um muda e as opções.
const CAMPOS = {
  materia: ['Matéria', [['todas', 'Todas'], ...MATERIAS.map((m) => [m, m])]],
  status: ['Mostrar', STATUS],
}
const valorHtml = (campo) => CAMPOS[campo][1].find((o) => o[0] === S.filtro[campo])[1]
function filtroHtml() {
  const escolha = (campo) => {
    const [nome, itens] = CAMPOS[campo], v = S.filtro[campo]
    return `<div class="lic-campo"><span id="lic-n-${campo}">${nome}</span>
      <button type="button" class="lic-valor" id="lic-v-${campo}" data-campo="${campo}" data-ativo="${v !== 'todas'}" aria-haspopup="listbox" aria-expanded="false" aria-controls="lic-o-${campo}" aria-labelledby="lic-n-${campo} lic-v-${campo}"><span class="lic-escolhido">${valorHtml(campo)}</span>${ctx.ic('baixo', 'seta')}</button></div>
    <div class="lic-dobra lic-opcoes" inert><div><ul role="listbox" id="lic-o-${campo}" data-opcoes="${campo}" aria-labelledby="lic-n-${campo}">${itens.map(([id, t]) => `<li role="option" tabindex="-1" data-op="${id}" aria-selected="${id === v}">${selo(id)}<span>${t}</span></li>`).join('')}</ul></div></div>`
  }
  return `<div class="lic-filtro">
    <label class="lic-busca">${svg(I_BUSCA)}<input type="search" data-busca value="${esc(S.filtro.busca)}" placeholder="Buscar lição" aria-label="Buscar lição" enterkeyhint="search"></label>
    ${escolha('materia')}${escolha('status')}
    <button type="button" class="limpar" data-limpar ${nFiltros() ? '' : 'hidden'}>Limpar filtros</button>
  </div>`
}
function html(c) {
  ctx = c
  const p = partes()
  return `<div class="lic-topo" data-in><h2>Lições</h2>
      <button type="button" class="lic-filtrar" id="lic-filtrar" ${c.E.modo === 'cel' ? 'aria-haspopup="dialog"' : `aria-expanded="${S.painel}" aria-controls="lic-painel"`}></button></div>
    ${c.E.modo === 'desk' ? `<div class="card lic-painel" id="lic-painel" ${S.painel ? '' : 'hidden'}>${filtroHtml()}</div>` : ''}
    <nav class="card lic-dias" aria-label="Dias desta semana" data-in><span class="ind"></span>${p.carga.map((_, d) => { const x = diaDe(d); return `<button type="button" data-dia="${d}"><span>${semana(x)}</span><b>${x.getDate()}</b><i aria-hidden="true"></i></button>` }).join('')}</nav>
    <div class="grid" id="lic-corpo">${corpoHtml(p)}</div>`
}

// ---------- atualizar sem remontar a tela ----------
// Marcar, abrir e trocar de dia são ações frequentes: só o pedaço que muda é redesenhado, sem a entrada da ala.
function pintarTopo(p, suave = true) {
  const v = vistaAtual; if (!v?.isConnected) return
  const n = nFiltros(), b = ctx.$('#lic-filtrar', v)
  b.innerHTML = `${svg(I_FILTRO)}Filtrar${n ? ` · ${n}` : ''}`
  b.dataset.ativo = n > 0
  b.setAttribute('aria-label', n ? `Filtrar lições: ${n} ${n === 1 ? 'filtro ligado' : 'filtros ligados'}` : 'Filtrar lições')
  const nav = ctx.$('.lic-dias', v), ind = ctx.$('.ind', nav)
  mostrar(nav, !p.corrida, suave)
  if (nav.hidden) return
  for (const bt of ctx.$$('[data-dia]', nav)) {
    const d = Number(bt.dataset.dia), marcado = d === S.dia
    bt.setAttribute('aria-pressed', marcado)
    bt.setAttribute('aria-label', `${nomeDia(d)}: ${p.carga[d]} ${p.carga[d] === 1 ? 'pendente' : 'pendentes'}`)
    bt.classList.toggle('tem', p.carga[d] > 0) // o ponto: nesse dia há lição para fazer
    if (marcado && !arrasto?.moveu) { // arrastando, quem move a marca é o ponteiro
      if (!suave) ind.style.transition = 'none'
      ind.style.left = bt.offsetLeft + 'px'; ind.style.width = bt.offsetWidth + 'px'
      if (!suave) { ind.offsetWidth; ind.style.transition = '' }
    }
  }
}
// ---------- movimento ----------
// Tudo calmo e sem quique: o que sai apaga, o que chega aparece logo depois, e a altura vai de uma para a outra aos
// poucos, levando junto o que está embaixo. Cada movimento parte de onde a tela está, então dá para tocar de novo no
// meio. Quem pede menos movimento no aparelho não vê nada disso (ctx.parado).
const CURVA = 'cubic-bezier(.22,.7,.2,1)'
const animar = (el, quadros, ms, mais = {}) => ctx.parado ? null : el.animate(quadros, { duration: ms, easing: CURVA, ...mais })
const FECHADO = { height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px', borderTopWidth: '0px', borderBottomWidth: '0px' }
function mudarAltura(el, de) {
  const ate = el.getBoundingClientRect().height
  if (de == null || Math.abs(ate - de) < 1) return
  animar(el, [{ height: de + 'px', overflow: 'hidden' }, { height: ate + 'px', overflow: 'hidden' }], 460)
}
// folga: o espaço entre blocos, que também precisa sumir
function encolher(el, folga = 0) {
  el.style.overflow = 'hidden'
  return animar(el, [{ height: el.getBoundingClientRect().height + 'px' }, { ...FECHADO, marginBottom: -folga + 'px' }], 320, { fill: 'forwards' })
}
// mostra ou esconde um bloco inteiro (a semana e o painel de filtros do computador)
const querVer = new WeakMap()
function mostrar(el, sim, suave = true) {
  if ((querVer.get(el) ?? !el.hidden) === sim) return
  querVer.set(el, sim); el.inert = !sim
  el.getAnimations().forEach((a) => a.cancel()); el.style.overflow = ''
  el.hidden = false
  if (!suave || ctx.parado) { el.hidden = !sim; return }
  if (sim) animar(el, [{ ...FECHADO, marginBottom: '-12px', overflow: 'hidden' }, { height: el.getBoundingClientRect().height + 'px', overflow: 'hidden' }], 400)
  else encolher(el, 12).onfinish = (e) => { el.hidden = true; e.target.cancel(); el.style.overflow = '' }
}
const CARTOES = ['.lic-atras:not(.lic-corrida)', '.lic-dia', '.lic-grupos', '.lic-corrida', '.lic-nada']
// a lista do dia: a antiga apaga por cima enquanto a nova desliza um pouco, para o lado do dia escolhido
function trocarDia(cartao, antigos, dir) {
  if (ctx.parado) return
  const novos = [ctx.$('h3', cartao), ...ctx.$$('.lic,.lic-vazio', cartao)]
  novos.forEach((el, i) => animar(el, [{ opacity: 0, transform: `translateX(${dir * 14}px)` }, { opacity: 1, transform: 'none' }], 420, { delay: 90 + Math.min(i, 5) * 40, fill: 'backwards' }))
  const fantasma = document.createElement('div')
  fantasma.className = 'lic-fantasma'; fantasma.inert = true; fantasma.setAttribute('aria-hidden', 'true')
  fantasma.append(...antigos)
  ctx.$$('[id],[data-id],[data-cab],[data-lista],[data-nota]', fantasma).forEach((x) => ['id', 'data-id', 'data-cab', 'data-lista', 'data-nota'].forEach((a) => x.removeAttribute(a)))
  cartao.append(fantasma)
  animar(fantasma, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${dir * -10}px)` }], 200, { fill: 'forwards' }).onfinish = () => fantasma.remove()
}
// as lições que mudaram de grupo se recolhem no lugar; só depois a lista é redesenhada
function recolher() {
  const v = vistaAtual; if (!v?.isConnected) return
  const p = partes()
  let algum = false
  if (!ctx.parado) for (const ul of ctx.$$('#lic-corpo .lic-lista', v)) {
    const k = ul.dataset.lista; if (!k || ul.closest('[inert]')) continue
    const ficam = new Set((k === 'corrida' ? p.vis : p[k]).map((l) => l.id)), saem = [...ul.children].filter((li) => !ficam.has(li.dataset.id))
    if (!saem.length) continue
    algum = true
    if (saem.length < ul.children.length || k === 'dia' || k === 'corrida') saem.forEach((li) => encolher(li))
    else if (k === 'atras') encolher(ul.closest('.card'), 12)
    else encolher(ul.closest('.lic-grupo'))
  }
  if (algum) tPintar = setTimeout(() => pintar(), 320)
  else pintar()
}

// Onde uma lição está: a lista dela e as vizinhas (primeiro as de baixo, depois as de cima).
function lugar(li) {
  const ul = li.closest('.lic-lista'), ids = [...ul.children].map((x) => x.dataset.id), i = ids.indexOf(li.dataset.id)
  return { lista: ul.dataset.lista, id: ids[i], baixo: ids.slice(i + 1), cima: ids.slice(0, i).reverse() }
}
const achar = (corpo, onde, id) => ctx.$(`.lic-lista[data-lista="${onde}"] > .lic[data-id="${id}"]`, corpo)
const PARTES = ['.lic-check', '.lic-abre', 'textarea']
let marcada = null // a última lição marcada ou desmarcada, com o lugar em que ela estava

// Redesenha a lista sem tirar a pessoa do lugar: a rolagem se prende ao que está logo acima da lição marcada, e o
// foco do teclado vai para a vizinha na mesma lista (ou para o título dela), sempre sem rolar a tela.
// dir: 1 ou -1 quando trocou de dia (para frente ou para trás); 0 nos outros casos.
function pintar(dir = 0) {
  const v = vistaAtual; if (!v?.isConnected) return
  clearTimeout(tPintar)
  const p = partes(), corpo = ctx.$('#lic-corpo', v)
  const ativo = document.activeElement, liFoco = ativo?.closest?.('#lic-corpo .lic')
  const foco = liFoco ? { ...lugar(liFoco), parte: PARTES.find((s) => ativo.matches(s)) ?? '.lic-abre' } : null
  const cabFoco = !foco && corpo.contains(ativo) ? ativo.dataset.cab ?? 'nada' : null
  const ancoras = marcada ? [...marcada.cima.map((id) => () => achar(corpo, marcada.lista, id)), () => ctx.$(`[data-cab="${marcada.lista}"]`, corpo)] : []
  const antes = ancoras.map((a) => a()?.getBoundingClientRect().top)

  const alturas = CARTOES.map((s) => ctx.$(s, corpo)?.getBoundingClientRect().height)
  const linhas = () => ctx.$$('.lic[data-id]', corpo).filter((li) => !li.closest('[inert]'))
  const chave = (li) => li.parentElement.dataset.lista + li.dataset.id
  const tinha = new Set(linhas().map(chave))
  const antigos = dir ? [...ctx.$('.lic-dia', corpo)?.children ?? []].filter((x) => !x.matches('.lic-fantasma')) : []

  corpo.innerHTML = corpoHtml(p)
  pintarTopo(p)

  const i = ancoras.findIndex((a, n) => antes[n] != null && a())
  if (i >= 0) {
    const dif = ancoras[i]().getBoundingClientRect().top - antes[i]
    if (Math.abs(dif) > 1) scrollBy({ top: dif, behavior: 'instant' })
  }
  // o que está acima da lição marcada muda sem animar (a rolagem já compensou); do resto, a altura acompanha
  const limite = i >= 0 ? ancoras[i]().getBoundingClientRect().top : -Infinity
  const cartoes = CARTOES.map((s) => ctx.$(s, corpo)), novas = linhas().filter((li) => !tinha.has(chave(li)))
  const animaveis = cartoes.map((el) => el && el.getBoundingClientRect().top >= limite)
  novas.forEach((li) => {
    const n = cartoes.indexOf(li.closest('.card'))
    if (alturas[n] != null && !(dir && n === 1)) animar(li, [{ opacity: 0 }, { opacity: 1 }], 380)
  })
  cartoes.forEach((el, n) => {
    if (!el || !animaveis[n]) return
    if (alturas[n] == null) animar(el, [{ opacity: 0 }, { opacity: 1 }], 380)
    else mudarAltura(el, alturas[n])
  })
  if (dir && cartoes[1]) trocarDia(cartoes[1], antigos, dir)
  marcada = null
  const titulo = (qual) => ctx.$(`[data-cab="${qual}"]`, corpo) ?? ctx.$('[data-cab="dia"],[data-cab="corrida"],[data-cab="nada"]', corpo)
  if (foco) {
    const mesma = achar(corpo, foco.lista, foco.id)
    const li = mesma ?? [...foco.baixo, ...foco.cima].map((id) => achar(corpo, foco.lista, id)).find(Boolean)
    ;(li ? ctx.$(mesma ? foco.parte : '.lic-check', li) : titulo(foco.lista))?.focus({ preventScroll: true })
  } else if (cabFoco) titulo(cabFoco)?.focus({ preventScroll: true })
}
const dobrar = (el, abrir) => { el.classList.toggle('aberta', abrir); el.inert = !abrir }

function limparFiltro() {
  S.filtro = { materia: 'todas', status: 'todas', busca: '' }
  for (const c of [ctx.$('#lic-painel'), ctx.$('#folha-lista')]) if (c) marcarFiltro(c, true)
  pintar()
}
function marcarFiltro(c, limpou = false) {
  const busca = ctx.$('[data-busca]', c); if (!busca) return
  const limpar = ctx.$('[data-limpar]', c), eraFoco = document.activeElement === limpar
  if (limpou) busca.value = ''
  for (const b of ctx.$$('[data-campo]', c)) {
    const campo = b.dataset.campo, v = S.filtro[campo], lista = ctx.$(`[data-opcoes="${campo}"]`, c)
    if (ctx.$('[aria-selected=true]', lista)?.dataset.op === v) continue
    ctx.$$('[data-op]', lista).forEach((o) => o.setAttribute('aria-selected', o.dataset.op === v))
    b.dataset.ativo = v !== 'todas'
    const dentro = ctx.$('.lic-escolhido', b); dentro.innerHTML = valorHtml(campo)
    animar(dentro, [{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], 320)
  }
  limpar.hidden = !nFiltros()
  if (limpar.hidden && eraFoco) ctx.$('[data-campo]', c).focus() // o botão some ao limpar; o foco não some junto
}
// abre ou fecha as opções de um campo; só um fica aberto por vez
function abrirOpcoes(c, campo) {
  for (const b of ctx.$$('[data-campo]', c)) {
    const abrir = b.dataset.campo === campo, lista = ctx.$(`[data-opcoes="${b.dataset.campo}"]`, c), dobra = lista.closest('.lic-dobra')
    if (dobra.classList.contains('aberta') === abrir) continue
    b.setAttribute('aria-expanded', abrir); dobrar(dobra, abrir)
    if (!abrir) continue
    ctx.$$('[data-op]', lista).forEach((o, i) => animar(o, [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], 300, { delay: 40 + i * 8, fill: 'backwards' }))
    ctx.$('[aria-selected=true]', lista).focus({ preventScroll: true })
    // se a folha já está no tamanho máximo, ela rola até as opções
    setTimeout(() => { if (dobra.isConnected && dobra.classList.contains('aberta')) dobra.scrollIntoView({ block: 'nearest', behavior: ctx.parado ? 'auto' : 'smooth' }) }, ctx.parado ? 0 : 440)
  }
}
// os mesmos controles servem para a folha (celular) e para o painel (computador)
function ligarFiltro(c) {
  const escolher = (op) => {
    const campo = op.closest('[data-opcoes]').dataset.opcoes
    S.filtro[campo] = op.dataset.op
    marcarFiltro(c); pintar()
    ctx.$(`[data-campo="${campo}"]`, c).focus({ preventScroll: true })
    setTimeout(() => { if (op.isConnected) abrirOpcoes(c, null) }, ctx.parado ? 0 : 140) // dá para ver a escolha marcada
  }
  c.onclick = (e) => {
    const b = e.target.closest('[data-campo]'), op = e.target.closest('[data-op]')
    if (e.target.closest('[data-limpar]')) limparFiltro()
    else if (op) escolher(op)
    else if (b) abrirOpcoes(c, b.getAttribute('aria-expanded') === 'true' ? null : b.dataset.campo)
  }
  c.oninput = (e) => { if (e.target.matches('[data-busca]')) { S.filtro.busca = e.target.value; marcarFiltro(c); pintar() } }
  // teclado: setas, Home e End andam pelas opções, uma letra pula para a matéria, Enter escolhe e Esc só fecha as opções
  c.onkeydown = (e) => {
    const b = e.target.closest('[data-campo]'), op = e.target.closest('[data-op]')
    if (b && e.key === 'ArrowDown') { e.preventDefault(); abrirOpcoes(c, b.dataset.campo); return }
    if (b && e.key === 'Escape' && b.getAttribute('aria-expanded') === 'true') { e.stopPropagation(); abrirOpcoes(c, null); return }
    if (!op) return
    const lista = op.closest('[data-opcoes]'), ops = [...lista.children], i = ops.indexOf(op)
    const botao = ctx.$(`[data-campo="${lista.dataset.opcoes}"]`, c)
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); escolher(op); return }
    if (e.key === 'Escape') { e.stopPropagation(); botao.focus({ preventScroll: true }); abrirOpcoes(c, null); return }
    if (e.key === 'Tab') { botao.focus({ preventScroll: true }); abrirOpcoes(c, null); return } // o Tab segue a partir do campo
    // para cima e para baixo: a opção mais perto na linha de cima ou de baixo
    const linha = (s) => {
      const outras = ops.filter((o) => (o.offsetTop - op.offsetTop) * s > 0); if (!outras.length) return op
      const topo = outras[s > 0 ? 0 : outras.length - 1].offsetTop
      return outras.filter((o) => o.offsetTop === topo).reduce((m, o) => Math.abs(o.offsetLeft - op.offsetLeft) < Math.abs(m.offsetLeft - op.offsetLeft) ? o : m)
    }
    const simples = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    const vai = { ArrowRight: ops[i + 1], ArrowLeft: ops[i - 1], Home: ops[0], End: ops[ops.length - 1] }[e.key]
      ?? (e.key === 'ArrowDown' ? linha(1) : e.key === 'ArrowUp' ? linha(-1) : null)
      ?? (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey ? [...ops.slice(i + 1), ...ops.slice(0, i + 1)].find((o) => simples(o.textContent.trim()).startsWith(simples(e.key))) : null)
    if (vai) { e.preventDefault(); vai.focus({ preventScroll: true }); vai.scrollIntoView({ block: 'nearest' }) }
    else if (e.key.startsWith('Arrow')) e.preventDefault()
  }
}
function irParaDia(d) {
  if (d === S.dia) return
  const dir = d > S.dia ? 1 : -1
  S.dia = d; pintar(dir)
}// Segurar e arrastar pela semana (mouse ou dedo): a marca segue o ponteiro e, ao soltar, encaixa no dia. É só um atalho:
// clicar em cada dia e usar o teclado continuam iguais.
// Para não travar, enquanto o ponteiro anda só a marca se move, colada nele (transform, uma vez por quadro, com as
// medidas guardadas no começo). A lista espera: troca quando o ponteiro para num dia ou quando a pessoa solta.
let arrasto = null
function ligarArrasto(nav) {
  const ind = ctx.$('.ind', nav), dias = ctx.$$('[data-dia]', nav)
  let engolir = false // o clique que o navegador manda ao soltar não conta como escolha
  function comecar(a) {
    a.moveu = true
    a.esq = nav.getBoundingClientRect().left + nav.clientLeft
    a.centros = dias.map((b) => b.offsetLeft + b.offsetWidth / 2)
    clearTimeout(tPintar) // uma lição recém-marcada muda de grupo ao soltar
    a.base = a.x = parseFloat(getComputedStyle(ind).left); a.meia = ind.offsetWidth / 2
    a.min = dias[0].offsetLeft; a.max = dias[dias.length - 1].offsetLeft
    nav.classList.add('arrastando'); ind.style.left = a.base + 'px'
    a.cartao = ctx.$('.lic-dia', vistaAtual)
    a.cartao?.getAnimations({ subtree: true }).forEach((x) => x.finish())
    a.altura = a.cartao?.getBoundingClientRect().height
    a.t = performance.now(); a.quadro = requestAnimationFrame(seguir)
  }
  function seguir(t) {
    const a = arrasto; if (!a?.moveu) return
    // folga: a distância entre a marca e o ponteiro quando o arrasto começou; some logo, e daí a marca fica colada
    a.folga = ctx.parado || Math.abs(a.folga) < .5 ? 0 : a.folga * Math.exp(-Math.max(0, t - a.t) / 45); a.t = t
    const x = a.alvo + a.folga
    if (x !== a.x) { a.x = x; ind.style.transform = `translateX(${x - a.base}px)` }
    if (a.dia !== a.visto) { a.visto = a.dia; dias.forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.dia) === a.dia)) }
    if (Math.abs(a.alvo - a.ref) > 4) { a.ref = a.alvo; a.andou = t }
    if (a.dia !== S.dia && t - a.andou > 140) mostrarDia(a)
    a.quadro = requestAnimationFrame(seguir)
  }
  function mostrarDia(a) {
    S.dia = a.dia
    if (!a.cartao?.isConnected) a.cartao = ctx.$('.lic-dia', vistaAtual)
    const el = a.cartao; if (!el) return
    // o cartão só cresce durante o arrasto: assim o que está embaixo não fica subindo e descendo
    const de = el.getBoundingClientRect().height
    el.getAnimations().forEach((x) => x.cancel())
    el.innerHTML = diaHtml(partes()); el.style.minHeight = ''
    a.altura = Math.max(a.altura ?? 0, el.getBoundingClientRect().height)
    el.style.minHeight = a.altura + 'px'
    mudarAltura(el, de)
  }
  function soltar(e) {
    const a = arrasto; if (!a || a.id !== e.pointerId) return
    if (!a.moveu) { arrasto = null; return }
    cancelAnimationFrame(a.quadro)
    arrasto = null
    engolir = true; setTimeout(() => { engolir = false }, 50)
    ind.style.left = a.x + 'px'; ind.style.transform = ''; ind.offsetWidth
    nav.classList.remove('arrastando')
    const dir = Math.sign(a.dia - S.dia); S.dia = a.dia
    pintar(dir) // encaixa a marca no dia e troca a lista com a mesma transição do clique
    if (nav.contains(document.activeElement)) dias.find((b) => Number(b.dataset.dia) === S.dia)?.focus({ preventScroll: true })
  }
  nav.addEventListener('pointerdown', (e) => {
    engolir = false
    if (e.isPrimary && e.button === 0) arrasto = { id: e.pointerId, x0: e.clientX, y0: e.clientY, moveu: false, dia: S.dia }
  })
  nav.addEventListener('pointermove', (e) => {
    const a = arrasto; if (!a || a.id !== e.pointerId) return
    if (!e.buttons) { soltar(e); return } // soltou fora da janela
    if (!a.moveu) {
      const dx = Math.abs(e.clientX - a.x0)
      // com o dedo, um gesto mais vertical é rolar a página; com o mouse não existe essa dúvida
      if (e.pointerType === 'mouse' ? dx < 3 : dx < 6 || dx < Math.abs(e.clientY - a.y0)) return
      nav.setPointerCapture(e.pointerId); comecar(a)
    }
    // aqui só se anota para onde ir; quem desenha é o seguir()
    const meio = e.clientX - a.esq
    a.alvo = Math.max(a.min, Math.min(a.max, meio - a.meia))
    if (a.folga == null) { a.folga = a.x - a.alvo; a.ref = a.alvo; a.andou = a.t }
    let perto = 0
    a.centros.forEach((c, i) => { if (Math.abs(c - meio) < Math.abs(a.centros[perto] - meio)) perto = i })
    a.dia = Number(dias[perto].dataset.dia)
  })
  nav.addEventListener('pointerup', soltar)
  nav.addEventListener('pointercancel', soltar)
  nav.addEventListener('click', (e) => { if (engolir) { engolir = false; e.stopPropagation() } }, true)
}
function ligar(v, c) {
  ctx = c; vistaAtual = v; arrasto = null
  pintarTopo(partes(), false)
  ligarArrasto(ctx.$('.lic-dias', v))
  const painel = ctx.$('#lic-painel', v); if (painel) ligarFiltro(painel)
  v.addEventListener('click', (e) => {
    const alvo = (s) => e.target.closest(s)
    const li = alvo('.lic')
    if (alvo('.lic-check')) {
      const id = li.dataset.id, vai = !S.feitas.has(id)
      vai ? S.feitas.add(id) : S.feitas.delete(id)
      marcada = lugar(li)
      alvo('.lic-check').setAttribute('aria-checked', vai); li.classList.toggle('feita', vai)
      pintarTopo(partes())
      // a lição fica um instante riscada no lugar antes de ir para o grupo dela: dá para ver o que foi marcado
      clearTimeout(tPintar); tPintar = setTimeout(recolher, ctx.parado ? 0 : 420)
    } else if (alvo('.lic-abre')) {
      const id = li.dataset.id, abrir = S.aberta !== id
      const antes = S.aberta && ctx.$(`.lic[data-id="${S.aberta}"]`, v)
      if (antes) { dobrar(ctx.$('.lic-det', antes), false); ctx.$('.lic-abre', antes).setAttribute('aria-expanded', 'false') }
      S.aberta = abrir ? id : null
      dobrar(ctx.$('.lic-det', li), abrir); alvo('.lic-abre').setAttribute('aria-expanded', abrir)
    } else if (alvo('.lic-g')) {
      const b = alvo('.lic-g'), id = b.dataset.grupo
      S.grupos[id] = !S.grupos[id]
      b.setAttribute('aria-expanded', S.grupos[id]); dobrar(ctx.$(`#grupo-${id}`, v), S.grupos[id])
    } else if (alvo('[data-dia]')) {
      irParaDia(Number(alvo('[data-dia]').dataset.dia))
    } else if (alvo('#lic-filtrar')) {
      const b = alvo('#lic-filtrar')
      if (ctx.E.modo === 'cel') { ctx.abrirFolha('Filtrar', filtroHtml(), b); ligarFiltro(ctx.$('#folha-lista')) }
      else { S.painel = !S.painel; mostrar(painel, S.painel); b.setAttribute('aria-expanded', S.painel) }
    } else if (alvo('[data-limpar]') && !alvo('#lic-painel')) limparFiltro()
  })
  v.addEventListener('input', (e) => { if (e.target.matches('[data-nota]')) S.notas[e.target.dataset.nota] = e.target.value })
}
addEventListener('resize', () => { if (vistaAtual?.isConnected) pintarTopo(partes(), false) })

window.lpAlas = { ...window.lpAlas, licoes: { html, ligar } }
}
