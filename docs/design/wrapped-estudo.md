# Estudo: "Wrapped" do ano letivo no Lernpilot

Base: `origin/design-site` em 12/12/2026 (commit b4c9739). A cópia local `lernpilot-sem-ia/site` está atrás dessa versão.

## Resposta curta

**Dá para fazer.** 6 dos 10 cartões saem dos dados que o aparelho já guarda, quase todos do boletim do Lyceum, que traz as médias dos dois semestres. Os outros precisam que o app comece a guardar algumas datas, e esses dados só existem a partir do dia em que a mudança for lançada. Por isso, eu começaria a guardar já: quem esperar até novembro de 2027 terá um Wrapped de um mês só.

## 1. O que o aparelho já guarda (`StudentData` em `lib/types.ts`)

| Dado | Onde | Serve para o ano? |
|---|---|---|
| Médias oficiais por semestre | `boletim[].official['1'\|'2']` | **Sim.** Comparar o 1º semestre com o 2º |
| Notas de cada avaliação (P, D, SM, R) | `boletim[].provas` | **Sim.** Contar provas, achar a maior nota e ver quem fez recuperação |
| Faltas e presença | `boletim[].attendance`, `subjects[].absences` | **Sim**, é o total do ano |
| Notas do Classroom com data | `grades[]` (`date` = updateTime) | Em parte: só as últimas ~60 lições por turma |
| Lições e se foram entregues | `tasks[]` (`done`, `delivered`, `due`) | Em parte: até 60 por turma, e **sem a data da entrega** |
| Provas planejadas pelo aluno e os temas marcados | `study.exams[]` (`date`, `topics[].done`) | Sim, desde que o aluno tenha usado |
| Treinos de Matemática | `study.evidence[]` (`occurredAt`, pontos) | Sim, com data |
| Fotos das provas feitas | IndexedDB (`exam-photos.ts`, `date`) | Sim, é possível contar |
| Avisos | `notices[]` | **Não.** Só os 15 mais recentes por turma, e **não há registro de "lido"** |
| Agenda | `events[]` | **Não.** Só de 14 dias atrás até 90 dias à frente |

Cuidado: `applySync` **substitui** tudo o que vem de cada fonte. O que o Classroom deixa de devolver some do aparelho, e nada acumula com o tempo.

### O que falta guardar

1. **`study.log`**: uma lista curta, só no aparelho, com os dias em que o aluno abriu o app (`'YYYY-MM-DD'[]`, no máximo 366 datas). Com ela dá para fazer a sequência de dias seguidos.
2. **Data da entrega**: gravar `deliveredAt` a partir do `updateTime` da submissão, quando o `state` for `TURNED_IN`. Também acumular num contador do ano (`study.year.delivered`), que precisa sobreviver ao `applySync`.
3. **Avisos lidos**: um `study.noticesRead: string[]` (ids), preenchido quando o aluno abre um aviso. Hoje o app não sabe disso.
4. **Foto do boletim no fim de cada semestre**: copiar `official` e a média geral para `study.year`. Assim o cartão continua certo mesmo se o Lyceum mudar ou o aluno se desconectar.

Todos esses dados ficam em `study`, que já é só local e que `applySync` não apaga. Nada vai para o servidor, então não é preciso pedir nada ao Codex.

## 2. Cartões propostos

