#!/bin/bash
# Instala a coleta diária do Dimensian neste Mac. Pode rodar de novo para atualizar; os dados são mantidos.
set -euo pipefail
[ "$(uname)" = Darwin ] || { echo "Este instalador é para macOS."; exit 1; }
SRC="$(cd "$(dirname "$0")/../.." && pwd)"
BASE="$HOME/Library/Application Support/DimensianTracker"
PLIST="$HOME/Library/LaunchAgents/com.dimensian.coleta.plist"
NODE="$(command -v node || true)"
[ -n "$NODE" ] || { echo "Node não encontrado. Instale em https://nodejs.org e rode de novo."; exit 1; }
[ "$("$NODE" -p 'process.versions.node.split(".")[0]')" -ge 18 ] || { echo "Preciso do Node 18 ou mais novo."; exit 1; }
REMOTE="$(git -C "$SRC" remote get-url origin 2>/dev/null || git -C "$SRC" remote get-url github)"

# Só o código 2 quer dizer que a branch não existe. Sem rede, melhor parar do que recomeçar o histórico do zero.
BRANCH=0
if [ ! -d "$BASE/data/.git" ]; then
  git ls-remote --exit-code --heads "$REMOTE" dimensian-data >/dev/null 2>&1 || BRANCH=$?
  [ "$BRANCH" = 0 ] || [ "$BRANCH" = 2 ] || { echo "Não consegui falar com o GitHub ($REMOTE). Confira a internet e o acesso e rode de novo."; exit 1; }
fi

# O código fica fora da pasta do projeto: trocar de branch lá não quebra a rotina.
mkdir -p "$BASE/raw" "$HOME/Library/LaunchAgents"
rm -rf "$BASE/app.new" && mkdir -p "$BASE/app.new/lib" "$BASE/app.new/collector" "$BASE/app.new/data"
cp -R "$SRC/lib/dimensian" "$BASE/app.new/lib/"
cp -R "$SRC/collector/dimensian" "$BASE/app.new/collector/"
cp -R "$SRC/data/dimensian" "$BASE/app.new/data/"
rm -rf "$BASE/app" && mv "$BASE/app.new" "$BASE/app"

# Dados em uma branch só deles, para não disparar deploy a cada leitura.
if [ ! -d "$BASE/data/.git" ]; then
  if [ "$BRANCH" = 0 ]; then
    git clone -q --single-branch --branch dimensian-data "$REMOTE" "$BASE/data"
  else
    git init -q "$BASE/data"
    git -C "$BASE/data" checkout -q --orphan dimensian-data
    git -C "$BASE/data" remote add origin "$REMOTE"
    cp "$BASE/app/data/dimensian/seed.json" "$BASE/data/published.json"
    echo '{ "git": { "deploymentEnabled": false } }' > "$BASE/data/vercel.json"
  fi
fi
# O repositório é público: os commits de dados usam o endereço anônimo do GitHub, e não o seu e-mail.
OWNER="$(echo "$REMOTE" | sed -E 's#/+$##; s#^(.*[:/])?([^/:]+)/[^/]+$#\2#')"
git -C "$BASE/data" config user.name "Coleta Dimensian"
git -C "$BASE/data" config user.email "$OWNER@users.noreply.github.com"

slot() { echo "<dict><key>Hour</key><integer>$1</integer><key>Minute</key><integer>$2</integer></dict>"; }
cat > "$PLIST" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>com.dimensian.coleta</string>
<key>ProgramArguments</key><array><string>/usr/bin/caffeinate</string><string>-i</string><string>$NODE</string><string>$BASE/app/collector/dimensian/run.mjs</string></array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>$(dirname "$NODE"):/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
<key>StartCalendarInterval</key><array>$(slot 9 50)$(slot 9 53)$(slot 9 56)$(slot 10 20)</array>
<key>RunAtLoad</key><true/>
<key>StandardOutPath</key><string>$BASE/coleta.log</string>
<key>StandardErrorPath</key><string>$BASE/coleta.log</string>
</dict></plist>
XML
plutil -lint -s "$PLIST"
launchctl bootout "gui/$(id -u)/com.dimensian.coleta" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"

cat <<TXT

Rotina instalada: todo dia às 9h50, com novas tentativas às 9h53, 9h56 e 10h20 só se a anterior falhar. Se o Mac estava desligado, roda quando ele voltar.

Falta fazer uma vez:
1. No Chrome, abra chrome://extensions, ligue o "Modo do desenvolvedor", clique em "Carregar sem compactação" e escolha:
   $BASE/app/collector/dimensian/extension
2. Para o Mac acordar sozinho às 9h45, rode (pede a senha do Mac):
   sudo pmset repeat wakeorpoweron MTWRFSU 09:45:00
3. Teste agora:
   "$NODE" "$BASE/app/collector/dimensian/run.mjs" --force
TXT
