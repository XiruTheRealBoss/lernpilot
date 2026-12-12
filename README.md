# Lernpilot

Atualizado em 12 de dezembro de 2026. A versão comum do app está no `main` desde o PR #11 (consolidação: Learning Analytics LA1 e LA2.1, gestão de notas NC1, design unificado, correção de sessão Q3 e o menu novo). Ainda não é uma versão de produção: use só dados inventados.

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

Abra http://127.0.0.1:5174/. A página inicial é a landing do Kitaday. A demonstração offline abre em http://127.0.0.1:5174/demo (o endereço antigo `/?demo` ainda funciona). Para fechar, aperte Ctrl+C no terminal.

O passo a passo completo, com Docker, Supabase, API, contas de teste e como desligar tudo, está no [guia de início](docs/START_HERE.md). A configuração de uma cópia nova para o time está em [desenvolvimento em equipe](docs/TEAM_DEVELOPMENT.md).

## Testes

```powershell
npm run check
```

Esse comando roda lint, typecheck, os testes de unidade e os dois builds. Os testes do servidor, da infraestrutura, do banco local e do navegador têm comandos próprios em `package.json`. O GitHub Actions roda as verificações em cada pull request e no `main`.

No PR #11 passaram 176 testes de unidade, 33 do servidor, 14 de infraestrutura e 17 de navegador (desktop e celular). Os relatórios estão em [validação](docs/VALIDATION.md), [segurança](docs/SECURITY.md), [arquitetura](docs/ARCHITECTURE.md) e [esquema do banco](docs/DATABASE_SCHEMA.md).

## Time

| Quem | Área |
| --- | --- |
| Iniciador do projeto | Notas, Lyceum, PDF, gerador de provas |
| Icaro | School Hub, Google, Apple, tutor |
| Kitaday | UI e design |
| Iniciador + Icaro | Learning Analytics |
| Todos | Contratos, servidor, banco (RLS) e segurança: revisão em dupla |

Regras do repositório:
- Mudanças entram por pull request, com revisão de outra pessoa do time.
- Ninguém faz push direto no `main`.

## Fora desta fase

Ainda não fazem parte do app:
- Integrações reais com Lyceum, Google e Apple;
- IA;
- PDF;
- Operação em produção.

O Gmail fica de fora. As fórmulas de nota de cada escola ainda são regras de demonstração, sem confirmação.

A documentação em `docs/` ainda está em alemão.
