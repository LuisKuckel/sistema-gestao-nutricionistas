# Roadmap de melhorias

## Base do projeto
- [x] Demo de prospecção com dados fictícios e personalização por URL
- [x] Repositório no GitHub com a demo versionada
- [x] Código organizado em arquivos separados, sem mudar visual nem comportamento
- [x] Demo separada em `demo/`, pronta para publicar num subdomínio próprio

## Produto real — v1 (em `app/`, Cloudflare Worker + D1 gratuito)
- [x] Cadastro e login da nutricionista (senha com PBKDF2, sessão por cookie HttpOnly)
- [x] Isolamento total de dados por conta
- [x] Pacientes: cadastrar, buscar, ficha, editar, excluir
- [x] Agenda: agendar, próximas consultas, realizada/cancelada, editar, excluir
- [x] Financeiro: lançamentos pagos/pendentes, marcar pago, recebido no mês e a receber
- [x] Painel com números reais do banco
- [ ] Deploy de verdade na Cloudflare (criar conta/D1, preencher `database_id`, apontar subdomínios `app.` e `demo.`)

## Próximas etapas do produto
- [ ] Planos alimentares completos (montar, salvar por paciente, entregar)
- [ ] Mensagens de WhatsApp prontas dentro do produto (retorno, primeira semana do plano etc.)
- [ ] Recuperação de senha por e-mail
- [ ] Evolução de peso ao longo do tempo (histórico de pesagens + gráfico na ficha)
- [ ] Retornos automáticos: lista de quem chamar hoje a partir da agenda
- [ ] Exportar/backup dos dados da conta
- [ ] Modelo de cobrança (valor único, mensalidade ou combo com site) e controle de acesso de quem pagou

## Demo (prospecção)
- [ ] Revisar textos e telas com base nas respostas das primeiras abordagens
- [x] Vídeo de navegação narrado (feito em 30/12/2026, fora do repositório)

## Oferta atual (definida pelo Luis)
- Sistema de gestão: R$ 397
- Site: R$ 197
