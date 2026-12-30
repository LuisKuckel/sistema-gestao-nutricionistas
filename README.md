# Sistema de Gestão para Nutricionistas

Sistema de gestão para nutricionistas organizarem a rotina do consultório sem planilha e sem depender da memória: painel do dia, pacientes, ficha com evolução e alerta de alergia, montagem de plano alimentar, retornos, financeiro e mensagens de WhatsApp prontas.

## Estado atual

Esta é a **versão demo** usada na prospecção: um arquivo único (`index.html`), com dados fictícios de demonstração e personalização rápida por parâmetros de URL (nome, cidade, Instagram e cor da profissional), para gerar uma demo com a marca de cada prospectada.

Funcionalidades da demo:

- **Painel do dia** — consultas de hoje, planos para entregar, pacientes para chamar e valor a receber
- **Pacientes** — lista com busca e sinalização de alergia
- **Ficha da paciente** — evolução de peso, adesão ao plano, próximo retorno e alerta de alergia
- **Plano alimentar** — metas de calorias, proteína e água, refeições e bloqueio de alimento alergênico
- **Retornos** — quem chamar hoje e planos pendentes de entrega
- **Financeiro** — recebido no mês, a receber, pacotes ativos e recebimentos
- **Mensagens** — textos de WhatsApp prontos para copiar, com nome e momento do plano

## Como abrir

Abra `index.html` no navegador. Não há build nem dependências além da fonte web.

Personalização por URL (exemplo):

```
index.html?nome=Dra.%20Ana&cidade=Montes%20Claros&instagram=ana.nutri
```

## Roadmap

Ver [docs/roadmap.md](docs/roadmap.md).
