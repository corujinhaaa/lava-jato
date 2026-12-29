import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { LavaJatoSqliteDb } from './server-db.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR =
  path.basename(__dirname) === 'dist-server' ? path.resolve(__dirname, '..') : __dirname;

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST?.trim() || '0.0.0.0';
const DATA_DIR = process.env.DATA_DIR?.trim()
  ? path.resolve(process.env.DATA_DIR.trim())
  : path.resolve(ROOT_DIR, 'data');

const MERCADO_PAGO_ACCESS_TOKEN = process.env.MERCADO_PAGO_ACCESS_TOKEN?.trim() || '';
const MERCADO_PAGO_WEBHOOK_SECRET = process.env.MERCADO_PAGO_WEBHOOK_SECRET?.trim() || '';
const APP_URL = process.env.APP_URL?.trim() || '';

function isMercadoPagoConfigured(): boolean {
  return MERCADO_PAGO_ACCESS_TOKEN.length >= 16;
}

const sqliteDb = new LavaJatoSqliteDb(DATA_DIR);

interface SessionRecord {
  expiresAt: number;
  createdAt: string;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 24; // 24h
const RATE_WINDOW_MS = 1000 * 60 * 10; // 10 min
const RATE_MAX_ATTEMPTS = 12;
const PUBLIC_RATE_MAX_ATTEMPTS = 30;
const ALLOWED_BOOKING_SOURCES = new Set(['clube', 'balcao']);
const ALLOWED_PAYMENT_METHODS = new Set([
  'Plano do Clube',
  'PIX',
  'Cartão de Crédito',
  'Cartão de Débito',
  'Dinheiro',
]);

const sessions = new Map<string, SessionRecord>();
const authAttempts = new Map<string, number[]>();
const publicAttempts = new Map<string, number[]>();
const paymentStatusAttempts = new Map<string, number[]>();
const PAYMENT_STATUS_MAX_ATTEMPTS = 120;

function isValidEntityObject(body: unknown): body is Record<string, unknown> {
  return Boolean(body) && typeof body === 'object' && !Array.isArray(body);
}

function getBrazilTodayISO(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64).toString('hex');
}

function safeCompareText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function safeCompareHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

function getAdminAuthMode(): { configured: boolean; mode: 'env' | 'file' | 'unset' } {
  if (getEnvPasscode()) return { configured: true, mode: 'env' };
  if (sqliteDb.getAdminAuth()) return { configured: true, mode: 'file' };
  return { configured: false, mode: 'unset' };
}

function verifyAdminPassword(candidate: string): boolean {
  const envPass = getEnvPasscode();
  if (envPass) {
    return safeCompareText(candidate, envPass);
  }
  const stored = sqliteDb.getAdminAuth();
  if (!stored) return false;
  const computed = hashPasswordScrypt(candidate, stored.salt);
  return safeCompareHex(computed, stored.hash);
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [token, rec] of sessions.entries()) {
    if (rec.expiresAt <= now) {
      sessions.delete(token);
    }
  }
}

function createSession(): { token: string; expiresAt: string } {
  pruneExpiredSessions();
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAtMs = Date.now() + SESSION_TTL_MS;
  sessions.set(token, {
    expiresAt: expiresAtMs,
    createdAt: new Date().toISOString(),
  });
  return { token, expiresAt: new Date(expiresAtMs).toISOString() };
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 0 ? token : null;
}

function isTokenValid(token: string | null): boolean {
  if (!token) return false;
  const rec = sessions.get(token);
  if (!rec) return false;
  if (rec.expiresAt <= Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!isTokenValid(token)) {
    res.status(401).json({ error: 'Sessão expirada ou acesso não autorizado.' });
    return;
  }
  next();
}

function checkMapRateLimit(
  store: Map<string, number[]>,
  req: Request,
  maxAttempts: number
): boolean {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const recent = (store.get(key) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (recent.length >= maxAttempts) {
    store.set(key, recent);
    return false;
  }
  recent.push(now);
  store.set(key, recent);
  return true;
}

function checkRateLimit(req: Request): boolean {
  return checkMapRateLimit(authAttempts, req, RATE_MAX_ATTEMPTS);
}

function checkPublicMutationRateLimit(req: Request): boolean {
  return checkMapRateLimit(publicAttempts, req, PUBLIC_RATE_MAX_ATTEMPTS);
}

function checkPaymentStatusRateLimit(req: Request): boolean {
  return checkMapRateLimit(paymentStatusAttempts, req, PAYMENT_STATUS_MAX_ATTEMPTS);
}

function clearRateLimit(req: Request): void {
  authAttempts.delete(req.ip || 'unknown');
}

function pruneAttemptStore(store: Map<string, number[]>): void {
  const now = Date.now();
  for (const [key, timestamps] of store.entries()) {
    const recent = timestamps.filter((ts) => now - ts < RATE_WINDOW_MS);
    if (recent.length === 0) store.delete(key);
    else store.set(key, recent);
  }
}

const cleanupTimer = setInterval(() => {
  pruneExpiredSessions();
  pruneAttemptStore(authAttempts);
  pruneAttemptStore(publicAttempts);
  pruneAttemptStore(paymentStatusAttempts);
}, 1000 * 60 * 15);
cleanupTimer.unref();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Baseline security headers (iframe-compatible: intentionally no X-Frame-Options)
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=()');
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});

