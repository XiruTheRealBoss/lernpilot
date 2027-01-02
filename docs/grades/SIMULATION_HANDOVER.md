# Simulação de notas – handover de design e frontend

Estado: a lógica de cálculo está pronta e testada no branch `feat/grade-simulator` (`src/modules/grades/simulation.ts`). **A interface ainda não existe.**

**Responsabilidades**

| Pessoa | Responsabilidade |
|---|---|
| **Kitaday** | Conceito visual e, depois de aprovado pelo João Pedro, também a **implementação do frontend**. |
| **João Pedro**, com o Claude Code | Aprovação do conceito e controlo técnico final de qualidade. |

Legenda:
- 🎨 **Kitaday decide:** liberdade de design.
- 🔒 **Fixo:** requisito técnico ou de segurança que não pode mudar.

---

## 1. Objetivo e funcionamento

A simulação ajuda o aluno a planear. Responde a duas perguntas:

1. **„E se eu tirar…?“** O aluno digita notas hipotéticas em avaliações ainda pendentes, ou cria avaliações imaginárias (categoria, peso, nota). O app mostra a **média atual** e a **média simulada**, com a diferença (ex.: 7,20 → 7,60, +0,40).
2. **„Quanto preciso?“** O aluno escolhe **uma** avaliação e uma meta (ex.: 7,0). O app calcula a **menor nota permitida** que leva a média arredondada à meta. As respostas possíveis são:
   - „precisa de X“, mostrando também que a nota permitida logo abaixo não chega,
   - „já atingida“,
   - „impossível“, com o melhor resultado possível,
   - „preencha primeiro as outras avaliações pendentes“.

O cálculo usa o mesmo motor de notas do Centro de Notas. Nada é guardado nem enviado.

## 2. Posição proposta

- **Conta → Centro de Notas:** um cartão „Simulação de notas“ logo abaixo da lista de notas da disciplina e do período escolhidos. Só aparece quando existe um perfil de avaliação com cálculo.
- **Demo offline → Notas → Boletim:** o mesmo cartão, com um perfil fictício.

🎨 Se é cartão fixo, área recolhível ou separador próprio fica à tua escolha (pergunta 1).

## 3. Estrutura visual (rascunho, valores fictícios)

```
┌───────────────────────────────────────────────┐
│ Simulação de notas                [Limpar]    │
│ ⓘ Simulação não oficial. Baseada em regras     │
│   escolares ainda não confirmadas. Nada é      │
│   salvo nem enviado.                           │
├───────────────────────────────────────────────┤
│ Avaliações pendentes                           │
│  Prova C · Provas (50 %)        [ 8,0 ] ◉ alvo │
│  Trabalho 2 · Trabalhos (20 %)  [     ] ○ alvo │
│ [+ Avaliação hipotética]                       │
│  (Categoria ▾) (Peso) (Nota)  ✕               │
├───────────────────────────────────────────────┤
│ Média atual          7,20  (provisória, 80 %)  │
│ Média simulada       7,60  ▲ +0,40             │
├───────────────────────────────────────────────┤
│ Quanto preciso?                                │
│ Meta [ 7,0 ]  em: Prova C ▾                    │
│ → Você precisa de 6,25 em Prova C.             │
│   Com 6,24 a média seria 6,99.                 │
└───────────────────────────────────────────────┘
```

O conteúdo é obrigatório 🔒, o layout é livre 🎨. São obrigatórios os blocos aviso, avaliações pendentes e hipotéticas, média atual e simulada e „Quanto preciso?“, assim como a informação de cada estado (tabela na secção 4). Ordem, agrupamento, espaçamentos, ícones e animações ficam por tua conta.

## 4. Fluxo do aluno

1. Abre o Centro de Notas, escolhe a disciplina e o período e vê as suas notas reais.
2. No cartão de simulação vê as avaliações pendentes e digita uma nota hipotética. A média simulada atualiza logo.
3. Opcionalmente adiciona uma „avaliação hipotética“ (categoria, peso, nota) ou remove-a.
4. Em „Quanto preciso?“ digita a meta e escolhe uma avaliação. Vê a nota necessária, ou „já atingida“ ou „impossível“.
5. „Limpar“ apaga tudo. Mudar de disciplina ou de período, ou recarregar a página, também apaga tudo.

