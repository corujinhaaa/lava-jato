import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type CollectionKey =
  | 'customers'
  | 'appointments'
  | 'receipts'
  | 'extraServices'
  | 'partners'
  | 'notifications'
  | 'financialEntries'
  | 'inventoryItems'
  | 'inventoryMovements'
  | 'uberGroups'
  | 'plans'
  | 'templates';

export type SettingsKey =
  | 'loyaltySettings'
  | 'proximityConfig'
  | 'financialSettings'
  | 'servicePricing';

export interface StoredDatabaseSnapshot {
  updatedAt: string;
  version: number;
  data: Record<string, unknown>;
}

export interface StoredAdminAuth {
  salt: string;
  hash: string;
  createdAt: string;
  updatedAt: string;
}

const COLLECTION_TABLE_MAP: Record<CollectionKey, string> = {
  customers: 'customers',
  appointments: 'appointments',
  receipts: 'receipts',
  extraServices: 'extra_services',
  partners: 'partners',
  notifications: 'notifications',
  financialEntries: 'financial_entries',
  inventoryItems: 'inventory_items',
  inventoryMovements: 'inventory_movements',
  uberGroups: 'uber_groups',
  plans: 'plans',
  templates: 'templates',
};

const ALL_COLLECTIONS = Object.keys(COLLECTION_TABLE_MAP) as CollectionKey[];

function getBrazilDateStamp(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function getBrazilTimeStamp(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
    .format(date)
    .replace(/:/g, '');
}
const SETTINGS_KEYS: SettingsKey[] = [
  'loyaltySettings',
  'proximityConfig',
  'financialSettings',
  'servicePricing',
];

function isValidEntityObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeDigits(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/\D/g, '') : '';
}

function normalizePlate(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase() : '';
}

function phonesMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const stripCountry = (d: string) => (d.startsWith('55') && d.length >= 12 ? d.slice(2) : d);
  const ca = stripCountry(a);
  const cb = stripCountry(b);
  if (ca === cb) return true;
  if (ca.length >= 10 && cb.length >= 10) {
    return ca.slice(0, 2) === cb.slice(0, 2) && ca.slice(-8) === cb.slice(-8);
  }
  return false;
}