app.use(express.json({ limit: '5mb' }));
app.use((err: { type?: string } & Error, _req: Request, res: Response, next: NextFunction) => {
  if (err && err.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'JSON inválido na requisição.' });
    return;
  }
  if (err && err.type === 'entity.too.large') {
    res.status(413).json({ error: 'Arquivo muito grande (limite de 5 MB).' });
    return;
  }
  next(err);
});

// =====================================================================
// Health check (minimal non-sensitive metadata)
// =====================================================================
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    engine: 'SQLite (WAL)',
    initialized: sqliteDb.isInitialized(),
    updatedAt: sqliteDb.getUpdatedAt(),
    uptimeSeconds: Math.round(process.uptime()),
  });
});

// =====================================================================
// Admin Authentication Routes
// =====================================================================
app.get('/api/auth/status', (req: Request, res: Response) => {
  const authInfo = getAdminAuthMode();
  const authenticated = isTokenValid(extractBearerToken(req));
  res.json({
    configured: authInfo.configured,
    mode: authInfo.mode,
    authenticated,
  });
});

app.post('/api/auth/setup', (req: Request, res: Response) => {
  if (!checkRateLimit(req)) {
    res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });
    return;
  }
  const authInfo = getAdminAuthMode();
  if (authInfo.configured) {
    res.status(409).json({ error: 'A senha do dono já está configurada.' });
    return;
  }
  const password =
    isValidEntityObject(req.body) && typeof req.body.password === 'string'
      ? req.body.password
      : '';
  if (password.trim().length < 6) {
    res.status(400).json({ error: 'A senha deve ter pelo menos 6 caracteres ou dígitos.' });
    return;
  }
  try {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasswordScrypt(password, salt);
    const now = new Date().toISOString();
    sqliteDb.saveAdminAuth({
      salt,
      hash,
      createdAt: now,
      updatedAt: now,
    });
    clearRateLimit(req);
    const session = createSession();
    res.status(201).json({ ok: true, mode: 'file', ...session });
  } catch (err) {
    console.error('Erro ao configurar senha do dono:', err);
    res.status(500).json({ error: 'Falha ao salvar a senha do dono.' });
  }
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  if (!checkRateLimit(req)) {
    res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });
    return;
  }
  const authInfo = getAdminAuthMode();
  if (!authInfo.configured) {
    res.status(409).json({ error: 'Configure a senha do dono antes de entrar.' });
    return;
  }
  const password =
    isValidEntityObject(req.body) && typeof req.body.password === 'string'
      ? req.body.password
      : '';
  if (!password || !verifyAdminPassword(password)) {
    res.status(401).json({ error: 'Senha incorreta.' });
    return;
  }
  clearRateLimit(req);
  const session = createSession();
  res.json({ ok: true, mode: authInfo.mode, ...session });
});

app.post('/api/auth/logout', (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (token) sessions.delete(token);
  res.json({ ok: true });
});

