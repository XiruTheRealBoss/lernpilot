# Lernpilot

Atualizado em 2 de janeiro de 2027. Lições, provas, notas e avisos da escola num lugar só. Projeto de três estudantes, ainda em teste: **não é uma versão de produção, use só dados inventados**.

## O que já funciona

- **Demonstração** em `/demo`: roda só no navegador, com dados fictícios, sem conta e sem servidor.
- **Conta de teste** em `/account`, com servidor e banco locais: cadastro com confirmação por e-mail, nova senha por e-mail, lista de aparelhos conectados, lições, provas, notas, metas, progresso e exportação dos próprios dados.
- **Idiomas:** português, inglês, alemão e espanhol.

## Como abrir

Precisa de Node 24 e npm 11. Na primeira vez:

```powershell
git clone https://github.com/XiruTheRealBoss/lernpilot.git
cd lernpilot
npm ci
```

Para abrir só a demonstração, sem conta:

```powershell
npm run dev
```

Abra http://127.0.0.1:5174/. A demonstração fica em http://127.0.0.1:5174/demo (o endereço antigo `/?demo` ainda funciona). Para fechar, aperte Ctrl+C no terminal.

O passo a passo completo, com Docker, Supabase, API, contas de teste e como desligar tudo, está no [guia de início](docs/START_HERE.md). A configuração de uma cópia nova para o time está em [desenvolvimento em equipe](docs/TEAM_DEVELOPMENT.md).

## Testes

```powershell
npm run check
```

Esse comando roda lint, typecheck, os testes do app e os dois builds. Os outros têm comandos próprios:

| Comando | O que testa |
| --- | --- |
| `npm run test:server` | O servidor, por HTTP de verdade, com um provedor de mentira |
| `npm run test:e2e` | As telas no navegador, no computador e no celular |
| `npm run test:infrastructure` | Os scripts do ambiente local |
| `npm run test:database` | O banco local de verdade (precisa do Supabase ligado) |

O GitHub Actions roda as verificações em cada pull request para o `main`. O último resultado está na aba Actions, por isso este arquivo não repete números.

Mais detalhes: [validação](docs/VALIDATION.md), [segurança](docs/SECURITY.md), [arquitetura](docs/ARCHITECTURE.md) e [esquema do banco](docs/DATABASE_SCHEMA.md).

## Time

| Quem | Área |
| --- | --- |
| João | Núcleo, autenticação, interfaces, notas e Lyceum |
| Ícaro | School Hub, Google, Apple, tutor |
| Kita Dai | UI e design |
| João e Ícaro | Learning Analytics |
| Todos | Contratos, servidor, banco (RLS) e segurança: revisão em dupla |

Regras do repositório:

- Cada mudança tem uma issue, um branch próprio e um pull request, com revisão de outra pessoa do time.
- Ninguém faz push direto no `main`, nem force-push.
- Nada de senhas da escola, dados reais de alunos ou chaves secretas no código, nas issues ou nos logs.
- As outras regras, também para assistentes de programação, estão em [AGENTS.md](AGENTS.md).

## Fora desta fase

- Conexão real com Google e Apple. A leitura do Lyceum existe só no computador do aluno, vem desligada e depende de um acordo do time e da permissão escrita da escola.
- IA e tutor.
- Operação em produção.

O Gmail fica de fora. As fórmulas de nota de cada escola ainda são regras de demonstração, sem confirmação. A visão geral de notas em PDF não é um boletim oficial.

A documentação em `docs/` ainda está em alemão.
