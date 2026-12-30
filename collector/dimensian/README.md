# Coleta do Dimensian

Lê as mortes da última 24h e dos últimos 7 dias em https://rubinot.com.br/killstats, no Chrome do próprio Mac, e publica em uma branch separada (`dimensian-data`) que o site consome.

## Instalar

```bash
bash collector/dimensian/install.sh
```

O instalador mostra três passos que precisam ser feitos à mão:

1. Carregar a extensão em `chrome://extensions` (Modo do desenvolvedor, "Carregar sem compactação").
2. Agendar o Mac para acordar às 9:45: `sudo pmset repeat wakeorpoweron MTWRFSU 09:45:00`.
3. Rodar uma coleta de teste.

Para atualizar, rode o instalador de novo. Se a extensão mudou, recarregue-a em `chrome://extensions`.

## Como funciona

- Avisa também quando um nome raro aparece pela primeira vez no Dimensian. `data/dimensian/ignored.json` guarda os que não interessam: bosses de quest e os que saíram da lista.
- Lê uma vez por dia, às 9:50. Tenta de novo às 9:53, 9:56 e 10:20 só se a leitura do dia ainda não entrou.
- Uma morte entre 9:45 e 10:00 entra na leitura do dia seguinte e conta para o dia seguinte.
- Se o Mac estava desligado, roda quando ele voltar.
- Se o Cloudflare pedir verificação, aparece uma notificação e a coleta espera até 20 minutos. A verificação é sempre feita por você, nunca pelo script.
- Se ficou dias parado, a leitura seguinte compara os totais com a última e calcula quantas mortes houve no intervalo. Com 1 dia perdido, o dia sai exato. Com mais, a quantidade é certa e a data vira uma faixa. Depois de 7 dias, o que saiu da janela fica como "sem dados", e não como zero.
- Se o envio falhar, a leitura fica guardada e sai na próxima execução.
- Se `published.json` for danificado, `run.mjs --rebuild` refaz tudo a partir dos arquivos brutos.

## Remover

```bash
bash collector/dimensian/uninstall.sh
```
