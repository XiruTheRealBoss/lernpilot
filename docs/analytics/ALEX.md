# Alex organiza os avisos

Estado em 29/12/2026: **primeira fatia pronta na demo**. O Icaro decidiu que esta parte roda no aparelho do aluno, por regras, sem IA. Um provedor de IA só entra quando sair o Alex tutor. Aqui o Alex só organiza; ele não é tutor e não conversa.

## O que já funciona e o que falta

| Parte | Estado |
| --- | --- |
| Tela de Avisos da demo em grupos, com correção e botão de desligar | Pronta |
| Ordem adaptada ao aluno (provas marcadas e matérias abaixo da meta) | Pronta na demo. A matéria abaixo da meta é um exemplo fictício fixo |
| Avisos na conta | **Faltam.** A conta ainda não tem avisos |

## O que ele lê

| Dado | Para quê |
| --- | --- |
| Texto, matéria e data do aviso | Escolher grupo, motivo e prazo |
| Provas que o aluno marcou | Mostrar primeiro a matéria com prova em até 14 dias |
| Média e meta por matéria, de [Meu progresso](PROGRESS.md) | Mostrar primeiro a matéria abaixo da meta |
| Correções do aluno e botão ligado/desligado | Respeitar a escolha dele |

O Alex não envia nada disso: a conta é feita no aparelho. Só são usados dados que o app já tem. A turma fica de fora porque o app ainda não a conhece.

## O que ele decide

1. **Grupo:** Para fazer, Fique sabendo ou Divulgação, por palavras do aviso. "Já passou" é calculado pela data.
2. **Motivo:** um código de uma lista fixa, como `exam` ou `payment`. O app troca o código por uma frase nossa, que pode ser traduzida.
3. **Prazo:** só vale uma data que está na mesma frase do pedido. Na dúvida, o aviso fica sem prazo.
4. **Ordem:** primeiro o prazo mais próximo. No mesmo dia, primeiro a matéria que importa agora para o aluno.

Garantias:

- Aviso com palavras como prova, entrega ou pagamento nunca vai sozinho para Divulgação.
- Nenhum aviso some. Cada um aparece em exatamente um grupo.
- Provas e Lições não dependem dos grupos: mudar um aviso de grupo não tira a prova nem a tarefa de lá.

Limite: as regras procuram palavras em português. Um pedido escrito de um jeito que elas não conhecem vai para "Fique sabendo", e o aluno pode mudar o grupo.

## O que o aluno vê

"Para fazer" e "Fique sabendo" ficam abertos. "Já passou" e "Divulgação da escola" ficam dobrados, com a quantidade. Cada aviso é uma linha com o começo do texto, a data e, se houver, o prazo e uma dica como "Você tem prova desta matéria em 3 dias." Ao tocar, aparecem o texto inteiro, o motivo e o seletor de grupo. O Início mostra só a contagem, sem a divulgação.

## Como o aluno corrige ou desliga

- **Corrigir:** cada aviso tem um seletor de grupo. A escolha vale para aquele aviso e ganha das regras.
- **Desligar:** o botão "Alex organiza os avisos" volta para a lista simples, com tudo, do mais novo para o mais antigo.
- **Apagar:** as escolhas ficam no aparelho e somem com "Apagar dados deste perfil".

## Decisões em aberto

1. **O que o Alex sabe do aluno.** Proposta: só provas marcadas, médias, metas e as correções. Incluir a turma exige pedir um dado novo.
2. **Antes de usar avisos reais:** autorização dos pais, atualização da política de privacidade e revisão com adultos responsáveis, como pede a [Constitution](../CONSTITUTION.md).

Código: `src/modules/alex/`. Textos da tela: `src/modules/alex/alexText.ts`.