function parseJsonSafe<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class LavaJatoSqliteDb {
  private readonly db: DatabaseSync;
  private readonly dataDir: string;
  private readonly dbPath: string;
  private readonly backupsDir: string;
  private readonly legacyDbPath: string;
  private readonly legacyAdminAuthPath: string;
  private lastDailyBackupDate: string = '';

  constructor(dataDir: string) {
    this.dataDir = path.resolve(dataDir);
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
    this.backupsDir = path.join(this.dataDir, 'backups');
    if (!fs.existsSync(this.backupsDir)) {
      fs.mkdirSync(this.backupsDir, { recursive: true });
    }
    this.dbPath = path.join(this.dataDir, 'lavajato.sqlite');
    this.legacyDbPath = path.join(this.dataDir, 'lavajato-db.json');
    this.legacyAdminAuthPath = path.join(this.dataDir, 'admin-auth.json');

    this.db = new DatabaseSync(this.dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec('PRAGMA foreign_keys = ON;');

    this.initSchema();
    this.migrateLegacyFilesIfNeeded();
    if (this.isInitialized()) {
      this.ensureDailyBackup();
    }
  }

  public getDbPath(): string {
    return this.dbPath;
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS customers (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL DEFAULT '',
        phone_digits TEXT NOT NULL DEFAULT '',
        plate_norm TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_customers_phone_plate
        ON customers (phone_digits, plate_norm);

      CREATE TABLE IF NOT EXISTS appointments (
        id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL DEFAULT '',
        date TEXT NOT NULL DEFAULT '',
        time TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_appointments_customer
        ON appointments (customer_id);
      CREATE INDEX IF NOT EXISTS idx_appointments_date
        ON appointments (date);

      CREATE TABLE IF NOT EXISTS receipts (
        id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL DEFAULT '',
        appointment_id TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_receipts_customer
        ON receipts (customer_id);

      CREATE TABLE IF NOT EXISTS extra_services (
        id TEXT PRIMARY KEY,
        sort_order INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS partners (
        id TEXT PRIMARY KEY,
        sort_order INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_customer
        ON notifications (customer_id);

      CREATE TABLE IF NOT EXISTS financial_entries (
        id TEXT PRIMARY KEY,
        date TEXT NOT NULL DEFAULT '',
        type TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_financial_entries_date
        ON financial_entries (date);

      CREATE TABLE IF NOT EXISTS inventory_items (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT '',
        quantity REAL NOT NULL DEFAULT 0,
        min_quantity REAL NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_inventory_items_category
        ON inventory_items (category);

      CREATE TABLE IF NOT EXISTS inventory_movements (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL DEFAULT '',
        type TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_inventory_movements_item
        ON inventory_movements (item_id);
      CREATE INDEX IF NOT EXISTS idx_inventory_movements_created
        ON inventory_movements (created_at);

      CREATE TABLE IF NOT EXISTS uber_groups (
        id TEXT PRIMARY KEY,
        coupon_code TEXT NOT NULL DEFAULT '',
        active INTEGER NOT NULL DEFAULT 1,
        sort_order INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_uber_groups_coupon
        ON uber_groups (coupon_code);

      CREATE TABLE IF NOT EXISTS plans (
        id TEXT PRIMARY KEY,
        sort_order INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS templates (
        id TEXT PRIMARY KEY,
        sort_order INTEGER NOT NULL DEFAULT 0,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS radar_positions (
        customer_id TEXT PRIMARY KEY,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_auth (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        salt TEXT NOT NULL,
        hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pending_pix_payments (
        payment_id TEXT PRIMARY KEY,
        customer_id TEXT NOT NULL,
        expected_amount REAL NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        appointment_payload_json TEXT NOT NULL,
        appointment_id TEXT,
        qr_code TEXT,
        qr_code_base64 TEXT,
        ticket_url TEXT,
        expires_at TEXT,
        approved_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  private runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      this.db.exec('COMMIT;');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback errors
      }
      throw err;
    }
  }

  private getMeta(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as
      | { value?: string }
      | undefined;
    return row && typeof row.value === 'string' ? row.value : null;
  }

  private setMeta(key: string, value: string): void {
    this.db
      .prepare(
        'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      )
      .run(key, value);
  }

  private touchUpdatedAt(): string {
    const now = new Date().toISOString();
    this.setMeta('initialized', '1');
    this.setMeta('version', '4');
    this.setMeta('updatedAt', now);
    return now;
  }

  private migrateLegacyFilesIfNeeded(): void {
    // Migrate legacy admin-auth.json if admin_auth table is empty
    if (!this.getAdminAuth() && fs.existsSync(this.legacyAdminAuthPath)) {
      try {
        const raw = fs.readFileSync(this.legacyAdminAuthPath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<StoredAdminAuth>;
        if (
          typeof parsed.salt === 'string' &&
          parsed.salt.length >= 16 &&
          typeof parsed.hash === 'string' &&
          parsed.hash.length >= 32
        ) {
          const now = new Date().toISOString();
          this.saveAdminAuth({
            salt: parsed.salt,
            hash: parsed.hash,
            createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : now,
            updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : now,
          });
        }
      } catch (err) {
        console.error('Aviso: não foi possível migrar admin-auth.json:', err);
      }
    }

    // Migrate legacy lavajato-db.json if SQLite DB is not yet initialized
    if (!this.isInitialized() && fs.existsSync(this.legacyDbPath)) {
      try {
        const raw = fs.readFileSync(this.legacyDbPath, 'utf-8');
        const parsed: unknown = JSON.parse(raw);
        const parsedObj = isValidEntityObject(parsed) ? parsed : null;
        const candidate: Record<string, unknown> | null =
          parsedObj && isValidEntityObject(parsedObj.data)
            ? parsedObj.data
            : parsedObj;
        if (candidate && Array.isArray(candidate.customers) && Array.isArray(candidate.plans)) {
          const updatedAt =
            parsedObj && typeof parsedObj.updatedAt === 'string'
              ? parsedObj.updatedAt
              : undefined;
          this.replaceDatabase(candidate, updatedAt);
          console.log('Dados migrados automaticamente de lavajato-db.json para SQLite (WAL).');
        }
      } catch (err) {
        console.error('Aviso: não foi possível migrar lavajato-db.json:', err);
      }
    }
  }

  public isInitialized(): boolean {
    return this.getMeta('initialized') === '1';
  }

  public getUpdatedAt(): string | null {
    return this.getMeta('updatedAt');
  }

  public getCounts(): {
    customers: number;
    appointments: number;
    receipts: number;
    financialEntries: number;
  } {
    const countTable = (table: string): number => {
      const row = this.db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get() as
        | { cnt?: number }
        | undefined;
      return Number(row?.cnt ?? 0);
    };
    return {
      customers: countTable('customers'),
      appointments: countTable('appointments'),
      receipts: countTable('receipts'),
      financialEntries: countTable('financial_entries'),
    };
  }

  // ===================================================================
  // Admin Auth (stored separately inside admin_auth table, never exported)
  // ===================================================================
  public getAdminAuth(): StoredAdminAuth | null {
    const row = this.db
      .prepare('SELECT salt, hash, created_at, updated_at FROM admin_auth WHERE id = 1')
      .get() as
      | { salt: string; hash: string; created_at: string; updated_at: string }
      | undefined;
    if (!row) return null;
    return {
      salt: row.salt,
      hash: row.hash,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  public saveAdminAuth(auth: StoredAdminAuth): void {
    this.db
      .prepare(
        `INSERT INTO admin_auth (id, salt, hash, created_at, updated_at)
         VALUES (1, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           salt = excluded.salt,
           hash = excluded.hash,
           updated_at = excluded.updated_at`
      )
      .run(auth.salt, auth.hash, auth.createdAt, auth.updatedAt);
  }

  // ===================================================================
  // Collection row helpers
  // ===================================================================
  private readCollection(collection: CollectionKey): Array<Record<string, unknown>> {
    const table = COLLECTION_TABLE_MAP[collection];
    const rows = this.db
      .prepare(`SELECT data_json FROM ${table} ORDER BY sort_order ASC, rowid ASC`)
      .all() as Array<{ data_json: string }>;
    const list: Array<Record<string, unknown>> = [];
    for (const row of rows) {
      const parsed = parseJsonSafe<unknown>(row.data_json, null);
      if (isValidEntityObject(parsed)) {
        list.push(parsed);
      }
    }
    return list;
  }

  private getMinSortOrder(collection: CollectionKey): number {
    const table = COLLECTION_TABLE_MAP[collection];
    const row = this.db.prepare(`SELECT MIN(sort_order) AS min_order FROM ${table}`).get() as
      | { min_order?: number | null }
      | undefined;
    return typeof row?.min_order === 'number' ? row.min_order : 0;
  }

  private upsertCollectionRowInternal(
    collection: CollectionKey,
    item: Record<string, unknown>,
    sortOrderOverride?: number
  ): void {
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id) return;
    const now = new Date().toISOString();
    const record: Record<string, unknown> = { ...item, id };
    const table = COLLECTION_TABLE_MAP[collection];

    let sortOrder = sortOrderOverride;
    if (sortOrder === undefined) {
      const existing = this.db
        .prepare(`SELECT sort_order, data_json FROM ${table} WHERE id = ?`)
        .get(id) as { sort_order?: number; data_json?: string } | undefined;
      if (existing) {
        sortOrder = typeof existing.sort_order === 'number' ? existing.sort_order : 0;
        const prevObj = parseJsonSafe<unknown>(existing.data_json ?? '', null);
        if (isValidEntityObject(prevObj)) {
          Object.assign(record, { ...prevObj, ...item, id });
        }
      } else {
        sortOrder = this.getMinSortOrder(collection) - 1;
      }
    }

    const dataJson = JSON.stringify(record);

    switch (collection) {
      case 'customers':
        this.db
          .prepare(
            `INSERT INTO customers (id, name, phone_digits, plate_norm, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               phone_digits = excluded.phone_digits,
               plate_norm = excluded.plate_norm,
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
          )
          .run(
            id,
            typeof record.name === 'string' ? record.name : '',
            normalizeDigits(record.phone),
            normalizePlate(record.plate),
            sortOrder,
            dataJson,
            now
          );
        break;

      case 'appointments':
        this.db
          .prepare(
            `INSERT INTO appointments (id, customer_id, date, time, status, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               customer_id = excluded.customer_id,
               date = excluded.date,
               time = excluded.time,
               status = excluded.status,
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
          )
          .run(
            id,
            typeof record.customerId === 'string' ? record.customerId : '',
            typeof record.date === 'string' ? record.date : '',
            typeof record.time === 'string' ? record.time : '',
            typeof record.status === 'string' ? record.status : '',
            sortOrder,
            dataJson,
            now
          );
        break;

      case 'receipts':
        this.db
          .prepare(
            `INSERT INTO receipts (id, customer_id, appointment_id, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               customer_id = excluded.customer_id,
               appointment_id = excluded.appointment_id,
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
          )
          .run(
            id,
            typeof record.customerId === 'string' ? record.customerId : '',
            typeof record.appointmentId === 'string' ? record.appointmentId : '',
            sortOrder,
            dataJson,
            now
          );
        break;

      case 'notifications':
        this.db
          .prepare(
            `INSERT INTO notifications (id, customer_id, created_at, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               customer_id = excluded.customer_id,
               created_at = excluded.created_at,
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
          )
          .run(
            id,
            typeof record.customerId === 'string' ? record.customerId : '',
            typeof record.createdAt === 'string' ? record.createdAt : now,
            sortOrder,
            dataJson,
            now
          );
        break;

      case 'financialEntries':
        this.db
          .prepare(
            `INSERT INTO financial_entries (id, date, type, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               date = excluded.date,
               type = excluded.type,
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
          )
          .run(
            id,
            typeof record.date === 'string' ? record.date : '',
            typeof record.type === 'string' ? record.type : '',
            sortOrder,
            dataJson,
            now
          );
        break;

      case 'inventoryItems':
        this.db
          .prepare(
            `INSERT INTO inventory_items (id, name, category, quantity, min_quantity, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               category = excluded.category,
               quantity = excluded.quantity,
               min_quantity = excluded.min_quantity,
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
          )
          .run(
            id,
            typeof record.name === 'string' ? record.name : '',
            typeof record.category === 'string' ? record.category : '',
            typeof record.quantity === 'number' && Number.isFinite(record.quantity)
              ? record.quantity
              : 0,
            typeof record.minQuantity === 'number' && Number.isFinite(record.minQuantity)
              ? record.minQuantity
              : 0,
            sortOrder,
            dataJson,
            now
          );
        break;

      case 'inventoryMovements':
        this.db
          .prepare(
            `INSERT INTO inventory_movements (id, item_id, type, created_at, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               item_id = excluded.item_id,
               type = excluded.type,
               created_at = excluded.created_at,
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
          )
          .run(
            id,
            typeof record.itemId === 'string' ? record.itemId : '',
            typeof record.type === 'string' ? record.type : '',
            typeof record.createdAt === 'string' ? record.createdAt : now,
            sortOrder,
            dataJson,
            now
          );
        break;

      case 'uberGroups':
        this.db
          .prepare(
            `INSERT INTO uber_groups (id, coupon_code, active, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               coupon_code = excluded.coupon_code,
               active = excluded.active,
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
          )
          .run(
            id,
            typeof record.couponCode === 'string' ? record.couponCode.toUpperCase() : '',
            record.active === false ? 0 : 1,
            sortOrder,
            dataJson,
            now
          );
        break;

      default:
        this.db
          .prepare(
            `INSERT INTO ${table} (id, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
          )
          .run(id, sortOrder, dataJson, now);
        break;
    }
  }

  private trimNotificationsIfNeeded(): void {
    this.db.exec(`
      DELETE FROM notifications
      WHERE id NOT IN (
        SELECT id FROM notifications ORDER BY sort_order ASC, rowid ASC LIMIT 120
      );
    `);
  }

  private trimInventoryMovementsIfNeeded(): void {
    this.db.exec(`
      DELETE FROM inventory_movements
      WHERE id NOT IN (
        SELECT id FROM inventory_movements ORDER BY sort_order ASC, rowid ASC LIMIT 300
      );
    `);
  }

  private deleteCollectionRowInternal(collection: CollectionKey, id: string): boolean {
    const table = COLLECTION_TABLE_MAP[collection];
    const result = this.db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    if (collection === 'customers') {
      this.db.prepare('DELETE FROM appointments WHERE customer_id = ?').run(id);
      this.db.prepare('DELETE FROM radar_positions WHERE customer_id = ?').run(id);
    }
    return Number(result.changes ?? 0) > 0;
  }

  // ===================================================================
  // Public Read / Write API
  // ===================================================================
  public readDatabase(): StoredDatabaseSnapshot | null {
    if (!this.isInitialized()) return null;

    const data: Record<string, unknown> = {};
    for (const col of ALL_COLLECTIONS) {
      data[col] = this.readCollection(col);
    }

    const radarRows = this.db
      .prepare('SELECT customer_id, data_json FROM radar_positions')
      .all() as Array<{ customer_id: string; data_json: string }>;
    const radarPositions: Record<string, unknown> = {};
    for (const row of radarRows) {
      const parsed = parseJsonSafe<unknown>(row.data_json, null);
      if (isValidEntityObject(parsed)) {
        radarPositions[row.customer_id] = parsed;
      }
    }
    data.radarPositions = radarPositions;

    const settingRows = this.db
      .prepare('SELECT key, data_json FROM app_settings')
      .all() as Array<{ key: string; data_json: string }>;
    for (const row of settingRows) {
      data[row.key] = parseJsonSafe<unknown>(row.data_json, null);
    }

    return {
      updatedAt: this.getUpdatedAt() ?? new Date().toISOString(),
      version: Number(this.getMeta('version') ?? '4'),
      data,
    };
  }

  public replaceDatabase(data: Record<string, unknown>, updatedAtOverride?: string): StoredDatabaseSnapshot {
    const now = updatedAtOverride ?? new Date().toISOString();
    this.runInTransaction(() => {
      for (const col of ALL_COLLECTIONS) {
        const table = COLLECTION_TABLE_MAP[col];
        this.db.exec(`DELETE FROM ${table};`);
        const list = Array.isArray(data[col]) ? (data[col] as unknown[]) : [];
        list.forEach((rawItem, index) => {
          if (isValidEntityObject(rawItem) && typeof rawItem.id === 'string' && rawItem.id.trim()) {
            this.upsertCollectionRowInternal(col, rawItem, index);
          }
        });
      }

      this.db.exec('DELETE FROM radar_positions;');
      if (isValidEntityObject(data.radarPositions)) {
        const stmt = this.db.prepare(
          'INSERT INTO radar_positions (customer_id, data_json, updated_at) VALUES (?, ?, ?)'
        );
        for (const [cid, pos] of Object.entries(data.radarPositions)) {
          if (isValidEntityObject(pos)) {
            stmt.run(cid, JSON.stringify(pos), now);
          }
        }
      }

      this.db.exec('DELETE FROM app_settings;');
      const settingStmt = this.db.prepare(
        'INSERT INTO app_settings (key, data_json, updated_at) VALUES (?, ?, ?)'
      );
      for (const key of SETTINGS_KEYS) {
        if (isValidEntityObject(data[key])) {
          settingStmt.run(key, JSON.stringify(data[key]), now);
        }
      }
      if (typeof data.activeScreenTheme === 'string' && data.activeScreenTheme.trim()) {
        settingStmt.run(
          'activeScreenTheme',
          JSON.stringify(data.activeScreenTheme.trim()),
          now
        );
      }

      this.setMeta('initialized', '1');
      this.setMeta('version', '4');
      this.setMeta('updatedAt', now);
    });

    this.ensureDailyBackup();
    return this.readDatabase()!;
  }

  public applySyncOps(ops: unknown[]): {
    applied: number;
    updatedAt: string;
    data: Record<string, unknown>;
  } {
    let applied = 0;
    let updatedAt = this.getUpdatedAt() ?? new Date().toISOString();

    this.runInTransaction(() => {
      const now = new Date().toISOString();
      for (const rawOp of ops.slice(0, 500)) {
        if (!isValidEntityObject(rawOp) || typeof rawOp.kind !== 'string') continue;

        if (rawOp.kind === 'upsert') {
          const col = rawOp.collection as CollectionKey;
          if (!Object.prototype.hasOwnProperty.call(COLLECTION_TABLE_MAP, col)) continue;
          if (!isValidEntityObject(rawOp.item) || typeof rawOp.item.id !== 'string' || !rawOp.item.id.trim()) {
            continue;
          }
          this.upsertCollectionRowInternal(col, rawOp.item);
          if (col === 'notifications') this.trimNotificationsIfNeeded();
          if (col === 'inventoryMovements') this.trimInventoryMovementsIfNeeded();
          applied += 1;
        } else if (rawOp.kind === 'delete') {
          const col = rawOp.collection as CollectionKey;
          if (!Object.prototype.hasOwnProperty.call(COLLECTION_TABLE_MAP, col)) continue;
          if (typeof rawOp.id !== 'string' || !rawOp.id.trim()) continue;
          this.deleteCollectionRowInternal(col, rawOp.id.trim());
          applied += 1;
        } else if (rawOp.kind === 'radar_set') {
          if (
            typeof rawOp.customerId !== 'string' ||
            !rawOp.customerId.trim() ||
            !isValidEntityObject(rawOp.position)
          ) {
            continue;
          }
          this.db
            .prepare(
              `INSERT INTO radar_positions (customer_id, data_json, updated_at)
               VALUES (?, ?, ?)
               ON CONFLICT(customer_id) DO UPDATE SET
                 data_json = excluded.data_json,
                 updated_at = excluded.updated_at`
            )
            .run(rawOp.customerId.trim(), JSON.stringify(rawOp.position), now);
          applied += 1;
        } else if (rawOp.kind === 'radar_delete') {
          if (typeof rawOp.customerId !== 'string' || !rawOp.customerId.trim()) continue;
          this.db
            .prepare('DELETE FROM radar_positions WHERE customer_id = ?')
            .run(rawOp.customerId.trim());
          applied += 1;
        } else if (rawOp.kind === 'settings_patch') {
          const key = rawOp.key as SettingsKey;
          if (!SETTINGS_KEYS.includes(key) || !isValidEntityObject(rawOp.value)) continue;
          const existingRow = this.db
            .prepare('SELECT data_json FROM app_settings WHERE key = ?')
            .get(key) as { data_json?: string } | undefined;
          const existingObj = existingRow?.data_json
            ? parseJsonSafe<unknown>(existingRow.data_json, {})
            : {};
          const merged = {
            ...(isValidEntityObject(existingObj) ? existingObj : {}),
            ...rawOp.value,
          };
          this.db
            .prepare(
              `INSERT INTO app_settings (key, data_json, updated_at)
               VALUES (?, ?, ?)
               ON CONFLICT(key) DO UPDATE SET
                 data_json = excluded.data_json,
                 updated_at = excluded.updated_at`
            )
            .run(key, JSON.stringify(merged), now);
          applied += 1;
        } else if (rawOp.kind === 'theme_set') {
          if (typeof rawOp.value !== 'string' || !rawOp.value.trim()) continue;
          this.db
            .prepare(
              `INSERT INTO app_settings (key, data_json, updated_at)
               VALUES ('activeScreenTheme', ?, ?)
               ON CONFLICT(key) DO UPDATE SET
                 data_json = excluded.data_json,
                 updated_at = excluded.updated_at`
            )
            .run(JSON.stringify(rawOp.value.trim()), now);
          applied += 1;
        }
      }

      if (applied > 0) {
        updatedAt = this.touchUpdatedAt();
      }
    });

    if (applied > 0) {
      this.ensureDailyBackup();
    }
    const snapshot = this.readDatabase();
    return {
      applied,
      updatedAt,
      data: snapshot?.data ?? {},
    };
  }

  // ===================================================================
  // Indexed Public Portal & Granular Customer Helpers
  // ===================================================================
  public getPublicPortalInfo(): {
    initialized: boolean;
    updatedAt: string | null;
    plans: Array<Record<string, unknown>>;
    extraServices: Array<Record<string, unknown>>;
    partners: Array<Record<string, unknown>>;
    proximityConfig: Record<string, unknown> | null;
    loyaltySettings: Record<string, unknown> | null;
    financialSettings: Record<string, unknown>;
    servicePricing: Record<string, unknown> | null;
  } {
    if (!this.isInitialized()) {
      return {
        initialized: false,
        updatedAt: null,
        plans: [],
        extraServices: [],
        partners: [],
        proximityConfig: null,
        loyaltySettings: null,
        financialSettings: { defaultPaymentMethod: 'PIX' },
        servicePricing: null,
      };
    }

    const readSetting = (key: string): unknown => {
      const row = this.db
        .prepare('SELECT data_json FROM app_settings WHERE key = ?')
        .get(key) as { data_json?: string } | undefined;
      return row?.data_json ? parseJsonSafe<unknown>(row.data_json, null) : null;
    };

    const rawFin = readSetting('financialSettings');
    const rawAccepted =
      isValidEntityObject(rawFin) && isValidEntityObject(rawFin.acceptedMethods)
        ? rawFin.acceptedMethods
        : null;
    const safeFin: Record<string, unknown> = isValidEntityObject(rawFin)
      ? {
          pixKeyType: rawFin.pixKeyType ?? 'Telefone',
          pixKey: typeof rawFin.pixKey === 'string' ? rawFin.pixKey : '',
          pixReceiverName:
            typeof rawFin.pixReceiverName === 'string' ? rawFin.pixReceiverName : '',
          defaultPaymentMethod: rawFin.defaultPaymentMethod ?? 'PIX',
          ...(rawAccepted
            ? {
                acceptedMethods: {
                  pix: rawAccepted.pix !== false,
                  creditCard: rawAccepted.creditCard !== false,
                  debitCard: rawAccepted.debitCard !== false,
                  cash: rawAccepted.cash !== false,
                  clubPlan: rawAccepted.clubPlan !== false,
                },
              }
            : {}),
        }
      : { defaultPaymentMethod: 'PIX' };

    const prox = readSetting('proximityConfig');
    const loy = readSetting('loyaltySettings');
    const pricing = readSetting('servicePricing');

    return {
      initialized: true,
      updatedAt: this.getUpdatedAt(),
      plans: this.readCollection('plans'),
      extraServices: this.readCollection('extraServices'),
      partners: this.readCollection('partners'),
      proximityConfig: isValidEntityObject(prox) ? prox : null,
      loyaltySettings: isValidEntityObject(loy) ? loy : null,
      financialSettings: safeFin,
      servicePricing: isValidEntityObject(pricing) ? pricing : null,
    };
  }

  public findVerifiedCustomer(
    phone: string,
    plate: string,
    customerId?: string
  ): Record<string, unknown> | null {
    const pDigits = normalizeDigits(phone);
    const pPlate = normalizePlate(plate);
    if (pDigits.length < 8 || pPlate.length < 5) return null;

    const rows = customerId
      ? (this.db
          .prepare('SELECT phone_digits, data_json FROM customers WHERE id = ? AND plate_norm = ?')
          .all(customerId, pPlate) as Array<{ phone_digits: string; data_json: string }>)
      : (this.db
          .prepare('SELECT phone_digits, data_json FROM customers WHERE plate_norm = ?')
          .all(pPlate) as Array<{ phone_digits: string; data_json: string }>);

    for (const row of rows) {
      if (phonesMatch(row.phone_digits, pDigits)) {
        const parsed = parseJsonSafe<unknown>(row.data_json, null);
        if (isValidEntityObject(parsed)) return parsed;
      }
    }
    return null;
  }

  public getCustomerPortalBundle(customerId: string): {
    appointments: Array<Record<string, unknown>>;
    receipts: Array<Record<string, unknown>>;
    notifications: Array<Record<string, unknown>>;
    radarPosition: Record<string, unknown> | null;
  } {
    const readByCustomer = (table: string): Array<Record<string, unknown>> => {
      const rows = this.db
        .prepare(
          `SELECT data_json FROM ${table} WHERE customer_id = ? ORDER BY sort_order ASC, rowid ASC`
        )
        .all(customerId) as Array<{ data_json: string }>;
      const list: Array<Record<string, unknown>> = [];
      for (const row of rows) {
        const parsed = parseJsonSafe<unknown>(row.data_json, null);
        if (isValidEntityObject(parsed)) list.push(parsed);
      }
      return list;
    };

    const radarRow = this.db
      .prepare('SELECT data_json FROM radar_positions WHERE customer_id = ?')
      .get(customerId) as { data_json?: string } | undefined;
    const radarParsed = radarRow?.data_json
      ? parseJsonSafe<unknown>(radarRow.data_json, null)
      : null;

    return {
      appointments: readByCustomer('appointments'),
      receipts: readByCustomer('receipts'),
      notifications: readByCustomer('notifications'),
      radarPosition: isValidEntityObject(radarParsed) ? radarParsed : null,
    };
  }

  public insertPublicAppointment(appointment: Record<string, unknown>): string {
    return this.runInTransaction(() => {
      this.upsertCollectionRowInternal('appointments', appointment);
      return this.touchUpdatedAt();
    });
  }

  public createPendingPixPayment(input: {
    paymentId: string;
    customerId: string;
    expectedAmount: number;
    appointmentPayload: Record<string, unknown>;
    qrCode: string;
    qrCodeBase64: string;
    ticketUrl?: string;
    expiresAt?: string;
  }): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO pending_pix_payments (
           payment_id, customer_id, expected_amount, status,
           appointment_payload_json, qr_code, qr_code_base64, ticket_url,
           expires_at, created_at, updated_at
         ) VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.paymentId,
        input.customerId,
        Number(input.expectedAmount.toFixed(2)),
        JSON.stringify(input.appointmentPayload),
        input.qrCode,
        input.qrCodeBase64,
        input.ticketUrl ?? null,
        input.expiresAt ?? null,
        now,
        now
      );
  }

  public getPendingPixPayment(paymentId: string): {
    paymentId: string;
    customerId: string;
    expectedAmount: number;
    status: string;
    appointmentPayload: Record<string, unknown> | null;
    appointmentId: string | null;
    qrCode: string;
    qrCodeBase64: string;
    ticketUrl: string | null;
    expiresAt: string | null;
    approvedAt: string | null;
  } | null {
    const row = this.db
      .prepare(
        `SELECT payment_id, customer_id, expected_amount, status,
                appointment_payload_json, appointment_id, qr_code, qr_code_base64,
                ticket_url, expires_at, approved_at
         FROM pending_pix_payments
         WHERE payment_id = ?`
      )
      .get(paymentId) as
      | {
          payment_id: string;
          customer_id: string;
          expected_amount: number;
          status: string;
          appointment_payload_json: string;
          appointment_id: string | null;
          qr_code: string | null;
          qr_code_base64: string | null;
          ticket_url: string | null;
          expires_at: string | null;
          approved_at: string | null;
        }
      | undefined;
    if (!row) return null;
    const parsed = parseJsonSafe<unknown>(row.appointment_payload_json, null);
    return {
      paymentId: row.payment_id,
      customerId: row.customer_id,
      expectedAmount: Number(row.expected_amount),
      status: row.status,
      appointmentPayload: isValidEntityObject(parsed) ? parsed : null,
      appointmentId: row.appointment_id,
      qrCode: row.qr_code ?? '',
      qrCodeBase64: row.qr_code_base64 ?? '',
      ticketUrl: row.ticket_url,
      expiresAt: row.expires_at,
      approvedAt: row.approved_at,
    };
  }

  public markPendingPixStatus(paymentId: string, status: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE pending_pix_payments
         SET status = ?, updated_at = ?
         WHERE payment_id = ? AND status != 'approved'`
      )
      .run(status, now, paymentId);
  }

  public finalizeApprovedPixPayment(input: {
    paymentId: string;
    approvedAmount: number;
    approvedAt?: string;
    appointmentId: string;
    financialEntryId: string;
  }): {
    ok: boolean;
    alreadyFinalized: boolean;
    reason?: 'not_found' | 'amount_mismatch' | 'invalid_payload';
    appointment: Record<string, unknown> | null;
    updatedAt: string | null;
  } {
    return this.runInTransaction(() => {
      const existing = this.getPendingPixPayment(input.paymentId);
      if (!existing) {
        return {
          ok: false,
          alreadyFinalized: false,
          reason: 'not_found',
          appointment: null,
          updatedAt: null,
        };
      }
      if (existing.status === 'approved' && existing.appointmentId) {
        const apptRow = this.db
          .prepare('SELECT data_json FROM appointments WHERE id = ?')
          .get(existing.appointmentId) as { data_json?: string } | undefined;
        const appt = apptRow?.data_json
          ? parseJsonSafe<Record<string, unknown> | null>(apptRow.data_json, null)
          : null;
        return {
          ok: true,
          alreadyFinalized: true,
          appointment: appt,
          updatedAt: this.getUpdatedAt(),
        };
      }
      if (input.approvedAmount + 0.01 < existing.expectedAmount) {
        return {
          ok: false,
          alreadyFinalized: false,
          reason: 'amount_mismatch',
          appointment: null,
          updatedAt: null,
        };
      }
      if (!existing.appointmentPayload) {
        return {
          ok: false,
          alreadyFinalized: false,
          reason: 'invalid_payload',
          appointment: null,
          updatedAt: null,
        };
      }

      const now = input.approvedAt || new Date().toISOString();
      const appointment: Record<string, unknown> = {
        ...existing.appointmentPayload,
        id: input.appointmentId,
        status: 'Confirmado',
        depositRequired: true,
        depositPercent: 50,
        depositAmount: existing.expectedAmount,
        depositPaid: true,
        depositPaymentMethod: 'PIX',
        depositPaidAt: now,
        mercadoPagoPaymentId: input.paymentId,
        createdAt: now,
      };
      this.upsertCollectionRowInternal('appointments', appointment);

      const dateStr =
        typeof appointment.date === 'string' ? appointment.date : getBrazilDateStamp();
      const timeStr = typeof appointment.time === 'string' ? appointment.time : '';
      const serviceStr =
        typeof appointment.service === 'string' ? appointment.service : 'Serviço';
      const customerName =
        typeof appointment.customerName === 'string' ? appointment.customerName : 'Cliente';

      const finEntry: Record<string, unknown> = {
        id: input.financialEntryId,
        type: 'entrada',
        category: 'Sinal de Agendamento (50%)',
        description: `Sinal 50% PIX (Mercado Pago #${input.paymentId}) — ${customerName} · ${serviceStr}${timeStr ? ` (${timeStr})` : ''}`,
        amount: existing.expectedAmount,
        date: getBrazilDateStamp(),
        paymentMethod: 'PIX',
        status: 'pago',
        customerId: existing.customerId,
        customerName,
        referenceId: input.appointmentId,
        notes: `Agendado para ${dateStr}${timeStr ? ` às ${timeStr}` : ''} · Confirmado automaticamente pelo Mercado Pago.`,
        createdAt: now,
      };
      this.upsertCollectionRowInternal('financialEntries', finEntry);

      this.db
        .prepare(
          `UPDATE pending_pix_payments
           SET status = 'approved',
               appointment_id = ?,
               approved_at = ?,
               updated_at = ?
           WHERE payment_id = ?`
        )
        .run(input.appointmentId, now, now, input.paymentId);

      const updatedAt = this.touchUpdatedAt();
      return {
        ok: true,
        alreadyFinalized: false,
        appointment,
        updatedAt,
      };
    });
  }

  public setRadarPosition(customerId: string, position: Record<string, unknown>): string {
    return this.runInTransaction(() => {
      const now = new Date().toISOString();
      this.db
        .prepare(
          `INSERT INTO radar_positions (customer_id, data_json, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(customer_id) DO UPDATE SET
             data_json = excluded.data_json,
             updated_at = excluded.updated_at`
        )
        .run(customerId, JSON.stringify(position), now);
      return this.touchUpdatedAt();
    });
  }

  public markNotificationsRead(customerId: string, notificationId: string | null): void {
    this.runInTransaction(() => {
      const rows = notificationId
        ? (this.db
            .prepare(
              'SELECT id, data_json FROM notifications WHERE customer_id = ? AND id = ?'
            )
            .all(customerId, notificationId) as Array<{ id: string; data_json: string }>)
        : (this.db
            .prepare('SELECT id, data_json FROM notifications WHERE customer_id = ?')
            .all(customerId) as Array<{ id: string; data_json: string }>);
      const now = new Date().toISOString();
      const updateStmt = this.db.prepare(
        'UPDATE notifications SET data_json = ?, updated_at = ? WHERE id = ?'
      );
      for (const row of rows) {
        const parsed = parseJsonSafe<unknown>(row.data_json, null);
        if (isValidEntityObject(parsed)) {
          updateStmt.run(JSON.stringify({ ...parsed, readByCustomer: true }), now, row.id);
        }
      }
      if (rows.length > 0) this.touchUpdatedAt();
    });
  }

  public getPublicQueueSnapshot(
    dateISO: string,
    currentCustomerId?: string
  ): {
    date: string;
    updatedAt: string;
    rampFree: boolean;
    activeCount: number;
    waitingCount: number;
    doneCount: number;
    totalToday: number;
    estimatedWaitMinutes: number;
    currentWash: Record<string, unknown> | null;
    lineup: Array<Record<string, unknown>>;
    myPosition: number | null;
  } {
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateISO)
      ? dateISO
      : getBrazilDateStamp();
    const updatedAt = this.getUpdatedAt() ?? new Date().toISOString();

    if (!this.isInitialized()) {
      return {
        date: safeDate,
        updatedAt,
        rampFree: true,
        activeCount: 0,
        waitingCount: 0,
        doneCount: 0,
        totalToday: 0,
        estimatedWaitMinutes: 0,
        currentWash: null,
        lineup: [],
        myPosition: null,
      };
    }

    const maskPlate = (raw: string): string => {
      const clean = raw.toUpperCase().replace(/[^A-Z0-9-]/g, '');
      const alnum = clean.replace(/-/g, '');
      if (alnum.length < 4) return '•••';
      const prefix = alnum.slice(0, 3);
      const suffix = alnum.slice(-2);
      return `${prefix}-••${suffix}`;
    };

    const planRows = this.db
      .prepare('SELECT id, data_json FROM plans ORDER BY sort_order ASC, rowid ASC')
      .all() as Array<{ id: string; data_json: string }>;
    const plans: Array<{ id: string; name: string; priceMonthly: number }> = [];
    for (const row of planRows) {
      const parsed = parseJsonSafe<unknown>(row.data_json, null);
      if (isValidEntityObject(parsed) && typeof parsed.id === 'string') {
        plans.push({
          id: parsed.id,
          name: typeof parsed.name === 'string' ? parsed.name : parsed.id,
          priceMonthly: typeof parsed.priceMonthly === 'number' ? parsed.priceMonthly : 0,
        });
      }
    }
    const rankedPlans = [...plans].sort((a, b) => b.priceMonthly - a.priceMonthly);
    const getPlanOrder = (planId: string | null | undefined): number => {
      if (!planId) return rankedPlans.length + 1;
      const idx = rankedPlans.findIndex((p) => p.id === planId);
      return idx === -1 ? rankedPlans.length + 1 : idx + 1;
    };
    const getPlanLabel = (planId: string | null | undefined): string | undefined => {
      if (!planId) return undefined;
      return rankedPlans.find((p) => p.id === planId)?.name;
    };

    const custRows = this.db
      .prepare('SELECT id, data_json FROM customers')
      .all() as Array<{ id: string; data_json: string }>;
    const customerPlanMap = new Map<string, string | null>();
    for (const row of custRows) {
      const parsed = parseJsonSafe<unknown>(row.data_json, null);
      if (isValidEntityObject(parsed)) {
        customerPlanMap.set(
          row.id,
          typeof parsed.planId === 'string' ? parsed.planId : null
        );
      }
    }

    const apptRows = this.db
      .prepare('SELECT data_json FROM appointments WHERE date = ? ORDER BY time ASC, rowid ASC')
      .all(safeDate) as Array<{ data_json: string }>;

    const appts: Array<Record<string, unknown>> = [];
    for (const row of apptRows) {
      const parsed = parseJsonSafe<unknown>(row.data_json, null);
      if (isValidEntityObject(parsed) && parsed.status !== 'Cancelado') {
        appts.push(parsed);
      }
    }

    const getPriorityScore = (appt: Record<string, unknown>): number => {
      const cid = typeof appt.customerId === 'string' ? appt.customerId : '';
      const effectivePlanId =
        appt.priorityPlanId !== undefined
          ? (typeof appt.priorityPlanId === 'string' ? appt.priorityPlanId : null)
          : (customerPlanMap.get(cid) ?? null);
      const baseRank = getPlanOrder(effectivePlanId);
      const fastTrackBonus = appt.vipFastTrack === true ? -0.5 : 0;
      const clubBonus = appt.bookingSource === 'clube' ? -0.1 : 0;
      return baseRank + fastTrackBonus + clubBonus;
    };

    const sortByPriority = (list: Array<Record<string, unknown>>) =>
      [...list].sort((a, b) => {
        const diff = getPriorityScore(a) - getPriorityScore(b);
        if (diff !== 0) return diff;
        return String(a.time ?? '').localeCompare(String(b.time ?? ''));
      });

    const washing = sortByPriority(appts.filter((a) => a.status === 'Em lavagem'));
    const waiting = sortByPriority(
      appts.filter((a) => a.status === 'Confirmado' || a.status === 'Pendente')
    );
    const done = appts.filter((a) => a.status === 'Concluído');

    const toPublicItem = (
      appt: Record<string, unknown>,
      position: number
    ): Record<string, unknown> => {
      const cid = typeof appt.customerId === 'string' ? appt.customerId : '';
      const effectivePlanId =
        appt.priorityPlanId !== undefined
          ? (typeof appt.priorityPlanId === 'string' ? appt.priorityPlanId : null)
          : (customerPlanMap.get(cid) ?? null);
      const rawLabel =
        typeof appt.vehicleLabel === 'string' && appt.vehicleLabel.trim()
          ? appt.vehicleLabel.trim()
          : typeof appt.vehicleCategory === 'string'
            ? appt.vehicleCategory.toUpperCase()
            : 'Veículo';
      const plateRaw = typeof appt.plate === 'string' ? appt.plate : '';
      const status =
        appt.status === 'Em lavagem' ||
        appt.status === 'Confirmado' ||
        appt.status === 'Pendente' ||
        appt.status === 'Concluído'
          ? appt.status
          : 'Pendente';

      return {
        position,
        status,
        vehicleSummary: rawLabel,
        plateMasked: maskPlate(plateRaw),
        time: typeof appt.time === 'string' ? appt.time : '--:--',
        vipFastTrack: appt.vipFastTrack === true,
        isOwnVehicle: Boolean(currentCustomerId && cid === currentCustomerId),
        planLabel: getPlanLabel(effectivePlanId),
      };
    };

    const washingItems = washing.map((a) => toPublicItem(a, 0));
    const waitingItems = waiting.map((a, idx) => toPublicItem(a, idx + 1));
    const lineup = [...washingItems, ...waitingItems];

    let myPosition: number | null = null;
    if (currentCustomerId) {
      const myWash = washing.find((a) => a.customerId === currentCustomerId);
      if (myWash) {
        myPosition = 0;
      } else {
        const myWaitIdx = waiting.findIndex((a) => a.customerId === currentCustomerId);
        if (myWaitIdx >= 0) myPosition = myWaitIdx + 1;
      }
    }

    const activeCount = washing.length;
    const waitingCount = waiting.length;
    const doneCount = done.length;
    const totalToday = activeCount + waitingCount + doneCount;
    const estimatedWaitMinutes =
      activeCount === 0 && waitingCount === 0
        ? 0
        : activeCount * 20 + waitingCount * 35;

    return {
      date: safeDate,
      updatedAt,
      rampFree: activeCount === 0,
      activeCount,
      waitingCount,
      doneCount,
      totalToday,
      estimatedWaitMinutes,
      currentWash: washingItems[0] ?? null,
      lineup,
      myPosition,
    };
  }

  public listCustomers(): Array<Record<string, unknown>> {
    return this.readCollection('customers');
  }

  public customerExists(id: string): boolean {
    const row = this.db.prepare('SELECT 1 AS ok FROM customers WHERE id = ?').get(id) as
      | { ok?: number }
      | undefined;
    return Boolean(row?.ok);
  }

  public createCustomer(customer: Record<string, unknown>): string {
    return this.runInTransaction(() => {
      this.upsertCollectionRowInternal('customers', customer);
      return this.touchUpdatedAt();
    });
  }

  public updateCustomer(id: string, patch: Record<string, unknown>): string | null {
    return this.runInTransaction(() => {
      if (!this.customerExists(id)) return null;
      this.upsertCollectionRowInternal('customers', { ...patch, id });
      return this.touchUpdatedAt();
    });
  }

  public deleteCustomer(id: string): string | null {
    return this.runInTransaction(() => {
      const deleted = this.deleteCollectionRowInternal('customers', id);
      if (!deleted) return null;
      return this.touchUpdatedAt();
    });
  }

  public countPendingCustomerBookingsForDate(customerId: string, dateISO: string): number {
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM appointments
         WHERE customer_id = ? AND date = ? AND status = 'Pendente'`
      )
      .get(customerId, dateISO) as { cnt?: number } | undefined;
    return Number(row?.cnt ?? 0);
  }

  public createRollingBackup(kind: 'daily' | 'pre-restore' | 'manual' = 'manual'): {
    fileName: string;
    sizeBytes: number;
    createdAt: string;
  } {
    const now = new Date();
    const dateStamp = getBrazilDateStamp(now);
    const timeStamp = getBrazilTimeStamp(now);
    const fileName =
      kind === 'daily'
        ? `daily-${dateStamp}.sqlite`
        : `${kind}-${dateStamp}-${timeStamp}.sqlite`;
    const targetPath = path.resolve(this.backupsDir, fileName);
    if (!targetPath.startsWith(this.backupsDir + path.sep)) {
      throw new Error('Caminho de backup inválido.');
    }

    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
    }

    try {
      // Safe escaped literal path for SQLite VACUUM INTO (atomic snapshot even in WAL mode)
      const escaped = targetPath.replace(/'/g, "''");
      this.db.exec(`VACUUM INTO '${escaped}';`);
    } catch {
      this.db.exec('PRAGMA wal_checkpoint(PASSIVE);');
      fs.copyFileSync(this.dbPath, targetPath);
    }

    this.pruneBackupsByPrefix('daily-', 7);
    this.pruneBackupsByPrefix('pre-restore-', 3);
    this.pruneBackupsByPrefix('manual-', 5);

    const stat = fs.statSync(targetPath);
    return {
      fileName,
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString(),
    };
  }

  private ensureDailyBackup(): void {
    const today = getBrazilDateStamp();
    if (this.lastDailyBackupDate === today) return;
    const dailyPath = path.join(this.backupsDir, `daily-${today}.sqlite`);
    if (fs.existsSync(dailyPath)) {
      this.lastDailyBackupDate = today;
      return;
    }
    try {
      this.createRollingBackup('daily');
      this.lastDailyBackupDate = today;
    } catch {
      // Non-fatal: keep running even if backup snapshot fails
    }
  }

  private pruneBackupsByPrefix(prefix: string, maxKeep: number): void {
    try {
      const files = fs
        .readdirSync(this.backupsDir)
        .filter((name) => name.startsWith(prefix) && name.endsWith('.sqlite'))
        .sort()
        .reverse();
      for (const stale of files.slice(maxKeep)) {
        const full = path.resolve(this.backupsDir, stale);
        if (full.startsWith(this.backupsDir + path.sep)) {
          fs.unlinkSync(full);
        }
      }
    } catch {
      // Ignore prune failures
    }
  }

  public listBackups(): Array<{
    fileName: string;
    kind: 'daily' | 'pre-restore' | 'manual';
    sizeBytes: number;
    createdAt: string;
  }> {
    try {
      const names = fs
        .readdirSync(this.backupsDir)
        .filter((n) => n.endsWith('.sqlite'))
        .sort()
        .reverse();
      return names.map((fileName) => {
        const full = path.resolve(this.backupsDir, fileName);
        const stat = fs.statSync(full);
        const kind: 'daily' | 'pre-restore' | 'manual' = fileName.startsWith('daily-')
          ? 'daily'
          : fileName.startsWith('pre-restore-')
            ? 'pre-restore'
            : 'manual';
        return {
          fileName,
          kind,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
        };
      });
    } catch {
      return [];
    }
  }

  public getDbStats(): {
    dbSizeBytes: number;
    backupsCount: number;
    lastBackupAt: string | null;
  } {
    let dbSizeBytes = 0;
    try {
      if (fs.existsSync(this.dbPath)) {
        dbSizeBytes += fs.statSync(this.dbPath).size;
      }
      const walPath = `${this.dbPath}-wal`;
      if (fs.existsSync(walPath)) {
        dbSizeBytes += fs.statSync(walPath).size;
      }
    } catch {
      // Ignore stat error
    }
    const backups = this.listBackups();
    return {
      dbSizeBytes,
      backupsCount: backups.length,
      lastBackupAt: backups[0]?.createdAt ?? null,
    };
  }

  public checkpointAndClose(): void {
    try {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    } catch {
      // Ignore checkpoint error during shutdown
    }
    try {
      this.db.close();
    } catch {
      // Ignore close error
    }
  }
}