app.post('/api/auth/change-password', requireAdmin, (req: Request, res: Response) => {
  if (getEnvPasscode()) {
    res.status(409).json({
      error: 'A senha está definida pela variável ADMIN_PASSCODE no servidor.',
    });
    return;
  }
  const currentPassword =
    isValidEntityObject(req.body) && typeof req.body.currentPassword === 'string'
      ? req.body.currentPassword
      : '';
  const newPassword =
    isValidEntityObject(req.body) && typeof req.body.newPassword === 'string'
      ? req.body.newPassword
      : '';
  if (!verifyAdminPassword(currentPassword)) {
    res.status(401).json({ error: 'Senha atual incorreta.' });
    return;
  }
  if (newPassword.trim().length < 6) {
    res.status(400).json({ error: 'A nova senha deve ter pelo menos 6 caracteres ou dígitos.' });
    return;
  }
  try {
    const existing = sqliteDb.getAdminAuth();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPasswordScrypt(newPassword, salt);
    const now = new Date().toISOString();
    sqliteDb.saveAdminAuth({
      salt,
      hash,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    });
    // Revoke all other active sessions so stolen/old devices lose access immediately
    const currentToken = extractBearerToken(req);
    for (const token of sessions.keys()) {
      if (token !== currentToken) sessions.delete(token);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Erro ao alterar senha do dono:', err);
    res.status(500).json({ error: 'Falha ao atualizar a senha.' });
  }
});

// =====================================================================
// Public Customer Portal Routes (indexed SQLite lookup, zero admin data)
// =====================================================================
app.get('/api/public/portal-info', (_req: Request, res: Response) => {
  res.json(sqliteDb.getPublicPortalInfo());
});

app.get('/api/public/queue', (req: Request, res: Response) => {
  const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
  const dateISO = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : getBrazilTodayISO();

  let matchedCustomerId: string | undefined;
  const headerPhone =
    typeof req.headers['x-customer-phone'] === 'string'
      ? req.headers['x-customer-phone']
      : '';
  const headerPlate =
    typeof req.headers['x-customer-plate'] === 'string'
      ? req.headers['x-customer-plate']
      : '';
  if (headerPhone && headerPlate && sqliteDb.isInitialized()) {
    const matched = sqliteDb.findVerifiedCustomer(headerPhone, headerPlate);
    if (matched && typeof matched.id === 'string') {
      matchedCustomerId = matched.id;
    }
  }

  res.setHeader('Cache-Control', 'no-store');
  res.json(sqliteDb.getPublicQueueSnapshot(dateISO, matchedCustomerId));
});

app.post('/api/public/customer-login', (req: Request, res: Response) => {
  if (!checkRateLimit(req)) {
    res.status(429).json({ error: 'Muitas tentativas. Aguarde alguns minutos.' });
    return;
  }
  if (!sqliteDb.isInitialized()) {
    res.status(404).json({ error: 'Nenhum cadastro encontrado ainda.' });
    return;
  }
  const phone =
    isValidEntityObject(req.body) && typeof req.body.phone === 'string' ? req.body.phone : '';
  const plate =
    isValidEntityObject(req.body) && typeof req.body.plate === 'string' ? req.body.plate : '';
  const customer = sqliteDb.findVerifiedCustomer(phone, plate);
  if (!customer || typeof customer.id !== 'string') {
    res.status(404).json({ error: 'Não encontramos um cadastro com esse telefone e placa.' });
    return;
  }
  clearRateLimit(req);
  const bundle = sqliteDb.getCustomerPortalBundle(customer.id);
  res.json({
    ok: true,
    customer,
    ...bundle,
  });
});

app.post('/api/public/appointments', (req: Request, res: Response) => {
  if (!checkPublicMutationRateLimit(req)) {
    res.status(429).json({ error: 'Muitas solicitações. Aguarde alguns minutos.' });
    return;
  }
  if (!isValidEntityObject(req.body)) {
    res.status(400).json({ error: 'Dados do agendamento inválidos.' });
    return;
  }
  if (!sqliteDb.isInitialized()) {
    res.status(404).json({ error: 'Cadastro não encontrado.' });
    return;
  }
  const phone = typeof req.body.phone === 'string' ? req.body.phone : '';
  const plate = typeof req.body.plate === 'string' ? req.body.plate : '';
  const customerId = typeof req.body.customerId === 'string' ? req.body.customerId : '';
  const customer = sqliteDb.findVerifiedCustomer(phone, plate, customerId);
  if (!customer || typeof customer.id !== 'string') {
    res.status(401).json({ error: 'Não foi possível validar sua conta.' });
    return;
  }
  const service =
    typeof req.body.service === 'string' ? req.body.service.trim().slice(0, 160) : '';
  const date = typeof req.body.date === 'string' ? req.body.date.trim() : '';
  const time = typeof req.body.time === 'string' ? req.body.time.trim() : '';
  const price =
    typeof req.body.price === 'number' &&
    Number.isFinite(req.body.price) &&
    req.body.price >= 0 &&
    req.body.price <= 10000
      ? Number(req.body.price.toFixed(2))
      : 0;
  if (!service || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    res.status(400).json({ error: 'Serviço, data ou horário inválidos.' });
    return;
  }
  if (sqliteDb.countPendingCustomerBookingsForDate(customer.id, date) >= 5) {
    res.status(429).json({
      error: 'Você já possui 5 agendamentos pendentes para esta data. Fale com o lava jato pelo WhatsApp.',
    });
    return;
  }

  const bookingSource =
    typeof req.body.bookingSource === 'string' &&
    ALLOWED_BOOKING_SOURCES.has(req.body.bookingSource)
      ? req.body.bookingSource
      : 'clube';
  const coveredByPlan = Boolean(req.body.coveredByPlan) && Boolean(customer.planId);
  const requiresDeposit = !coveredByPlan && price > 0;
  const expectedDeposit = requiresDeposit ? Number(((price * 50) / 100).toFixed(2)) : 0;

  const rawDepositAmount =
    typeof req.body.depositAmount === 'number' && Number.isFinite(req.body.depositAmount)
      ? Number(req.body.depositAmount.toFixed(2))
      : 0;
  const depositPaidFlag = req.body.depositPaid === true;
  const depositPaymentMethod =
    typeof req.body.depositPaymentMethod === 'string' &&
    ALLOWED_PAYMENT_METHODS.has(req.body.depositPaymentMethod) &&
    req.body.depositPaymentMethod !== 'Plano do Clube'
      ? req.body.depositPaymentMethod
      : undefined;

  if (requiresDeposit) {
    if (isMercadoPagoConfigured() && depositPaymentMethod === 'PIX') {
      res.status(402).json({
        error: 'Gere e pague o PIX automático do Mercado Pago para confirmar os 50% e concluir o agendamento.',
        requiresMercadoPagoPix: true,
      });
      return;
    }
    if (!depositPaidFlag || rawDepositAmount + 0.01 < expectedDeposit || !depositPaymentMethod) {
      res.status(400).json({
        error: `Agendamento não efetuado: é obrigatório pagar 50% do serviço (${expectedDeposit.toFixed(2).replace('.', ',')}) para concluir o agendamento.`,
      });
      return;
    }
  }

  const depositAmount = requiresDeposit
    ? Math.min(price, Math.max(expectedDeposit, rawDepositAmount))
    : 0;
  const remainingAmount = requiresDeposit
    ? Number(Math.max(0, price - depositAmount).toFixed(2))
    : 0;

  const addMinutesHHMM = (hhmm: string, mins: number): string => {
    const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
    if (!m) return hhmm;
    const total = (Number(m[1]) * 60 + Number(m[2]) + mins) % 1440;
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  };

  const arrivalToleranceMinutes = 15;
  const arrivalDeadlineTime = addMinutesHHMM(time, arrivalToleranceMinutes);

  const apptId = `apt-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  const now = new Date().toISOString();
  const newAppointment: Record<string, unknown> = {
    id: apptId,
    customerId: customer.id,
    customerName: String(customer.name ?? ''),
    vehicleLabel: `${String(customer.vehicleModel ?? '')} · ${String(customer.vehicleColor ?? '')}`,
    vehicleCategory: customer.vehicleCategory ?? 'hatch',
    plate: String(customer.plate ?? ''),
    service,
    price,
    date,
    time,
    status: 'Pendente',
    bookingSource,
    coveredByPlan,
    depositRequired: requiresDeposit,
    depositPercent: requiresDeposit ? 50 : 0,
    depositAmount: requiresDeposit ? depositAmount : 0,
    remainingAmount,
    depositPaid: requiresDeposit,
    depositPaymentMethod: coveredByPlan ? 'Plano do Clube' : depositPaymentMethod,
    depositPaidAt: requiresDeposit ? now : undefined,
    arrivalToleranceMinutes,
    arrivalDeadlineTime,
    notes: typeof req.body.notes === 'string' ? req.body.notes.slice(0, 500) : undefined,
    priorityPlanId: customer.planId ?? null,
    stampAwarded: false,
    createdAt: now,
  };

  try {
    const updatedAt = sqliteDb.insertPublicAppointment(newAppointment);
    res.status(201).json({ ok: true, updatedAt, appointment: newAppointment });
  } catch (err) {
    console.error('Erro ao criar agendamento público:', err);
    res.status(500).json({ error: 'Falha ao salvar agendamento.' });
  }
});

// =========================================================================
// Mercado Pago — Confirmação automática do sinal de 50% via PIX
// =========================================================================

function addMinutesHHMMServer(hhmm: string, mins: number): string {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return hhmm;
  const total = (Number(m[1]) * 60 + Number(m[2]) + mins) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function getSafeWebhookUrl(): string | undefined {
  if (!APP_URL) return undefined;
  try {
    const parsed = new URL(APP_URL);
    if (parsed.protocol !== 'https:') return undefined;
    return `${parsed.origin}/api/webhooks/mercadopago`;
  } catch {
    return undefined;
  }
}

function verifyMercadoPagoSignature(req: Request, dataId: string): boolean {
  if (!MERCADO_PAGO_WEBHOOK_SECRET) return true;
  const xSignature = req.get('x-signature') || '';
  const xRequestId = req.get('x-request-id') || '';
  const parts = Object.fromEntries(
    xSignature.split(',').map((pair) => {
      const idx = pair.indexOf('=');
      return idx === -1
        ? [pair.trim(), '']
        : [pair.slice(0, idx).trim(), pair.slice(idx + 1).trim()];
    })
  );
  const ts = parts.ts || '';
  const v1 = parts.v1 || '';
  if (!ts || !v1 || !dataId) return false;
  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const computed = crypto
    .createHmac('sha256', MERCADO_PAGO_WEBHOOK_SECRET)
    .update(manifest)
    .digest('hex');
  return safeCompareText(computed, v1.toLowerCase());
}

interface MercadoPagoPaymentResponse {
  id?: number | string;
  status?: string;
  transaction_amount?: number;
  date_approved?: string | null;
  date_of_expiration?: string | null;
  point_of_interaction?: {
    transaction_data?: {
      qr_code?: string;
      qr_code_base64?: string;
      ticket_url?: string;
    };
  };
}

async function fetchMercadoPagoPayment(
  paymentId: string
): Promise<MercadoPagoPaymentResponse | null> {
  if (!/^\d{1,32}$/.test(paymentId) || !isMercadoPagoConfigured()) return null;
  const res = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
    headers: {
      Authorization: `Bearer ${MERCADO_PAGO_ACCESS_TOKEN}`,
    },
  });
  if (!res.ok) return null;
  return (await res.json()) as MercadoPagoPaymentResponse;
}

async function syncMercadoPagoPayment(paymentId: string): Promise<{
  status: string;
  appointment: Record<string, unknown> | null;
  updatedAt: string | null;
}> {
  const local = sqliteDb.getPendingPixPayment(paymentId);
  if (!local) {
    return { status: 'not_found', appointment: null, updatedAt: null };
  }
  if (local.status === 'approved' && local.appointmentId) {
    const finalized = sqliteDb.finalizeApprovedPixPayment({
      paymentId,
      approvedAmount: local.expectedAmount,
      appointmentId: local.appointmentId,
      financialEntryId: `fin-mp-${paymentId}`,
    });
    return {
      status: 'approved',
      appointment: finalized.appointment,
      updatedAt: finalized.updatedAt,
    };
  }

  const remote = await fetchMercadoPagoPayment(paymentId);
  if (!remote || typeof remote.status !== 'string') {
    return { status: local.status, appointment: null, updatedAt: null };
  }

  if (remote.status === 'approved') {
    const approvedAmount =
      typeof remote.transaction_amount === 'number' &&
      Number.isFinite(remote.transaction_amount)
        ? Number(remote.transaction_amount.toFixed(2))
        : 0;
    const apptId = `apt-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    const finalized = sqliteDb.finalizeApprovedPixPayment({
      paymentId,
      approvedAmount,
      approvedAt:
        typeof remote.date_approved === 'string' ? remote.date_approved : undefined,
      appointmentId: apptId,
      financialEntryId: `fin-mp-${paymentId}`,
    });
    if (!finalized.ok) {
      return {
        status: finalized.reason === 'amount_mismatch' ? 'amount_mismatch' : 'error',
        appointment: null,
        updatedAt: null,
      };
    }
    return {
      status: 'approved',
      appointment: finalized.appointment,
      updatedAt: finalized.updatedAt,
    };
  }

  if (remote.status !== local.status) {
    sqliteDb.markPendingPixStatus(paymentId, remote.status);
  }
  return { status: remote.status, appointment: null, updatedAt: null };
}

app.get('/api/public/payments/config', (_req: Request, res: Response) => {
  res.json({
    mercadoPagoConfigured: isMercadoPagoConfigured(),
  });
});

app.post('/api/public/payments/mercadopago/pix', async (req: Request, res: Response) => {
  if (!checkPublicMutationRateLimit(req)) {
    res.status(429).json({ error: 'Muitas solicitações. Aguarde alguns minutos.' });
    return;
  }
  if (!isMercadoPagoConfigured()) {
    res.status(503).json({
      error: 'PIX automático do Mercado Pago ainda não está configurado no servidor.',
    });
    return;
  }
  if (!isValidEntityObject(req.body)) {
    res.status(400).json({ error: 'Dados do agendamento inválidos.' });
    return;
  }
  if (!sqliteDb.isInitialized()) {
    res.status(404).json({ error: 'Cadastro não encontrado.' });
    return;
  }

  const phone = typeof req.body.phone === 'string' ? req.body.phone : '';
  const plate = typeof req.body.plate === 'string' ? req.body.plate : '';
  const customerId = typeof req.body.customerId === 'string' ? req.body.customerId : '';
  const customer = sqliteDb.findVerifiedCustomer(phone, plate, customerId);
  if (!customer || typeof customer.id !== 'string') {
    res.status(401).json({ error: 'Não foi possível validar sua conta.' });
    return;
  }

  const service =
    typeof req.body.service === 'string' ? req.body.service.trim().slice(0, 160) : '';
  const date = typeof req.body.date === 'string' ? req.body.date.trim() : '';
  const time = typeof req.body.time === 'string' ? req.body.time.trim() : '';
  const price =
    typeof req.body.price === 'number' &&
    Number.isFinite(req.body.price) &&
    req.body.price > 0 &&
    req.body.price <= 10000
      ? Number(req.body.price.toFixed(2))
      : 0;
  if (!service || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time) || price <= 0) {
    res.status(400).json({ error: 'Serviço, data, horário ou valor inválidos.' });
    return;
  }
  if (sqliteDb.countPendingCustomerBookingsForDate(customer.id, date) >= 5) {
    res.status(429).json({
      error: 'Você já possui 5 agendamentos pendentes para esta data. Fale com o lava jato pelo WhatsApp.',
    });
    return;
  }

  const depositAmount = Number(((price * 50) / 100).toFixed(2));
  const remainingAmount = Number(Math.max(0, price - depositAmount).toFixed(2));
  const arrivalToleranceMinutes = 15;
  const arrivalDeadlineTime = addMinutesHHMMServer(time, arrivalToleranceMinutes);
  const bookingSource =
    typeof req.body.bookingSource === 'string' &&
    ALLOWED_BOOKING_SOURCES.has(req.body.bookingSource)
      ? req.body.bookingSource
      : 'clube';
  const rawEmail = typeof customer.email === 'string' ? customer.email.trim() : '';
  const payerEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
    ? rawEmail
    : `cliente-${customer.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 20) || 'pix'}@corujalavajato.local`;
  const customerNameParts = String(customer.name ?? 'Cliente').trim().split(/\s+/);
  const firstName = customerNameParts[0] || 'Cliente';
  const lastName = customerNameParts.slice(1).join(' ') || 'Coruja';
  const expiresAtDate = new Date(Date.now() + 30 * 60 * 1000);
  const notificationUrl = getSafeWebhookUrl();
  const idempotencyKey = crypto.randomUUID();
  const externalRef = `coruja-${customer.id}-${Date.now()}`;

  try {
    const mpRes = await fetch('https://api.mercadopago.com/v1/payments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${MERCADO_PAGO_ACCESS_TOKEN}`,
        'X-Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({
        transaction_amount: depositAmount,
        description: `Sinal 50% - ${service} (${date} ${time})`.slice(0, 200),
        payment_method_id: 'pix',
        external_reference: externalRef,
        date_of_expiration: expiresAtDate.toISOString(),
        ...(notificationUrl ? { notification_url: notificationUrl } : {}),
        payer: {
          email: payerEmail,
          first_name: firstName,
          last_name: lastName,
        },
      }),
    });

    const mpBody = (await mpRes.json().catch(() => ({}))) as MercadoPagoPaymentResponse & {
      message?: string;
    };
    if (!mpRes.ok || !mpBody.id) {
      res.status(502).json({
        error: 'Não foi possível gerar o PIX no Mercado Pago agora. Tente novamente.',
      });
      return;
    }

    const paymentId = String(mpBody.id);
    const txData = mpBody.point_of_interaction?.transaction_data;
    const qrCode = typeof txData?.qr_code === 'string' ? txData.qr_code : '';
    const qrCodeBase64 =
      typeof txData?.qr_code_base64 === 'string' ? txData.qr_code_base64 : '';
    const rawTicketUrl = typeof txData?.ticket_url === 'string' ? txData.ticket_url : '';
    const ticketUrl = rawTicketUrl.startsWith('https://') ? rawTicketUrl : undefined;
    const expiresAt =
      typeof mpBody.date_of_expiration === 'string'
        ? mpBody.date_of_expiration
        : expiresAtDate.toISOString();

    const pendingPayload: Record<string, unknown> = {
      customerId: customer.id,
      customerName: String(customer.name ?? ''),
      vehicleLabel: `${String(customer.vehicleModel ?? '')} · ${String(customer.vehicleColor ?? '')}`,
      vehicleCategory: customer.vehicleCategory ?? 'hatch',
      plate: String(customer.plate ?? ''),
      service,
      price,
      date,
      time,
      bookingSource,
      coveredByPlan: false,
      depositRequired: true,
      depositPercent: 50,
      depositAmount,
      remainingAmount,
      arrivalToleranceMinutes,
      arrivalDeadlineTime,
      notes: typeof req.body.notes === 'string' ? req.body.notes.slice(0, 500) : undefined,
      priorityPlanId: customer.planId ?? null,
      stampAwarded: false,
    };

    sqliteDb.createPendingPixPayment({
      paymentId,
      customerId: customer.id,
      expectedAmount: depositAmount,
      appointmentPayload: pendingPayload,
      qrCode,
      qrCodeBase64,
      ticketUrl,
      expiresAt,
    });

    res.status(201).json({
      ok: true,
      paymentId,
      amount: depositAmount,
      remainingAmount,
      totalPrice: price,
      service,
      date,
      time,
      arrivalDeadlineTime,
      qrCode,
      qrCodeBase64,
      ticketUrl,
      expiresAt,
    });
  } catch (err) {
    console.error('Erro ao criar PIX Mercado Pago:', err);
    res.status(502).json({ error: 'Falha de comunicação com o Mercado Pago.' });
  }
});

