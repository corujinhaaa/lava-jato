import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'lavajato-db.json');

interface StoredDatabase {
  updatedAt: string;
  version: number;
  data: Record<string, unknown>;
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readDatabase(): StoredDatabase | null {
  ensureDataDir();
  if (!fs.existsSync(DB_FILE)) return null;
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as StoredDatabase;
    if (parsed && typeof parsed === 'object' && parsed.data) {
      return parsed;
    }
    return null;
  } catch (err) {
    console.error('Erro ao ler banco de dados local:', err);
    return null;
  }
}

function writeDatabase(data: Record<string, unknown>): StoredDatabase {
  ensureDataDir();
  const payload: StoredDatabase = {
    updatedAt: new Date().toISOString(),
    version: 2,
    data,
  };
  const tmpFile = `${DB_FILE}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf-8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {
      // Ignore cleanup error
    }
    throw err;
  }
  return payload;
}

function getArray(data: Record<string, unknown>, key: string): Array<Record<string, unknown>> {
  const val = data[key];
  return Array.isArray(val) ? (val as Array<Record<string, unknown>>) : [];
}

function isValidEntityObject(body: unknown): body is Record<string, unknown> {
  return Boolean(body) && typeof body === 'object' && !Array.isArray(body);
}

const app = express();
app.use(express.json({ limit: '5mb' }));
app.use(
  (
    err: { type?: string } & Error,
    _req: Request,
    res: Response,
    next: NextFunction
  ) => {
    if (err && err.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'JSON inválido na requisição.' });
      return;
    }
    next(err);
  }
);

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  const db = readDatabase();
  const customersCount = db ? getArray(db.data, 'customers').length : 0;
  const appointmentsCount = db ? getArray(db.data, 'appointments').length : 0;
  res.json({
    ok: true,
    engine: 'JSON File Database',
    initialized: Boolean(db),
    updatedAt: db?.updatedAt ?? null,
    counts: {
      customers: customersCount,
      appointments: appointmentsCount,
    },
  });
});

// Load entire DB state
app.get('/api/db', (_req: Request, res: Response) => {
  const db = readDatabase();
  if (!db) {
    res.json({ initialized: false, updatedAt: null, data: null });
    return;
  }
  res.json({ initialized: true, updatedAt: db.updatedAt, data: db.data });
});

// Persist entire DB state atomically
app.put('/api/db', (req: Request, res: Response) => {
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
    const saved = writeDatabase(incoming);
    res.json({ ok: true, updatedAt: saved.updatedAt });
  } catch (err) {
    console.error('Erro ao salvar banco de dados:', err);
    res.status(500).json({ error: 'Falha ao gravar arquivo do banco de dados.' });
  }
});

// Export backup JSON
app.get('/api/export', (_req: Request, res: Response) => {
  const db = readDatabase();
  if (!db) {
    res.status(404).json({ error: 'Banco de dados ainda vazio.' });
    return;
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="coruja-lava-jato-backup-${new Date().toISOString().slice(0, 10)}.json"`
  );
  res.send(JSON.stringify(db, null, 2));
});

// Granular Customer CRUD endpoints
app.get('/api/customers', (_req: Request, res: Response) => {
  const db = readDatabase();
  res.json({ customers: db ? getArray(db.data, 'customers') : [] });
});

app.post('/api/customers', (req: Request, res: Response) => {
  if (!isValidEntityObject(req.body) || typeof req.body.name !== 'string') {
    res.status(400).json({ error: 'Dados do cliente inválidos.' });
    return;
  }
  const db = readDatabase();
  if (!db) {
    res.status(409).json({ error: 'Banco de dados ainda não inicializado.' });
    return;
  }
  try {
    const customers = getArray(db.data, 'customers');
    const next = [req.body, ...customers];
    const saved = writeDatabase({ ...db.data, customers: next });
    res.status(201).json({ ok: true, updatedAt: saved.updatedAt, customer: req.body });
  } catch (err) {
    console.error('Erro ao cadastrar cliente:', err);
    res.status(500).json({ error: 'Falha ao salvar cliente no banco de dados.' });
  }
});

app.put('/api/customers/:id', (req: Request, res: Response) => {
  if (!isValidEntityObject(req.body)) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }
  const db = readDatabase();
  if (!db) {
    res.status(404).json({ error: 'Banco de dados não encontrado.' });
    return;
  }
  try {
    const id = req.params.id;
    const customers = getArray(db.data, 'customers').map((c) =>
      c.id === id ? { ...c, ...req.body, id } : c
    );
    const saved = writeDatabase({ ...db.data, customers });
    res.json({ ok: true, updatedAt: saved.updatedAt });
  } catch (err) {
    console.error('Erro ao atualizar cliente:', err);
    res.status(500).json({ error: 'Falha ao atualizar cliente no banco de dados.' });
  }
});

app.delete('/api/customers/:id', (req: Request, res: Response) => {
  const db = readDatabase();
  if (!db) {
    res.status(404).json({ error: 'Banco de dados não encontrado.' });
    return;
  }
  try {
    const id = req.params.id;
    const customers = getArray(db.data, 'customers').filter((c) => c.id !== id);
    const appointments = getArray(db.data, 'appointments').filter((a) => a.customerId !== id);
    const saved = writeDatabase({ ...db.data, customers, appointments });
    res.json({ ok: true, updatedAt: saved.updatedAt });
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
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Coruja Lava Jato servidor rodando em http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Erro ao iniciar servidor:', err);
  process.exit(1);
});
