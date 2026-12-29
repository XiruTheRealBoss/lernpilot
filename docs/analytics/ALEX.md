# Alex organiza os avisos

Estado em 29/12/2026: **proposta com uma primeira fatia pronta**. O Icaro escolheu usar IA no servidor. Os detalhes desta página ainda precisam da aprovação dele e da revisão do João. O Alex só organiza; ele não é tutor e não conversa.

## O que já funciona e o que falta

| Parte | Estado |
| --- | --- |
| Tela de Avisos da demo em grupos, com correção e botão de desligar | Pronta. Funciona por regras, no aparelho |
| Ordem adaptada ao aluno (provas marcadas e matérias abaixo da meta) | Pronta na demo. A matéria abaixo da meta é um exemplo fictício fixo |
| Rota `POST /api/v1/alex/notices`, com validação e limites | Pronta. Testada com um modelo simulado |
| Provedor de IA de verdade | **Falta.** Sem ele, a rota responde uma lista vazia e valem as regras |
| Avisos na conta e chamada da rota pelo app | **Faltam.** A conta ainda não tem avisos, e a demo continua sem rede |

## O que ele lê

| Dado | Para quê | Sai do aparelho? |
| --- | --- | --- |
| Texto, matéria e data do aviso | Escolher grupo, motivo e prazo | Sim, para o servidor e, no futuro, para o provedor de IA |
| Provas que o aluno marcou | Mostrar primeiro a matéria com prova em até 14 dias | Não |
| Média e meta por matéria, de [Meu progresso](PROGRESS.md) | Mostrar primeiro a matéria abaixo da meta | Não |
| Correções do aluno e botão ligado/desligado | Respeitar a escolha dele | Não |

Só são usados dados que o app já tem. A turma fica de fora porque o app ainda não a conhece. O contrato recusa qualquer campo a mais, como nome, professor, nota ou e-mail.

O servidor também tira e-mails, links, telefones e CPF do texto antes de passar para o modelo. **Nomes escritos dentro do aviso não são detectados.** Por isso, só entram avisos fictícios até a revisão de privacidade.

## O que ele decide

1. **Grupo:** Para fazer, Fique sabendo ou Divulgação. "Já passou" é calculado no aparelho, pela data.
2. **Motivo:** um código de uma lista fixa, como `exam` ou `payment`. O app troca o código por uma frase nossa. A IA nunca escreve texto para o aluno, então um aviso malicioso não consegue pôr uma frase na tela, e as frases podem ser traduzidas.
3. **Prazo:** a IA aponta as palavras do aviso onde está o prazo. O servidor confere se elas estão mesmo no texto, e o nosso código lê a data. Na dúvida, o aviso fica sem prazo.
4. **Ordem:** primeiro o prazo mais próximo. No mesmo dia, primeiro a matéria que importa agora para o aluno. Isso é calculado no app, sem IA.

Limites que a IA não ultrapassa:

- Aviso com palavras como prova, entrega ou pagamento nunca vai para Divulgação por decisão da IA.
- Resposta inválida, erro, demora acima de 8 segundos ou modelo ausente: valem as regras do app.
- Nenhum aviso some. Cada um aparece em exatamente um grupo.
- Provas e Lições não dependem dos grupos: mudar um aviso de grupo não tira a prova nem a tarefa de lá.

## O que o aluno vê

"Para fazer" e "Fique sabendo" ficam abertos. "Já passou" e "Divulgação da escola" ficam dobrados, com a quantidade. Cada aviso é uma linha com o começo do texto, a data e, se houver, o prazo e uma dica como "Você tem prova desta matéria em 3 dias." Ao tocar, aparecem o texto inteiro, o motivo e o seletor de grupo. O Início mostra só a contagem, sem a divulgação.

## Como o aluno corrige ou desliga

- **Corrigir:** cada aviso tem um seletor de grupo. A escolha vale para aquele aviso e ganha das regras e da IA.
- **Desligar:** o botão "Alex organiza os avisos" volta para a lista simples, com tudo, do mais novo para o mais antigo.
- **Apagar:** as escolhas ficam no aparelho e somem com "Apagar dados deste perfil".

As correções não treinam nada e não são enviadas.

## Servidor

Exige sessão, CSRF e o cabeçalho com a conta esperada. Aceita até 5 avisos por pedido, 10 pedidos por minuto por conta e um pedido por vez. Não grava nada, e o log só tem rota, status e duração. O adaptador do provedor precisa cancelar a chamada de verdade quando o tempo acabar. O Codex revisou a arquitetura e o código.

## Decisões em aberto

1. **O que o Alex sabe do aluno.** Proposta: só provas marcadas, médias, metas e as correções. Incluir a turma exige pedir um dado novo.
2. **Provedor de IA.** Precisa aceitar um app com menores e não treinar com os dados. Custo e chave também dependem de aprovação.
3. **Antes de ligar com avisos reais:** autorização dos pais, atualização da política de privacidade e revisão com adultos responsáveis, como pede a [Constitution](../CONSTITUTION.md).

Código: `src/modules/alex/`, `src/shared/contracts/alex.ts` e `server/alex/notices.ts`. Textos da tela: `src/modules/alex/alexText.ts`.