app.post('/api/public/payments/mercadopago/status', async (req: Request, res: Response) => {
  if (!checkPaymentStatusRateLimit(req)) {
    res.status(429).json({ error: 'Muitas consultas. Aguarde instantes.' });
    return;
  }
  if (!isValidEntityObject(req.body)) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }
  const paymentId = typeof req.body.paymentId === 'string' ? req.body.paymentId.trim() : '';
  const phone = typeof req.body.phone === 'string' ? req.body.phone : '';
  const plate = typeof req.body.plate === 'string' ? req.body.plate : '';
  const customerId = typeof req.body.customerId === 'string' ? req.body.customerId : '';
  if (!/^\d{1,32}$/.test(paymentId)) {
    res.status(400).json({ error: 'Identificador de pagamento inválido.' });
    return;
  }
  const customer = sqliteDb.findVerifiedCustomer(phone, plate, customerId);
  if (!customer || typeof customer.id !== 'string') {
    res.status(401).json({ error: 'Não foi possível validar sua conta.' });
    return;
  }
  const local = sqliteDb.getPendingPixPayment(paymentId);
  if (!local || local.customerId !== customer.id) {
    res.status(404).json({ error: 'Cobrança não encontrada.' });
    return;
  }

  try {
    const result = await syncMercadoPagoPayment(paymentId);
    res.json({
      ok: true,
      paymentId,
      status: result.status,
      appointment: result.appointment,
      updatedAt: result.updatedAt,
    });
  } catch (err) {
    console.error('Erro ao consultar status PIX Mercado Pago:', err);
    res.status(502).json({ error: 'Falha ao consultar pagamento no Mercado Pago.' });
  }
});

