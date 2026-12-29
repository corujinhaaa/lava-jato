# Como rodar o Coruja Lava Jato no seu computador (ou VPS) com HTTPS e VPN

Todos os dados do aplicativo (clientes, agendamentos, caixa, estoque, preços e backups) ficam salvos **localmente na pasta `data/`** (`data/lavajato.sqlite`), totalmente sob o seu controle.

> Importante: este guia contém tudo pronto no projeto (`iniciar-windows.bat`, `iniciar-linux-mac.sh`, `Dockerfile`, `docker-compose.yml` e `Caddyfile`). Você só precisa escolher a forma que preferir no seu computador ou VPS.

---

## 1. Rodar 100% no seu computador

1. Instale o **Node.js 22 LTS** (obrigatório para o banco SQLite embutido): https://nodejs.org/
2. **Windows:** dê dois cliques em `iniciar-windows.bat`.
   **Mac / Linux:** abra o terminal na pasta do app e rode:
   ```bash
   chmod +x iniciar-linux-mac.sh
   ./iniciar-linux-mac.sh
   ```
3. Na primeira vez ele cria o `.env`, instala dependências, compila e inicia em:
   - **Painel do dono (ADM):** `http://localhost:3000`
   - **Portal do cliente:** `http://localhost:3000/cliente`
4. Todos os registros ficam guardados na pasta **`data/`**. Para fazer backup, basta copiar a pasta `data/` (ou usar o botão de backup dentro do painel ADM).

---

## 2. Ter HTTPS no celular SEM abrir portas no roteador (Cloudflare Tunnel)

Ideal para rodar **no seu computador de casa/do lava jato** com HTTPS válido (necessário para instalar no celular como app, usar câmera e GPS):

1. Instale o **cloudflared** (grátis): https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
2. Com o servidor do app rodando na porta `3000`:
   - **Teste rápido imediato (gera link HTTPS temporário grátis):**
     ```bash
     cloudflared tunnel --url http://localhost:3000
     ```
   - **Link fixo com seu domínio próprio (ex.: `app.seulavajato.com.br`):**
     1. Crie uma conta grátis na Cloudflare e aponte seu domínio para lá.
     2. Rode `cloudflared tunnel login` e `cloudflared tunnel create coruja`.
     3. Rode `cloudflared tunnel route dns coruja app.seulavajato.com.br`.
     4. Configure o túnel para apontar para `http://localhost:3000` e execute `cloudflared tunnel run coruja`.
3. Dica de segurança: quando usar o Cloudflare Tunnel, coloque `HOST=127.0.0.1` no arquivo `.env`.

---

## 3. VPN privada para acesso seguro do dono/equipe (Tailscale)

Se quiser acessar o painel ADM do seu celular **sem expor o painel na internet pública**:

1. Crie uma conta grátis no **Tailscale**: https://tailscale.com/
2. Instale o Tailscale no **computador servidor** e no **seu celular**.
3. Entre com a mesma conta nos dois aparelhos.
4. No celular (com Tailscale ligado), acesse usando o endereço privado do computador:
   - `http://<ip-ou-nome-tailscale>:3000`
   - Ou, para ter HTTPS automático dentro da VPN:
     ```bash
     tailscale serve --bg 3000
     ```
     O Tailscale gera um endereço `https://<seu-pc>.ts.net` privado só para os seus aparelhos.

---

## 4. Subir em VPS próprio com Docker + HTTPS automático (Caddy)

Se decidir rodar 24h por dia em um VPS (Hostinger, Hetzner, DigitalOcean etc.):

1. Instale **Docker** e **Docker Compose** no VPS e envie a pasta do app.
2. Copie `.env.example` para `.env` e preencha:
   - `DOMAIN=app.seulavajato.com.br` (aponte o DNS tipo **A** desse domínio para o IP do VPS)
   - `APP_URL=https://app.seulavajato.com.br`
   - `ADMIN_PASSCODE=` (opcional — se vazio, cria a senha direto na primeira abertura do app)
3. Suba com HTTPS automático:
   ```bash
   docker compose --profile https up -d --build
   ```
   *(Se for rodar só local sem domínio, rode apenas `docker compose up -d --build`.)*
4. O banco continua salvo na pasta `./data` do próprio servidor (fora do container).

---

## 5. Ativar confirmação automática do sinal de 50% (Mercado Pago)

O aplicativo já está integrado com o **PIX automático do Mercado Pago**: quando ativo, o cliente gera um QR Code / Copia e Cola no valor exato dos 50% e o agendamento só é confirmado quando o banco aprova o pagamento (lançando a entrada automaticamente no Caixa).

1. Acesse https://www.mercadopago.com.br/developers/panel e crie uma aplicação de **Pagamentos online (Checkout Transparente / API)**.
2. Copie o **Access Token de Produção** e cole no arquivo `.env`:
   ```env
   MERCADO_PAGO_ACCESS_TOKEN=APP_USR-seu-token-aqui
   APP_URL=https://app.seulavajato.com.br
   ```
3. *(Opcional, recomendado)* No painel do Mercado Pago em **Webhooks**, cadastre a URL:
   ```
   https://app.seulavajato.com.br/api/webhooks/mercadopago
   ```
   Selecione o evento **Pagamentos** e cole a chave secreta gerada em:
   ```env
   MERCADO_PAGO_WEBHOOK_SECRET=sua-chave-secreta-aqui
   ```
4. Reinicie o servidor. Pronto — o modo manual dá lugar automaticamente ao QR Code com confirmação instantânea do banco.

---

## 6. Boas práticas de segurança e backup

- Nunca envie a pasta `data/` nem o arquivo `.env` para lugares públicos ou GitHub.
- Deixe o computador sem hibernar/suspender enquanto estiver atendendo clientes.
- Guarde uma cópia semanal da pasta `data/` em um pendrive ou nuvem privada.
- Para atualizar o app no futuro, preserve a pasta `data/` e o `.env`, substitua os demais arquivos e rode `npm run build` (ou `docker compose --profile https up -d --build`).
