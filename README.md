# Bosses do Dimensian

Mortes e previsões dos bosses raros do mundo Dimensian, no RubinOT.

- `/` lista todos os bosses. `/previsoes` mostra a chance de cada um. `/boss/[slug]` traz o calendário de mortes e a curva.
- A coleta roda no Mac, às 9:50 e às 10:20: veja [collector/dimensian](collector/dimensian/README.md). Ela publica na branch `dimensian-data`, e o site relê a cada 15 minutos.

## Onde fica cada coisa

| Pasta | O que tem |
| --- | --- |
| `lib/dimensian` | Cálculo das mortes (`infer`), previsão (`model`) e estado do site (`state`) |
| `data/dimensian` | Lista de bosses, histórico resumido por boss e leitura inicial |
| `data/history.json` | Mortes de 14 mundos antigos, ponto de partida da previsão |
| `collector/dimensian` | Extensão do Chrome, rotina do Mac e instalador |

## Comandos

```bash
npm run dev        # site local
npm test           # testes do cálculo, dos dados e da coleta
npm run test:e2e   # testes do site em um navegador de verdade
npm run backtest   # mede a previsão no histórico
npm run priors     # refaz o resumo do histórico depois de mudar a lista
```