Textos por estado (rascunho, 🎨 podes reescrever o tom, mas a informação é 🔒):

| Estado (`requiredGrade`) | Informação obrigatória |
|---|---|
| `required` | nota necessária, avaliação, e que a nota permitida logo abaixo (`belowGrade` → `belowAverage`) não chega |
| `reached` | que a meta é atingida mesmo com a nota mínima |
| `impossible` | que não dá e qual é o máximo possível (`bestGrade` → `bestAverage`) |
| `unavailable` + `other_pending` | que é preciso preencher (hipoteticamente) as outras avaliações pendentes |
| `unavailable` (outros) | que não é possível calcular por causa do perfil |
| `invalid` | erro junto ao campo (ex.: nota entre 0 e 10 nos passos permitidos) |
| `provisional: true` | rótulo „provisória“ e a percentagem coberta (`includedWeightPercent`) |

## 5. As quatro perguntas abertas (🎨 decides tu)

1. **Posição:** cartão logo abaixo da lista de notas, área recolhível ou separador próprio „Simulação“?
2. **Marca de „hipotético“:** que cor ou estilo distingue valores simulados das notas reais? Já existe um token para isso, ou criamos um?
3. **„Quanto preciso?“:** no mesmo cartão ou num cartão separado?
4. **Apresentação do passo de nota:** como mostrar ao aluno qual é o passo usado (ex.: „notas de 0,5 em 0,5“) e porque a nota necessária pode ter várias casas decimais?

## 6. Precisão da nota: 🔒 regra técnica, não é decisão de design

- O passo usado em „Quanto preciso?“ (parâmetro `step` de `requiredGrade`) tem de seguir os **passos de nota permitidos**. **Não é uma escolha livre do aluno nem do design.**
- Hoje o contrato da API (`decimal` em `src/shared/contracts/grading.ts`) permite notas com até **4 casas decimais**, e o perfil de avaliação **ainda não tem um campo** para um passo próprio da escola. Por isso, o passo válido hoje é **0,0001** (o valor por defeito).
- Se uma escola só der notas em passos maiores (ex.: 0,5 ou 0,1), esse passo tem de vir das regras confirmadas da escola, num campo do perfil. Esse campo exige uma alteração própria do contrato e da base de dados, com aprovação separada. **Não pode ser um seletor na interface.**
- O mesmo passo vale para validar as notas hipotéticas digitadas.
- A interface pode decidir **como apresentar** o passo (pergunta 4), mas não **qual** é.

## 7. Responsivo, modo escuro e acessibilidade (🔒 mínimos, 🎨 execução)

- **Responsivo:** mobile primeiro (375 px), mais tablet (768 px) e desktop (1440 px). Sem scroll horizontal. Alvos de toque com pelo menos 44 × 44 px.
- **Modo escuro:** só com os tokens existentes (`bg-card`, `text-texto`, `text-texto-suave`, `border-borda`, `primaria`) ou com tokens novos definidos para os dois temas. Contraste mínimo WCAG AA (4,5 : 1 para texto).
- **Teclado:** todos os campos e botões alcançáveis em ordem lógica, com foco visível. A escolha do „alvo“ é um grupo de rádio com rótulo.
- **Leitor de ecrã:** todos os campos com rótulo. Os resultados são anunciados com `aria-live="polite"`. A diferença usa seta e sinal (▲ +0,40), **nunca só cor**.
- **Movimento:** animações apenas sem `prefers-reduced-motion`.
- **Idioma:** textos em português, números no formato pt-BR (vírgula decimal).

## 8. Liberdade de design vs. limites técnicos

