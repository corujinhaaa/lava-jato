@echo off
chcp 65001 >nul
setlocal
title Coruja Lava Jato - Servidor Local

echo ==================================================
echo   Coruja Lava Jato - Iniciando no seu computador
echo ==================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERRO] Node.js nao encontrado.
  echo Instale o Node.js 22 LTS em: https://nodejs.org/
  pause
  exit /b 1
)

for /f "tokens=1 delims=." %%v in ('node -p "process.versions.node.split('.')[0]"') do set NODE_MAJOR=%%v
if %NODE_MAJOR% LSS 22 (
  echo [ERRO] Node.js %NODE_MAJOR% detectado. E necessario Node.js 22 ou superior.
  echo Baixe em: https://nodejs.org/
  pause
  exit /b 1
)

if not exist ".env" (
  if exist ".env.example" (
    copy /Y ".env.example" ".env" >nul
    echo [INFO] Arquivo .env criado a partir de .env.example.
  )
)

if not exist "node_modules" (
  echo [INFO] Instalando dependencias...
  call npm install
  if errorlevel 1 (
    echo [ERRO] Falha ao instalar dependencias.
    pause
    exit /b 1
  )
)

if not exist "dist\index.html" (
  echo [INFO] Gerando versao de producao...
  call npm run build
  if errorlevel 1 (
    echo [ERRO] Falha ao compilar o aplicativo.
    pause
    exit /b 1
  )
) else if not exist "dist-server\server.mjs" (
  echo [INFO] Gerando servidor de producao...
  call npm run build
  if errorlevel 1 (
    echo [ERRO] Falha ao compilar o servidor.
    pause
    exit /b 1
  )
)

set NODE_ENV=production
echo.
echo [OK] Servidor iniciando! Dados salvos em: %CD%\data
echo [OK] Abra no navegador: http://localhost:3000
echo [OK] Portal do cliente: http://localhost:3000/cliente
echo.
echo Mantenha esta janela aberta enquanto o app estiver em uso.
echo.
node dist-server\server.mjs
pause