app.post('/api/webhooks/mercadopago', async (req: Request, res: Response) => {
  if (!isMercadoPagoConfigured()) {
    res.status(200).json({ ok: true, ignored: 'not_configured' });
    return;
  }
  const rawQueryId = req.query['data.id'] ?? req.query.id;
  const bodyObj = isValidEntityObject(req.body) ? req.body : {};
  const bodyData = isValidEntityObject(bodyObj.data) ? bodyObj.data : {};
  const paymentId = String(rawQueryId ?? bodyData.id ?? '').trim();
  const topic = String(req.query.type ?? req.query.topic ?? bodyObj.type ?? '').toLowerCase();

  if (!paymentId || !/^\d{1,32}$/.test(paymentId)) {
    res.status(200).json({ ok: true, ignored: 'no_payment_id' });
    return;
  }
  if (topic && topic !== 'payment') {
    res.status(200).json({ ok: true, ignored: 'non_payment_topic' });
    return;
  }
  if (!verifyMercadoPagoSignature(req, paymentId)) {
    res.status(401).json({ error: 'Assinatura do webhook inválida.' });
    return;
  }

  try {
    await syncMercadoPagoPayment(paymentId);
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Erro ao processar webhook Mercado Pago:', err);
    res.status(500).json({ error: 'Falha ao processar notificação.' });
  }
});