### 🎨 A Kitaday decide
- Posição e forma do cartão (perguntas 1 e 3).
- Cores, estilo e ícone de „hipotético“ (pergunta 2).
- Como apresentar o passo de nota (pergunta 4).
- Tipografia, espaçamentos, ordem dos blocos, microcopy e tom.
- Animações (respeitando o movimento reduzido).
- Componentes visuais: reutilizar `DesignUi` ou propor novos.

### 🔒 Fixo (não muda)
- **Nada é guardado nem enviado:** sem servidor, sem `gradingClient`, sem `fetch`, sem `localStorage`/`sessionStorage`, sem cookies, sem telemetria. O estado da simulação vive só em estado React.
- **Reset obrigatório** ao recarregar, ao mudar de disciplina, ao mudar de período e com „Limpar“.
- **Aviso sempre visível:** „Simulação não oficial, baseada em regras escolares ainda não confirmadas. Nada é salvo nem enviado.“ O texto pode ser reformulado, mas não pode ser escondido nem fechado.
- **Simulado ≠ real:** valores simulados nunca podem parecer notas guardadas. A média atual e a média simulada aparecem sempre separadas.
- **A matemática não muda:** todos os números vêm de `simulation.ts`. A interface não arredonda nem recalcula por conta própria; só formata para pt-BR.
- **Passo de nota** conforme a secção 6.
- **„Quanto preciso?“ vale para uma só avaliação de cada vez.** As outras notas hipotéticas entram no cálculo e isso tem de estar indicado.
- **Sem alterações** a `engine.ts`, a `simulation.ts` (salvo acordo prévio), à API, ao servidor, à base de dados, à lógica antiga do protótipo ou às integrações.

## 9. Indicações técnicas para a implementação

- **API da lógica** (`src/modules/grades/simulation.ts`):
  - `simulationBase(data: GradingResult)` devolve a base ou `null`. Se for `null`, o cartão não aparece.
  - `simulateGrading(base, scenario)` devolve `{ current, simulated, delta, problems }`.
  - `requiredGrade(base, scenario, slot, target, step?)` devolve o resultado do estado (secção 4).
  - `Scenario = { pending: { [gradeId]: nota | null }, extra: HypotheticalGrade[] }`. Começa com `emptyScenario`.
- **Conta:** o `GradeCenterView` já recebe `data?: GradingResult` e `scopeKey`. Proposta: um componente novo `GradeSimulator` com `key={scopeKey}`, para que o estado reinicie quando muda a disciplina, o período ou os dados.
- **Demo:** `GradeDemo.tsx` usa um perfil fictício próprio. A lógica antiga da demo fica inalterada.
- **Testes obrigatórios no PR:**
  - teste de componente: os estados da secção 4, o reset (Limpar, mudança de disciplina e de período) e o teclado;
  - teste de componente de privacidade: ao simular, nenhuma chamada a `fetch` nem ao `gradingClient`, e storage e cookies inalterados;
  - E2E na demo: inserir uma nota, ver a média simulada e a nota necessária; durante a simulação nenhum pedido de rede; depois de recarregar, tudo vazio.
- **Antes do PR, localmente:** `npm run check`, `npm run test:server`, `npm run test:infrastructure` e `E2E_PREVIEW=1 npx playwright test`. **Atenção:** a CI do GitHub só corre em PRs contra `main`. Um PR contra `feat/grade-simulator` **não** dispara a CI automaticamente.

## 10. Fluxo de trabalho

1. A Kitaday responde às 4 perguntas e mostra o conceito visual, por texto, esboço ou Figma.
2. O João Pedro aprova o conceito.
3. A Kitaday cria `feat/grade-simulator-ui` a partir de `feat/grade-simulator` e implementa o frontend.
4. Quando terminar, abre um Pull Request de `feat/grade-simulator-ui` **contra `feat/grade-simulator`**, não contra `main`.
5. O João Pedro e o Claude Code fazem o controlo técnico final: todos os testes no commit final, a prova de que nada é guardado nem enviado na interface real, a revisão de código e a revisão matemática.
6. Merge em `main` só com aprovação explícita do João Pedro.
