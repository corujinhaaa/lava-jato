#!/usr/bin/env bash
set -euo pipefail

echo "=================================================="
echo "  Coruja Lava Jato - Iniciando no seu computador"
echo "=================================================="

if ! command -v node >/dev/null 2>&1; then
  echo "[ERRO] Node.js não encontrado. Instale o Node.js 22 LTS em: https://nodejs.org/"
  exit 1
fi

NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
if [ "$NODE_MAJOR" -lt 22 ]; then
  echo "[ERRO] Node.js $NODE_MAJOR detectado. É necessário Node.js 22 ou superior."
  exit 1
fi

if [ ! -f ".env" ] && [ -f ".env.example" ]; then
  cp .env.example .env
  echo "[INFO] Arquivo .env criado a partir de .env.example."
fi

if [ ! -d "node_modules" ]; then
  echo "[INFO] Instalando dependências..."
  npm install
fi

if [ ! -f "dist/index.html" ] || [ ! -f "dist-server/server.mjs" ]; then
  echo "[INFO] Gerando versão de produção..."
  npm run build
fi

export NODE_ENV=production
echo ""
echo "[OK] Dados salvos em: $(pwd)/data"
echo "[OK] Painel do dono:    http://localhost:3000"
echo "[OK] Portal do cliente: http://localhost:3000/cliente"
echo ""
exec node dist-server/server.mjs