app.post('/api/public/customer-location', (req: Request, res: Response) => {
  if (!checkPublicMutationRateLimit(req)) {
    res.status(429).json({ error: 'Muitas atualizações seguidas. Aguarde instantes.' });
    return;
  }
  if (!isValidEntityObject(req.body)) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }
  const phone = typeof req.body.phone === 'string' ? req.body.phone : '';
  const plate = typeof req.body.plate === 'string' ? req.body.plate : '';
  const customerId = typeof req.body.customerId === 'string' ? req.body.customerId : '';
  const customer = sqliteDb.findVerifiedCustomer(phone, plate, customerId);
  if (!customer || typeof customer.id !== 'string') {
    res.status(401).json({ error: 'Não foi possível validar sua conta.' });
    return;
  }
  const clampMeters = (raw: unknown): number => {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
    return Math.max(-50000, Math.min(50000, Math.round(raw)));
  };
  const dxMeters = clampMeters(req.body.dxMeters);
  const dyMeters = clampMeters(req.body.dyMeters);
  const info = sqliteDb.getPublicPortalInfo();
  const radius =
    info.proximityConfig && typeof info.proximityConfig.radiusMeters === 'number'
      ? info.proximityConfig.radiusMeters
      : 1000;
  const dist = Math.round(Math.hypot(dxMeters, dyMeters));
  const nextPos = {
    customerId: customer.id,
    dxMeters,
    dyMeters,
    wasInside: dist <= radius,
  };
  try {
    sqliteDb.setRadarPosition(customer.id, nextPos);
    res.json({ ok: true, radarPosition: nextPos });
  } catch (err) {
    console.error('Erro ao atualizar localização:', err);
    res.status(500).json({ error: 'Falha ao atualizar posição.' });
  }
});