| # | Cartão | De onde sai | Dá hoje? |
|---|---|---|---|
| 1 | **Média do ano**: a média de todas as matérias | `yearAverage` de cada matéria (`boletim.ts`) | Sim |
| 2 | **Média que mais subiu**: a matéria com o maior aumento do 1º para o 2º semestre | `semesterStatus` do semestre 1 comparado com o do 2 | Sim, com Lyceum |
| 3 | **Matérias mais fortes**: até 3, só as que estão na meta ou acima | `yearAverage` de cada matéria | Sim |
| 4 | **Provas feitas**: total de P1, P2… com nota, e a maior nota | `boletim[].provas` com códigos `P\d+_` e `grade !== null` | Sim |
| 5 | **Presença**: "você foi a 96% das aulas" | `attendance.presence` | Sim |
| 6 | **Lições entregues** | `tasks` com `delivered` | Em parte: só as que o Classroom ainda mostra. Precisa do item 2 |
| 7 | **Estudo por conta própria**: provas planejadas, temas marcados e treinos | `study.exams`, `study.evidence` | Sim, mas não aparece para quem não usou |
| 8 | **Sequência de dias** usando o app | `study.log` | Não. Precisa do item 1 |
| 9 | **Avisos lidos** | `study.noticesRead` | Não. Precisa do item 3 |
| 10 | **Mês mais forte**: o mês com a maior média | `gradeTimeline` | Em parte: só com as notas do Classroom que ainda aparecem |

Para um MVP agora: os cartões 1, 2, 3, 4, 5 e 7, mais um cartão de abertura e um de encerramento. Os cartões 6, 8 e 9 entram depois que o app começar a guardar os dados novos.

Se faltar dado, o cartão não aparece. Nunca mostrar "0 dias seguidos" nem "a matéria que mais caiu": o Wrapped celebra o que deu certo, e o boletim já mostra o resto.

## 3. Cuidados

- **Alunos menores de idade:** nada de ranking contra colegas e nada de comparação com a turma, até porque o app nem tem esses dados. Os textos devem incentivar, sem envergonhar quem foi mal. Uma média baixa vira algo como "o que dá para melhorar", nunca uma manchete.
- **Só no aparelho:** o Wrapped é calculado no navegador a partir do `store`, sem chamada a servidor e sem analytics. Os dados novos (seção 1) ficam em `study`, que já é local.
- **Sem IA:** os textos são modelos fixos preenchidos com números ("Sua média em {matéria} subiu {x} pontos"). Não há texto gerado.
- **Compartilhar sem expor nota:** a imagem compartilhável é montada só com os cartões que o aluno marcar, e **as notas vêm desligadas por padrão**. O app oferece versões sem número ("Física foi seu destaque"). A imagem é gerada no aparelho, com canvas e `navigator.share` ou download, sem upload. Também não pode aparecer o nome completo, o login nem o nome da escola, a não ser que o aluno escolha.
- **Reduced-motion:** com `prefers-reduced-motion`, os cartões trocam sem animação, os números aparecem prontos (sem contagem animada) e nada passa sozinho. O app já usa `motion-reduce:` do Tailwind (veja `ProvasFeitas.tsx`). Os cartões devem passar com toque e com as setas do teclado, cada cartão é uma região com título lido pelo leitor de tela, e o botão de pular fica sempre visível.
- **Demo:** o `demoData` já tem tudo o que os cartões 1 a 5 precisam, com 1º semestre oficial em Matemática e Física, notas do 2º semestre e recuperação em História. Dá para mostrar o Wrapped no `/demo` sem dado real.

## 4. O que os outros Wrappeds fazem (dezembro de 2026)

