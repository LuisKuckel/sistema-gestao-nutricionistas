# Sistema de Gestão para Nutricionistas

Sistema de gestão para nutricionistas organizarem a rotina do consultório sem planilha e sem depender da memória: pacientes, planos alimentares com a tabela TACO, agenda de consultas, mensagens de WhatsApp e financeiro.

Este repositório tem **duas peças separadas**, pensadas para dois subdomínios:

| Pasta | O que é | Subdomínio sugerido |
|---|---|---|
| [`demo/`](demo/) | Demo de prospecção com dados fictícios e personalização por URL (nome, cidade, Instagram e cor da profissional) | `demo.seudominio.com.br` |
| [`app/`](app/) | **Produto real**: login, pacientes, planos alimentares (TACO), agenda, mensagens e financeiro, com dados de verdade no banco | `app.seudominio.com.br` |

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
    js/app.js          telas: login, painel, pacientes, agenda, financeiro, senha
    js/plans.js        telas de planos alimentares (lista, ficha, editor)
    js/messages.js     tela de mensagens de WhatsApp + histórico
  src/                 API no Cloudflare Worker
    index.js           rotas /api/* (dashboard, pacientes, consultas, pagamentos)
    plans.js           planos alimentares + busca na base TACO
    messages.js        modelos de mensagem de WhatsApp + histórico
    password-reset.js  recuperação de senha por e-mail (Resend)
    auth.js            senha (PBKDF2) e sessão por cookie
    http.js            respostas JSON e validações
  data/taco-foods.json base TACO (597 alimentos) embutida no Worker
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
- **Planos alimentares completos** — montar plano por paciente com refeições, horários e alimentos buscados na **tabela TACO** (597 alimentos, busca sem acento), quantidades em gramas, cálculo automático de calorias e macros por item, refeição e dia, metas diárias (kcal, proteína, carboidrato, lipídios e água) com barra de progresso, alerta quando um alimento pode conter uma alergia cadastrada da paciente, duplicar, arquivar e enviar o plano formatado no WhatsApp (ou copiar o texto). Cada item guarda um retrato (snapshot) dos valores TACO usados, então atualizar a base não muda planos já entregues. Nutriente ausente na TACO (NA/Tr) aparece como "—" e soma 0 nos totais, com aviso na tela.
- **Mensagens de WhatsApp** — modelos prontos com dados reais (boas-vindas/primeira semana, lembrete de consulta com data e hora, retorno vencido, plano novo, cobrança amigável com o valor pendente, reativação), texto editável, botões de copiar e de abrir a conversa no WhatsApp da paciente (link `wa.me` com o número normalizado) e histórico do que foi preparado para cada paciente. O sistema prepara e abre a conversa; quem envia é a profissional, no aparelho dela — não há envio automático pela API do WhatsApp.
- **Recuperação de senha por e-mail** — "Esqueci minha senha" no login, link de uso único válido por 1 hora (no banco fica só o hash do token), resposta sempre genérica (não revela se a conta existe), limite de pedidos por e-mail/IP e sessões encerradas ao trocar a senha. O envio usa o [Resend](https://resend.com) (gratuito até 3.000 e-mails/mês); ver a configuração abaixo.

### Fonte dos valores nutricionais (TACO)

Valores nutricionais: **Tabela TACO, 4ª edição, NEPA/UNICAMP (2011)**, por 100 g de parte comestível do alimento. A base em `app/data/taco-foods.json` (597 alimentos: código, nome, grupo, kcal, proteína, carboidrato, lipídios, fibra e sódio) foi gerada a partir da normalização pública [brolesi/taco](https://github.com/brolesi/taco) (código MIT; os dados são do NEPA/UNICAMP, de acesso público). Valores NA/Tr da TACO viram `null` no JSON — nenhum valor foi inventado.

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

Para testar a recuperação de senha localmente sem enviar e-mail de verdade, copie `app/.dev.vars.example` para `app/.dev.vars` (o `DEV_MODE=true` já vem nele): o link de recuperação aparece no log do `npm run dev`.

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

#### E-mail de recuperação de senha (Resend)

1. Crie uma conta gratuita no [Resend](https://resend.com) e gere uma API key.
2. Configure os segredos no Worker (nunca commite a chave):

   ```
   npx wrangler secret put RESEND_API_KEY
   npx wrangler secret put EMAIL_FROM
   ```

   `EMAIL_FROM` é o remetente, ex.: `Sistema de Gestão <contato@seudominio.com.br>`.
3. **Sem domínio verificado** no Resend, só dá para enviar para o e-mail da própria conta Resend, usando o remetente `onboarding@resend.dev` — serve para testar, mas não para as nutricionistas de verdade. Para produção, verifique o seu domínio no Resend (registros DNS que ele mostra) e use um remetente desse domínio.

Sem `RESEND_API_KEY` configurada, o pedido de recuperação responde do mesmo jeito (genérico), mas nenhum e-mail sai — configure antes de abrir para usuárias reais.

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