app.post('/api/public/notifications/read', (req: Request, res: Response) => {
  if (!checkPublicMutationRateLimit(req)) {
    res.status(429).json({ error: 'Muitas solicitações. Aguarde instantes.' });
    return;
  }
  if (!isValidEntityObject(req.body)) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }
  const phone = typeof req.body.phone === 'string' ? req.body.phone : '';
  const plate = typeof req.body.plate === 'string' ? req.body.plate : '';
  const customerId = typeof req.body.customerId === 'string' ? req.body.customerId : '';
  const customer = sqliteDb.findVerifiedCustomer(phone, plate, customerId);
  if (!customer || typeof customer.id !== 'string') {
    res.status(401).json({ error: 'Não foi possível validar sua conta.' });
    return;
  }
  const notificationId =
    typeof req.body.notificationId === 'string' ? req.body.notificationId.slice(0, 120) : null;
  try {
    sqliteDb.markNotificationsRead(customer.id, notificationId);
    res.json({ ok: true });
  } catch (err) {
    console.error('Erro ao marcar notificação como lida:', err);
    res.status(500).json({ error: 'Falha ao atualizar aviso.' });
  }
});

// =====================================================================
// Protected Admin Database & Granular Sync Routes (SQLite WAL)
// =====================================================================
app.get('/api/db', requireAdmin, (_req: Request, res: Response) => {
  const db = sqliteDb.readDatabase();
  if (!db) {
    res.json({ initialized: false, updatedAt: null, data: null });
    return;
  }
  res.json({ initialized: true, updatedAt: db.updatedAt, version: db.version, data: db.data });
});

app.put('/api/db', requireAdmin, (req: Request, res: Response) => {
  if (!isValidEntityObject(req.body) || !isValidEntityObject(req.body.data)) {
    res.status(400).json({ error: 'Payload inválido para gravação no banco.' });
    return;
  }
  const incoming = req.body.data;
  if (!Array.isArray(incoming.customers) || !Array.isArray(incoming.plans)) {
    res.status(400).json({ error: 'Campos obrigatórios (customers, plans) ausentes.' });
    return;
  }
  try {
    const saved = sqliteDb.replaceDatabase(incoming);
    res.json({ ok: true, updatedAt: saved.updatedAt });
  } catch (err) {
    console.error('Erro ao salvar banco de dados:', err);
    res.status(500).json({ error: 'Falha ao gravar dados no banco SQLite.' });
  }
});

app.post('/api/sync/ops', requireAdmin, (req: Request, res: Response) => {
  if (!isValidEntityObject(req.body) || !Array.isArray(req.body.ops)) {
    res.status(400).json({ error: 'Lista de operações inválida.' });
    return;
  }
  if (!sqliteDb.isInitialized()) {
    res.status(409).json({ error: 'Banco de dados ainda não inicializado.' });
    return;
  }
  try {
    const result = sqliteDb.applySyncOps(req.body.ops);
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Erro ao aplicar operações de sincronização:', err);
    res.status(500).json({ error: 'Falha ao sincronizar alterações no SQLite.' });
  }
});