| Serviço | O que vale copiar | O que não serve para nós |
|---|---|---|
| **Spotify Wrapped** | Formato de stories (barrinhas no topo, toque para passar), um número gigante por tela, lista "top 5" e cartões finais feitos para os stories do Instagram | "Audio Twin" e comparações com outras pessoas: isso pede dados de outros alunos |
| **Strava Year in Sport** | Começa com cartões "colecionáveis" e soma totais da vida toda | Mapas e cidades: dado de localização, nunca para menores |
| **Duolingo Year in Review** | Totais de XP, minutos e lições, e a sequência de dias como estrela da história | Bônus por compartilhar: não queremos empurrar o aluno a postar |
| **Apple Music Replay** | Comparar com o período anterior ("voltou a ouvir", "subiu") cansa menos que só totais | Nada |
| **Guias de UX** ([uxdesign.cc](https://uxdesign.cc/before-you-ship-your-wrapped-this-year-a0a47ee191f8)) | Antes de lançar, conferir o que cada cartão revela; deixar editar o que se compartilha; testar o fluxo de compartilhar (o do Strava já abriu tela branca) | Nada |

Uma troca que não está na tabela: no lugar da "personalidade" do Spotify, o Lernpilot usa um cartão de "estilo" escolhido por uma regra fixa.

## 5. Protótipo (só no `/demo`)

No branch `design/wrapped-estudo` há uma tela `/wrapped`, aberta pelo botão laranja "Ver seu ano letivo (prévia)" na Central da demo. Fora da demo, a tela volta para a Central.

- `lib/wrapped.ts`: `wrappedCards(data)` devolve só os cartões que têm dado. A lista de "mais fortes" só inclui matérias com média igual ou acima da meta. Com o `demoData` saem 8 cartões: abertura, Física e Matemática como as mais fortes, 9 provas, Física subiu 9,0 → 9,2, média do ano 6,6, 93% de presença, estilo "Virada do ano" e o resumo. O cartão 7 (estudo por conta própria) ainda não entrou.
- **Identidade "diário de bordo":** o ano é uma viagem de avião, e cada cartão é um lugar dela que ocupa a tela inteira. A ordem é a de um voo de verdade, do amanhecer na pista até o pouso à noite. Os desenhos ficam em `components/WrappedScenes.tsx`.

  | Cartão | Lugar | Animação |
  |---|---|---|
  | Abertura | Pista ao amanhecer, com o avião do logo em 3D contra o sol | O sol nasce, o avião pousa e vira de lado; a sombra só aparece perto do chão |
  | Mais fortes | Saguão, com o painel de partidas e o avião parado do lado de fora | Letras giram e param uma a uma |
  | Provas | Página do passaporte | Um carimbo por prova, caindo um depois do outro |
  | Mais subiu | Decolagem, da nota do 1º semestre até a do 2º | O avião sobe e deixa o rastro |
  | Média | Cabine de comando (a meta é a marca laranja do altímetro) | O ponteiro sobe enquanto o número conta |
  | Presença | Lugar na janela | A persiana abre até a porcentagem de presença |
  | Lições entregues | Esteira de bagagem (só com 5 ou mais entregas; a demo não tem) | As malas chegam |
  | Estilo | Uniforme com o broche de asas (brevê) | O broche é preso no peito |
  | Resumo | Cartão de embarque (FEV → DEZ) sobre a pista à noite | O cartão entra na tela |

  O progresso no topo é uma rota tracejada, com o avião no cartão atual.
- Aviões: o da abertura é o modelo 3D do logo no mesmo estilo cartunesco da intro do site (`components/landing-plane.tsx`, modelo leve `public/models/aviao-leve.glb`, 375 KB). O avião plano voa desde o primeiro instante e o 3D assume quando carrega; sem WebGL, sem rede, com rede lenta ou com economia de dados, o plano faz o pouso inteiro. No saguão e na decolagem é um avião de linha com as cores do Lernpilot.
- `pages/Wrapped.tsx`: os cartões passam sozinhos a cada 7,5 segundos, e também com toque nas laterais, setas, botões Voltar e Próximo, Esc para fechar e um botão de pausa. Com reduced-motion, a tela já abre pausada e sem animação.
- Resumo: notas, matérias e presença vêm **desligadas**, e só entram na imagem se o aluno marcar. "Compartilhar imagem" manda a imagem do cartão de embarque, sem nome e sem escola, desenhada no aparelho (`lib/passImage.ts`). Onde o navegador não compartilha arquivos, a imagem é baixada.
- Teste novo em `scripts/selftest-study.ts`.

## 6. Próximos passos sugeridos

1. Começar já a gravar `study.log` e `deliveredAt`/contador (seção 1, itens 1 e 2). É uma mudança pequena e permite ter o ano inteiro no fim de 2027.
2. Testar o protótipo com alunos de verdade e ajustar os textos.
3. Testar em celular de verdade, principalmente a folha de compartilhar.
4. Mostrar o botão para todos em dezembro, não só na demo.
