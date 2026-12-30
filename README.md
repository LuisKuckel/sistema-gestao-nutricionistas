# Sistema de Gestão para Nutricionistas

Sistema de gestão para nutricionistas organizarem a rotina do consultório sem planilha e sem depender da memória: pacientes, agenda de consultas, retornos e financeiro.

Este repositório tem **duas peças separadas**, pensadas para dois subdomínios:

| Pasta | O que é | Subdomínio sugerido |
|---|---|---|
| [`demo/`](demo/) | Demo de prospecção com dados fictícios e personalização por URL (nome, cidade, Instagram e cor da profissional) | `demo.seudominio.com.br` |
| [`app/`](app/) | **Produto real**: login, cadastro de pacientes, agenda e financeiro, com dados de verdade no banco | `app.seudominio.com.br` |

Tudo roda no **plano gratuito da Cloudflare**: site estático + Worker (API) + banco D1 (SQLite).

## Estrutura

```
demo/                  demo de prospecção (estática, sem build)
  index.html
  css/styles.css
  js/data.js           dados fictícios de demonstração
  js/app.js            lógica da demo (personalização, telas, mensagens)
app/                   produto real
  public/              frontend estático (HTML/CSS/JS, sem framework)
    index.html
    css/app.css
    js/api.js          cliente da API + helpers (dinheiro, datas, escape)
    js/app.js          telas: login, painel, pacientes, agenda, financeiro
  src/                 API no Cloudflare Worker
    index.js           rotas /api/* (dashboard, pacientes, consultas, pagamentos)
    auth.js            senha (PBKDF2) e sessão por cookie
    http.js            respostas JSON e validações
  migrations/          schema do banco D1 (SQL versionado)
  wrangler.toml        configuração do Worker + binding do D1
docs/roadmap.md        próximas melhorias
```

## O produto real (v1)

- **Conta e login** — cadastro da nutricionista (nome, e-mail, senha), login, logout, sessão de 30 dias em cookie HttpOnly. Senha guardada com PBKDF2-SHA256 (100 mil iterações, salt único); no banco fica só o hash do token de sessão.
- **Isolamento por conta** — toda consulta filtra pela dona da sessão; uma nutricionista nunca vê dados de outra.
- **Pacientes** — cadastrar, buscar, ficha completa, editar e excluir (nome, WhatsApp, e-mail, nascimento, objetivo, alergias, observações, status, peso inicial/atual).
- **Agenda** — agendar consulta (presencial/online), próximas consultas, marcar realizada/cancelada, editar e excluir.
- **Financeiro** — lançamentos pagos/pendentes por paciente ou avulsos, marcar como pago, recebido no mês e a receber.
- **Painel** — pacientes ativos, consultas de hoje, recebido no mês, a receber e próximas consultas, tudo vindo do banco.

Planos alimentares completos e mensagens de WhatsApp dentro do produto são a próxima etapa (ver [roadmap](docs/roadmap.md)).

## Rodar localmente

### Demo

Abra `demo/index.html` no navegador (funciona direto do arquivo) ou sirva a pasta:

```
python3 -m http.server 8000 --directory demo
```

Personalização por URL (exemplo): `index.html?nome=Dra.%20Ana&cidade=Montes%20Claros&instagram=ana.nutri`

### Produto real

Pré-requisito: Node.js 18+.

```
cd app
npm install
npm run db:migrate:local   # cria o banco D1 local e aplica as migrations
npm run dev                # sobe Worker + frontend + D1 local
```

Abra o endereço que o Wrangler mostrar (geralmente `http://localhost:8787`), crie sua conta na tela de cadastro e use. O banco local fica em `app/.wrangler/` (fora do Git).

## Deploy na Cloudflare (gratuito)

Pré-requisitos: conta gratuita na Cloudflare e um domínio com o DNS na Cloudflare (para os subdomínios). Sem domínio, dá para publicar nos endereços `*.workers.dev` / `*.pages.dev` gratuitos e ligar os subdomínios depois.

### 1. Produto real (`app/`)

```
cd app
npx wrangler login
npx wrangler d1 create sistema-nutricionistas
```

O último comando imprime um `database_id`. Cole esse valor em `app/wrangler.toml`, no lugar de `PREENCHER_APOS_CRIAR_O_D1`. Depois:

```
npm run db:migrate:remote   # cria as tabelas no D1 de produção
npm run deploy              # publica Worker + frontend
```

Para ligar o subdomínio: no painel da Cloudflare, **Workers & Pages → sistema-nutricionistas → Settings → Domains & Routes → Add custom domain** → `app.seudominio.com.br`.

### 2. Demo (`demo/`)

A demo é só arquivos estáticos. Opção mais simples, via Cloudflare Pages:

```
npx wrangler pages deploy demo --project-name sistema-nutricionistas-demo
```

Depois, no painel: **Workers & Pages → sistema-nutricionistas-demo → Custom domains** → `demo.seudominio.com.br`.

### Limites do plano gratuito (relevantes aqui)

- **Workers**: 100 mil requisições/dia e 10 ms de CPU por requisição (arquivos estáticos não contam). Login/cadastro usam PBKDF2 de 100 mil iterações, que é o teto aceito pelo runtime e consome mais CPU que o restante; se um dia o login começar a falhar com erro 1102 no plano gratuito, as saídas são subir para o Workers Paid (US$ 5/mês) ou reduzir as iterações em `app/src/auth.js` (senhas antigas continuam valendo, pois o número fica gravado por usuário).
- **D1**: 5 GB de armazenamento no total, 5 milhões de linhas lidas/dia e 100 mil linhas escritas/dia — folga enorme para este uso.
- **Pages**: requisições estáticas ilimitadas, 500 deploys/mês.

## Roadmap

Ver [docs/roadmap.md](docs/roadmap.md).