// Export backup JSON (never includes admin_auth table)
app.get('/api/export', requireAdmin, (_req: Request, res: Response) => {
  const db = sqliteDb.readDatabase();
  if (!db) {
    res.status(404).json({ error: 'Banco de dados ainda vazio.' });
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="coruja-lava-jato-backup-${getBrazilTodayISO()}.json"`
  );
  res.send(JSON.stringify(db, null, 2));
});

// Server-side rolling backups info & manual snapshot (protected)
app.get('/api/admin/backups', requireAdmin, (_req: Request, res: Response) => {
  res.json({
    ok: true,
    stats: sqliteDb.getDbStats(),
    backups: sqliteDb.listBackups(),
  });
});

app.post('/api/admin/backups/create', requireAdmin, (_req: Request, res: Response) => {
  try {
    const created = sqliteDb.createRollingBackup('manual');
    res.status(201).json({
      ok: true,
      backup: created,
      stats: sqliteDb.getDbStats(),
      backups: sqliteDb.listBackups(),
    });
  } catch (err) {
    console.error('Erro ao gerar snapshot do SQLite:', err);
    res.status(500).json({ error: 'Falha ao criar cópia de segurança no servidor.' });
  }
});

// Restore backup JSON inside an atomic SQLite transaction (creates pre-restore safety snapshot first)
app.post('/api/restore', requireAdmin, (req: Request, res: Response) => {
  if (!isValidEntityObject(req.body)) {
    res.status(400).json({ error: 'Arquivo de backup inválido.' });
    return;
  }
  const rawPayload = isValidEntityObject(req.body.backup) ? req.body.backup : req.body;
  const candidate = isValidEntityObject(rawPayload.data) ? rawPayload.data : rawPayload;
  if (!Array.isArray(candidate.customers) || !Array.isArray(candidate.plans)) {
    res.status(400).json({
      error: 'O backup precisa conter pelo menos as listas de clientes e planos.',
    });
    return;
  }
  try {
    if (sqliteDb.isInitialized()) {
      try {
        sqliteDb.createRollingBackup('pre-restore');
      } catch {
        // Proceed even if pre-restore copy fails
      }
    }
    const saved = sqliteDb.replaceDatabase(candidate);
    res.json({
      ok: true,
      updatedAt: saved.updatedAt,
      data: saved.data,
      counts: sqliteDb.getCounts(),
    });
  } catch (err) {
    console.error('Erro ao restaurar backup:', err);
    res.status(500).json({ error: 'Falha ao restaurar o backup.' });
  }
});

// Granular Customer CRUD endpoints (protected)
app.get('/api/customers', requireAdmin, (_req: Request, res: Response) => {
  res.json({ customers: sqliteDb.listCustomers() });
});

app.post('/api/customers', requireAdmin, (req: Request, res: Response) => {
  if (!isValidEntityObject(req.body) || typeof req.body.name !== 'string' || !req.body.name.trim()) {
    res.status(400).json({ error: 'Dados do cliente inválidos.' });
    return;
  }
  if (!sqliteDb.isInitialized()) {
    res.status(409).json({ error: 'Banco de dados ainda não inicializado.' });
    return;
  }
  try {
    const id =
      typeof req.body.id === 'string' && req.body.id.trim()
        ? req.body.id.trim()
        : `cli-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    if (sqliteDb.customerExists(id)) {
      res.status(409).json({ error: 'Já existe um cliente com este identificador.' });
      return;
    }
    const customerRecord = { ...req.body, id, name: req.body.name.trim() };
    const updatedAt = sqliteDb.createCustomer(customerRecord);
    res.status(201).json({ ok: true, updatedAt, customer: customerRecord });
  } catch (err) {
    console.error('Erro ao cadastrar cliente:', err);
    res.status(500).json({ error: 'Falha ao salvar cliente no banco de dados.' });
  }
});

app.put('/api/customers/:id', requireAdmin, (req: Request, res: Response) => {
  if (!isValidEntityObject(req.body)) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }
  try {
    const id = req.params.id;
    const updatedAt = sqliteDb.updateCustomer(id, req.body);
    if (!updatedAt) {
      res.status(404).json({ error: 'Cliente não encontrado.' });
      return;
    }
    res.json({ ok: true, updatedAt });
  } catch (err) {
    console.error('Erro ao atualizar cliente:', err);
    res.status(500).json({ error: 'Falha ao atualizar cliente no banco de dados.' });
  }
});

app.delete('/api/customers/:id', requireAdmin, (req: Request, res: Response) => {
  try {
    const id = req.params.id;
    const updatedAt = sqliteDb.deleteCustomer(id);
    if (!updatedAt) {
      res.status(404).json({ error: 'Cliente não encontrado.' });
      return;
    }
    res.json({ ok: true, updatedAt });
  } catch (err) {
    console.error('Erro ao excluir cliente:', err);
    res.status(500).json({ error: 'Falha ao excluir cliente do banco de dados.' });
  }
});

// Mount Vite in dev or static dist in production
async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(ROOT_DIR, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js') || filePath.endsWith('registerSW.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.endsWith('manifest.json')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'public, max-age=3600');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
          }
        },
      })
    );
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Rota de API não encontrada.' });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(`Coruja Lava Jato servidor (SQLite WAL) rodando em http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  });

  const gracefulShutdown = () => {
    const forceExit = setTimeout(() => {
      sqliteDb.checkpointAndClose();
      process.exit(0);
    }, 4000);
    forceExit.unref();
    server.close(() => {
      clearTimeout(forceExit);
      sqliteDb.checkpointAndClose();
      process.exit(0);
    });
  };
  process.on('SIGINT', gracefulShutdown);
  process.on('SIGTERM', gracefulShutdown);
}

startServer().catch((err) => {
  console.error('Erro ao iniciar servidor:', err);
  sqliteDb.checkpointAndClose();
  process.exit(1);
});
