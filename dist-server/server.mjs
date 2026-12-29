// server.ts
import express from "express";
import crypto from "node:crypto";
import path2 from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

// server-db.ts
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
var COLLECTION_TABLE_MAP = {
  customers: "customers",
  appointments: "appointments",
  receipts: "receipts",
  extraServices: "extra_services",
  partners: "partners",
  notifications: "notifications",
  financialEntries: "financial_entries",
  inventoryItems: "inventory_items",
  inventoryMovements: "inventory_movements",
  uberGroups: "uber_groups",
  plans: "plans",
  templates: "templates"
};
var ALL_COLLECTIONS = Object.keys(COLLECTION_TABLE_MAP);
function getBrazilDateStamp(date = /* @__PURE__ */ new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}
function getBrazilTimeStamp(date = /* @__PURE__ */ new Date()) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(date).replace(/:/g, "");
}
var SETTINGS_KEYS = [
  "loyaltySettings",
  "proximityConfig",
  "financialSettings",
  "servicePricing"
];
function isValidEntityObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function normalizeDigits(raw) {
  return typeof raw === "string" ? raw.replace(/\D/g, "") : "";
}
function normalizePlate(raw) {
  return typeof raw === "string" ? raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase() : "";
}
function phonesMatch(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const stripCountry = (d) => d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
  const ca = stripCountry(a);
  const cb = stripCountry(b);
  if (ca === cb) return true;
  if (ca.length >= 10 && cb.length >= 10) {
    return ca.slice(0, 2) === cb.slice(0, 2) && ca.slice(-8) === cb.slice(-8);
  }
  return false;
}
function parseJsonSafe(raw, fallback) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
var LavaJatoSqliteDb = class {
  constructor(dataDir) {
    this.lastDailyBackupDate = "";
    this.dataDir = path.resolve(dataDir);
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
    this.backupsDir = path.join(this.dataDir, "backups");
    if (!fs.existsSync(this.backupsDir)) {
      fs.mkdirSync(this.backupsDir, { recursive: true });
    }
    this.dbPath = path.join(this.dataDir, "lavajato.sqlite");
    this.legacyDbPath = path.join(this.dataDir, "lavajato-db.json");
    this.legacyAdminAuthPath = path.join(this.dataDir, "admin-auth.json");
    this.db = new DatabaseSync(this.dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA synchronous = NORMAL;");
    this.db.exec("PRAGMA busy_timeout = 5000;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.initSchema();
    this.migrateLegacyFilesIfNeeded();
    if (this.isInitialized()) {
      this.ensureDailyBackup();
    }
  }
  getDbPath() {
    return this.dbPath;
  }
  initSchema() {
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
  runInTransaction(fn) {
    this.db.exec("BEGIN IMMEDIATE;");
    try {
      const result = fn();
      this.db.exec("COMMIT;");
      return result;
    } catch (err) {
      try {
        this.db.exec("ROLLBACK;");
      } catch {
      }
      throw err;
    }
  }
  getMeta(key) {
    const row = this.db.prepare("SELECT value FROM meta WHERE key = ?").get(key);
    return row && typeof row.value === "string" ? row.value : null;
  }
  setMeta(key, value) {
    this.db.prepare(
      "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    ).run(key, value);
  }
  touchUpdatedAt() {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    this.setMeta("initialized", "1");
    this.setMeta("version", "4");
    this.setMeta("updatedAt", now);
    return now;
  }
  migrateLegacyFilesIfNeeded() {
    if (!this.getAdminAuth() && fs.existsSync(this.legacyAdminAuthPath)) {
      try {
        const raw = fs.readFileSync(this.legacyAdminAuthPath, "utf-8");
        const parsed = JSON.parse(raw);
        if (typeof parsed.salt === "string" && parsed.salt.length >= 16 && typeof parsed.hash === "string" && parsed.hash.length >= 32) {
          const now = (/* @__PURE__ */ new Date()).toISOString();
          this.saveAdminAuth({
            salt: parsed.salt,
            hash: parsed.hash,
            createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : now,
            updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : now
          });
        }
      } catch (err) {
        console.error("Aviso: n\xE3o foi poss\xEDvel migrar admin-auth.json:", err);
      }
    }
    if (!this.isInitialized() && fs.existsSync(this.legacyDbPath)) {
      try {
        const raw = fs.readFileSync(this.legacyDbPath, "utf-8");
        const parsed = JSON.parse(raw);
        const parsedObj = isValidEntityObject(parsed) ? parsed : null;
        const candidate = parsedObj && isValidEntityObject(parsedObj.data) ? parsedObj.data : parsedObj;
        if (candidate && Array.isArray(candidate.customers) && Array.isArray(candidate.plans)) {
          const updatedAt = parsedObj && typeof parsedObj.updatedAt === "string" ? parsedObj.updatedAt : void 0;
          this.replaceDatabase(candidate, updatedAt);
          console.log("Dados migrados automaticamente de lavajato-db.json para SQLite (WAL).");
        }
      } catch (err) {
        console.error("Aviso: n\xE3o foi poss\xEDvel migrar lavajato-db.json:", err);
      }
    }
  }
  isInitialized() {
    return this.getMeta("initialized") === "1";
  }
  getUpdatedAt() {
    return this.getMeta("updatedAt");
  }
  getCounts() {
    const countTable = (table) => {
      const row = this.db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get();
      return Number(row?.cnt ?? 0);
    };
    return {
      customers: countTable("customers"),
      appointments: countTable("appointments"),
      receipts: countTable("receipts"),
      financialEntries: countTable("financial_entries")
    };
  }
  // ===================================================================
  // Admin Auth (stored separately inside admin_auth table, never exported)
  // ===================================================================
  getAdminAuth() {
    const row = this.db.prepare("SELECT salt, hash, created_at, updated_at FROM admin_auth WHERE id = 1").get();
    if (!row) return null;
    return {
      salt: row.salt,
      hash: row.hash,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }
  saveAdminAuth(auth) {
    this.db.prepare(
      `INSERT INTO admin_auth (id, salt, hash, created_at, updated_at)
         VALUES (1, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           salt = excluded.salt,
           hash = excluded.hash,
           updated_at = excluded.updated_at`
    ).run(auth.salt, auth.hash, auth.createdAt, auth.updatedAt);
  }
  // ===================================================================
  // Collection row helpers
  // ===================================================================
  readCollection(collection) {
    const table = COLLECTION_TABLE_MAP[collection];
    const rows = this.db.prepare(`SELECT data_json FROM ${table} ORDER BY sort_order ASC, rowid ASC`).all();
    const list = [];
    for (const row of rows) {
      const parsed = parseJsonSafe(row.data_json, null);
      if (isValidEntityObject(parsed)) {
        list.push(parsed);
      }
    }
    return list;
  }
  getMinSortOrder(collection) {
    const table = COLLECTION_TABLE_MAP[collection];
    const row = this.db.prepare(`SELECT MIN(sort_order) AS min_order FROM ${table}`).get();
    return typeof row?.min_order === "number" ? row.min_order : 0;
  }
  upsertCollectionRowInternal(collection, item, sortOrderOverride) {
    const id = typeof item.id === "string" ? item.id.trim() : "";
    if (!id) return;
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const record = { ...item, id };
    const table = COLLECTION_TABLE_MAP[collection];
    let sortOrder = sortOrderOverride;
    if (sortOrder === void 0) {
      const existing = this.db.prepare(`SELECT sort_order, data_json FROM ${table} WHERE id = ?`).get(id);
      if (existing) {
        sortOrder = typeof existing.sort_order === "number" ? existing.sort_order : 0;
        const prevObj = parseJsonSafe(existing.data_json ?? "", null);
        if (isValidEntityObject(prevObj)) {
          Object.assign(record, { ...prevObj, ...item, id });
        }
      } else {
        sortOrder = this.getMinSortOrder(collection) - 1;
      }
    }
    const dataJson = JSON.stringify(record);
    switch (collection) {
      case "customers":
        this.db.prepare(
          `INSERT INTO customers (id, name, phone_digits, plate_norm, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               phone_digits = excluded.phone_digits,
               plate_norm = excluded.plate_norm,
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
        ).run(
          id,
          typeof record.name === "string" ? record.name : "",
          normalizeDigits(record.phone),
          normalizePlate(record.plate),
          sortOrder,
          dataJson,
          now
        );
        break;
      case "appointments":
        this.db.prepare(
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
        ).run(
          id,
          typeof record.customerId === "string" ? record.customerId : "",
          typeof record.date === "string" ? record.date : "",
          typeof record.time === "string" ? record.time : "",
          typeof record.status === "string" ? record.status : "",
          sortOrder,
          dataJson,
          now
        );
        break;
      case "receipts":
        this.db.prepare(
          `INSERT INTO receipts (id, customer_id, appointment_id, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               customer_id = excluded.customer_id,
               appointment_id = excluded.appointment_id,
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
        ).run(
          id,
          typeof record.customerId === "string" ? record.customerId : "",
          typeof record.appointmentId === "string" ? record.appointmentId : "",
          sortOrder,
          dataJson,
          now
        );
        break;
      case "notifications":
        this.db.prepare(
          `INSERT INTO notifications (id, customer_id, created_at, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               customer_id = excluded.customer_id,
               created_at = excluded.created_at,
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
        ).run(
          id,
          typeof record.customerId === "string" ? record.customerId : "",
          typeof record.createdAt === "string" ? record.createdAt : now,
          sortOrder,
          dataJson,
          now
        );
        break;
      case "financialEntries":
        this.db.prepare(
          `INSERT INTO financial_entries (id, date, type, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               date = excluded.date,
               type = excluded.type,
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
        ).run(
          id,
          typeof record.date === "string" ? record.date : "",
          typeof record.type === "string" ? record.type : "",
          sortOrder,
          dataJson,
          now
        );
        break;
      case "inventoryItems":
        this.db.prepare(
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
        ).run(
          id,
          typeof record.name === "string" ? record.name : "",
          typeof record.category === "string" ? record.category : "",
          typeof record.quantity === "number" && Number.isFinite(record.quantity) ? record.quantity : 0,
          typeof record.minQuantity === "number" && Number.isFinite(record.minQuantity) ? record.minQuantity : 0,
          sortOrder,
          dataJson,
          now
        );
        break;
      case "inventoryMovements":
        this.db.prepare(
          `INSERT INTO inventory_movements (id, item_id, type, created_at, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               item_id = excluded.item_id,
               type = excluded.type,
               created_at = excluded.created_at,
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
        ).run(
          id,
          typeof record.itemId === "string" ? record.itemId : "",
          typeof record.type === "string" ? record.type : "",
          typeof record.createdAt === "string" ? record.createdAt : now,
          sortOrder,
          dataJson,
          now
        );
        break;
      case "uberGroups":
        this.db.prepare(
          `INSERT INTO uber_groups (id, coupon_code, active, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               coupon_code = excluded.coupon_code,
               active = excluded.active,
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
        ).run(
          id,
          typeof record.couponCode === "string" ? record.couponCode.toUpperCase() : "",
          record.active === false ? 0 : 1,
          sortOrder,
          dataJson,
          now
        );
        break;
      default:
        this.db.prepare(
          `INSERT INTO ${table} (id, sort_order, data_json, updated_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               sort_order = excluded.sort_order,
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
        ).run(id, sortOrder, dataJson, now);
        break;
    }
  }
  trimNotificationsIfNeeded() {
    this.db.exec(`
      DELETE FROM notifications
      WHERE id NOT IN (
        SELECT id FROM notifications ORDER BY sort_order ASC, rowid ASC LIMIT 120
      );
    `);
  }
  trimInventoryMovementsIfNeeded() {
    this.db.exec(`
      DELETE FROM inventory_movements
      WHERE id NOT IN (
        SELECT id FROM inventory_movements ORDER BY sort_order ASC, rowid ASC LIMIT 300
      );
    `);
  }
  deleteCollectionRowInternal(collection, id) {
    const table = COLLECTION_TABLE_MAP[collection];
    const result = this.db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    if (collection === "customers") {
      this.db.prepare("DELETE FROM appointments WHERE customer_id = ?").run(id);
      this.db.prepare("DELETE FROM radar_positions WHERE customer_id = ?").run(id);
    }
    return Number(result.changes ?? 0) > 0;
  }
  // ===================================================================
  // Public Read / Write API
  // ===================================================================
  readDatabase() {
    if (!this.isInitialized()) return null;
    const data = {};
    for (const col of ALL_COLLECTIONS) {
      data[col] = this.readCollection(col);
    }
    const radarRows = this.db.prepare("SELECT customer_id, data_json FROM radar_positions").all();
    const radarPositions = {};
    for (const row of radarRows) {
      const parsed = parseJsonSafe(row.data_json, null);
      if (isValidEntityObject(parsed)) {
        radarPositions[row.customer_id] = parsed;
      }
    }
    data.radarPositions = radarPositions;
    const settingRows = this.db.prepare("SELECT key, data_json FROM app_settings").all();
    for (const row of settingRows) {
      data[row.key] = parseJsonSafe(row.data_json, null);
    }
    return {
      updatedAt: this.getUpdatedAt() ?? (/* @__PURE__ */ new Date()).toISOString(),
      version: Number(this.getMeta("version") ?? "4"),
      data
    };
  }
  replaceDatabase(data, updatedAtOverride) {
    const now = updatedAtOverride ?? (/* @__PURE__ */ new Date()).toISOString();
    this.runInTransaction(() => {
      for (const col of ALL_COLLECTIONS) {
        const table = COLLECTION_TABLE_MAP[col];
        this.db.exec(`DELETE FROM ${table};`);
        const list = Array.isArray(data[col]) ? data[col] : [];
        list.forEach((rawItem, index) => {
          if (isValidEntityObject(rawItem) && typeof rawItem.id === "string" && rawItem.id.trim()) {
            this.upsertCollectionRowInternal(col, rawItem, index);
          }
        });
      }
      this.db.exec("DELETE FROM radar_positions;");
      if (isValidEntityObject(data.radarPositions)) {
        const stmt = this.db.prepare(
          "INSERT INTO radar_positions (customer_id, data_json, updated_at) VALUES (?, ?, ?)"
        );
        for (const [cid, pos] of Object.entries(data.radarPositions)) {
          if (isValidEntityObject(pos)) {
            stmt.run(cid, JSON.stringify(pos), now);
          }
        }
      }
      this.db.exec("DELETE FROM app_settings;");
      const settingStmt = this.db.prepare(
        "INSERT INTO app_settings (key, data_json, updated_at) VALUES (?, ?, ?)"
      );
      for (const key of SETTINGS_KEYS) {
        if (isValidEntityObject(data[key])) {
          settingStmt.run(key, JSON.stringify(data[key]), now);
        }
      }
      if (typeof data.activeScreenTheme === "string" && data.activeScreenTheme.trim()) {
        settingStmt.run(
          "activeScreenTheme",
          JSON.stringify(data.activeScreenTheme.trim()),
          now
        );
      }
      this.setMeta("initialized", "1");
      this.setMeta("version", "4");
      this.setMeta("updatedAt", now);
    });
    this.ensureDailyBackup();
    return this.readDatabase();
  }
  applySyncOps(ops) {
    let applied = 0;
    let updatedAt = this.getUpdatedAt() ?? (/* @__PURE__ */ new Date()).toISOString();
    this.runInTransaction(() => {
      const now = (/* @__PURE__ */ new Date()).toISOString();
      for (const rawOp of ops.slice(0, 500)) {
        if (!isValidEntityObject(rawOp) || typeof rawOp.kind !== "string") continue;
        if (rawOp.kind === "upsert") {
          const col = rawOp.collection;
          if (!Object.prototype.hasOwnProperty.call(COLLECTION_TABLE_MAP, col)) continue;
          if (!isValidEntityObject(rawOp.item) || typeof rawOp.item.id !== "string" || !rawOp.item.id.trim()) {
            continue;
          }
          this.upsertCollectionRowInternal(col, rawOp.item);
          if (col === "notifications") this.trimNotificationsIfNeeded();
          if (col === "inventoryMovements") this.trimInventoryMovementsIfNeeded();
          applied += 1;
        } else if (rawOp.kind === "delete") {
          const col = rawOp.collection;
          if (!Object.prototype.hasOwnProperty.call(COLLECTION_TABLE_MAP, col)) continue;
          if (typeof rawOp.id !== "string" || !rawOp.id.trim()) continue;
          this.deleteCollectionRowInternal(col, rawOp.id.trim());
          applied += 1;
        } else if (rawOp.kind === "radar_set") {
          if (typeof rawOp.customerId !== "string" || !rawOp.customerId.trim() || !isValidEntityObject(rawOp.position)) {
            continue;
          }
          this.db.prepare(
            `INSERT INTO radar_positions (customer_id, data_json, updated_at)
               VALUES (?, ?, ?)
               ON CONFLICT(customer_id) DO UPDATE SET
                 data_json = excluded.data_json,
                 updated_at = excluded.updated_at`
          ).run(rawOp.customerId.trim(), JSON.stringify(rawOp.position), now);
          applied += 1;
        } else if (rawOp.kind === "radar_delete") {
          if (typeof rawOp.customerId !== "string" || !rawOp.customerId.trim()) continue;
          this.db.prepare("DELETE FROM radar_positions WHERE customer_id = ?").run(rawOp.customerId.trim());
          applied += 1;
        } else if (rawOp.kind === "settings_patch") {
          const key = rawOp.key;
          if (!SETTINGS_KEYS.includes(key) || !isValidEntityObject(rawOp.value)) continue;
          const existingRow = this.db.prepare("SELECT data_json FROM app_settings WHERE key = ?").get(key);
          const existingObj = existingRow?.data_json ? parseJsonSafe(existingRow.data_json, {}) : {};
          const merged = {
            ...isValidEntityObject(existingObj) ? existingObj : {},
            ...rawOp.value
          };
          this.db.prepare(
            `INSERT INTO app_settings (key, data_json, updated_at)
               VALUES (?, ?, ?)
               ON CONFLICT(key) DO UPDATE SET
                 data_json = excluded.data_json,
                 updated_at = excluded.updated_at`
          ).run(key, JSON.stringify(merged), now);
          applied += 1;
        } else if (rawOp.kind === "theme_set") {
          if (typeof rawOp.value !== "string" || !rawOp.value.trim()) continue;
          this.db.prepare(
            `INSERT INTO app_settings (key, data_json, updated_at)
               VALUES ('activeScreenTheme', ?, ?)
               ON CONFLICT(key) DO UPDATE SET
                 data_json = excluded.data_json,
                 updated_at = excluded.updated_at`
          ).run(JSON.stringify(rawOp.value.trim()), now);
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
      data: snapshot?.data ?? {}
    };
  }
  // ===================================================================
  // Indexed Public Portal & Granular Customer Helpers
  // ===================================================================
  getPublicPortalInfo() {
    if (!this.isInitialized()) {
      return {
        initialized: false,
        updatedAt: null,
        plans: [],
        extraServices: [],
        partners: [],
        proximityConfig: null,
        loyaltySettings: null,
        financialSettings: { defaultPaymentMethod: "PIX" },
        servicePricing: null
      };
    }
    const readSetting = (key) => {
      const row = this.db.prepare("SELECT data_json FROM app_settings WHERE key = ?").get(key);
      return row?.data_json ? parseJsonSafe(row.data_json, null) : null;
    };
    const rawFin = readSetting("financialSettings");
    const rawAccepted = isValidEntityObject(rawFin) && isValidEntityObject(rawFin.acceptedMethods) ? rawFin.acceptedMethods : null;
    const safeFin = isValidEntityObject(rawFin) ? {
      pixKeyType: rawFin.pixKeyType ?? "Telefone",
      pixKey: typeof rawFin.pixKey === "string" ? rawFin.pixKey : "",
      pixReceiverName: typeof rawFin.pixReceiverName === "string" ? rawFin.pixReceiverName : "",
      defaultPaymentMethod: rawFin.defaultPaymentMethod ?? "PIX",
      ...rawAccepted ? {
        acceptedMethods: {
          pix: rawAccepted.pix !== false,
          creditCard: rawAccepted.creditCard !== false,
          debitCard: rawAccepted.debitCard !== false,
          cash: rawAccepted.cash !== false,
          clubPlan: rawAccepted.clubPlan !== false
        }
      } : {}
    } : { defaultPaymentMethod: "PIX" };
    const prox = readSetting("proximityConfig");
    const loy = readSetting("loyaltySettings");
    const pricing = readSetting("servicePricing");
    return {
      initialized: true,
      updatedAt: this.getUpdatedAt(),
      plans: this.readCollection("plans"),
      extraServices: this.readCollection("extraServices"),
      partners: this.readCollection("partners"),
      proximityConfig: isValidEntityObject(prox) ? prox : null,
      loyaltySettings: isValidEntityObject(loy) ? loy : null,
      financialSettings: safeFin,
      servicePricing: isValidEntityObject(pricing) ? pricing : null
    };
  }
  findVerifiedCustomer(phone, plate, customerId) {
    const pDigits = normalizeDigits(phone);
    const pPlate = normalizePlate(plate);
    if (pDigits.length < 8 || pPlate.length < 5) return null;
    const rows = customerId ? this.db.prepare("SELECT phone_digits, data_json FROM customers WHERE id = ? AND plate_norm = ?").all(customerId, pPlate) : this.db.prepare("SELECT phone_digits, data_json FROM customers WHERE plate_norm = ?").all(pPlate);
    for (const row of rows) {
      if (phonesMatch(row.phone_digits, pDigits)) {
        const parsed = parseJsonSafe(row.data_json, null);
        if (isValidEntityObject(parsed)) return parsed;
      }
    }
    return null;
  }
  getCustomerPortalBundle(customerId) {
    const readByCustomer = (table) => {
      const rows = this.db.prepare(
        `SELECT data_json FROM ${table} WHERE customer_id = ? ORDER BY sort_order ASC, rowid ASC`
      ).all(customerId);
      const list = [];
      for (const row of rows) {
        const parsed = parseJsonSafe(row.data_json, null);
        if (isValidEntityObject(parsed)) list.push(parsed);
      }
      return list;
    };
    const radarRow = this.db.prepare("SELECT data_json FROM radar_positions WHERE customer_id = ?").get(customerId);
    const radarParsed = radarRow?.data_json ? parseJsonSafe(radarRow.data_json, null) : null;
    return {
      appointments: readByCustomer("appointments"),
      receipts: readByCustomer("receipts"),
      notifications: readByCustomer("notifications"),
      radarPosition: isValidEntityObject(radarParsed) ? radarParsed : null
    };
  }
  insertPublicAppointment(appointment) {
    return this.runInTransaction(() => {
      this.upsertCollectionRowInternal("appointments", appointment);
      return this.touchUpdatedAt();
    });
  }
  createPendingPixPayment(input) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    this.db.prepare(
      `INSERT INTO pending_pix_payments (
           payment_id, customer_id, expected_amount, status,
           appointment_payload_json, qr_code, qr_code_base64, ticket_url,
           expires_at, created_at, updated_at
         ) VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?)`
    ).run(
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
  getPendingPixPayment(paymentId) {
    const row = this.db.prepare(
      `SELECT payment_id, customer_id, expected_amount, status,
                appointment_payload_json, appointment_id, qr_code, qr_code_base64,
                ticket_url, expires_at, approved_at
         FROM pending_pix_payments
         WHERE payment_id = ?`
    ).get(paymentId);
    if (!row) return null;
    const parsed = parseJsonSafe(row.appointment_payload_json, null);
    return {
      paymentId: row.payment_id,
      customerId: row.customer_id,
      expectedAmount: Number(row.expected_amount),
      status: row.status,
      appointmentPayload: isValidEntityObject(parsed) ? parsed : null,
      appointmentId: row.appointment_id,
      qrCode: row.qr_code ?? "",
      qrCodeBase64: row.qr_code_base64 ?? "",
      ticketUrl: row.ticket_url,
      expiresAt: row.expires_at,
      approvedAt: row.approved_at
    };
  }
  markPendingPixStatus(paymentId, status) {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    this.db.prepare(
      `UPDATE pending_pix_payments
         SET status = ?, updated_at = ?
         WHERE payment_id = ? AND status != 'approved'`
    ).run(status, now, paymentId);
  }
  finalizeApprovedPixPayment(input) {
    return this.runInTransaction(() => {
      const existing = this.getPendingPixPayment(input.paymentId);
      if (!existing) {
        return {
          ok: false,
          alreadyFinalized: false,
          reason: "not_found",
          appointment: null,
          updatedAt: null
        };
      }
      if (existing.status === "approved" && existing.appointmentId) {
        const apptRow = this.db.prepare("SELECT data_json FROM appointments WHERE id = ?").get(existing.appointmentId);
        const appt = apptRow?.data_json ? parseJsonSafe(apptRow.data_json, null) : null;
        return {
          ok: true,
          alreadyFinalized: true,
          appointment: appt,
          updatedAt: this.getUpdatedAt()
        };
      }
      if (input.approvedAmount + 0.01 < existing.expectedAmount) {
        return {
          ok: false,
          alreadyFinalized: false,
          reason: "amount_mismatch",
          appointment: null,
          updatedAt: null
        };
      }
      if (!existing.appointmentPayload) {
        return {
          ok: false,
          alreadyFinalized: false,
          reason: "invalid_payload",
          appointment: null,
          updatedAt: null
        };
      }
      const now = input.approvedAt || (/* @__PURE__ */ new Date()).toISOString();
      const appointment = {
        ...existing.appointmentPayload,
        id: input.appointmentId,
        status: "Confirmado",
        depositRequired: true,
        depositPercent: 50,
        depositAmount: existing.expectedAmount,
        depositPaid: true,
        depositPaymentMethod: "PIX",
        depositPaidAt: now,
        mercadoPagoPaymentId: input.paymentId,
        createdAt: now
      };
      this.upsertCollectionRowInternal("appointments", appointment);
      const dateStr = typeof appointment.date === "string" ? appointment.date : getBrazilDateStamp();
      const timeStr = typeof appointment.time === "string" ? appointment.time : "";
      const serviceStr = typeof appointment.service === "string" ? appointment.service : "Servi\xE7o";
      const customerName = typeof appointment.customerName === "string" ? appointment.customerName : "Cliente";
      const finEntry = {
        id: input.financialEntryId,
        type: "entrada",
        category: "Sinal de Agendamento (50%)",
        description: `Sinal 50% PIX (Mercado Pago #${input.paymentId}) \u2014 ${customerName} \xB7 ${serviceStr}${timeStr ? ` (${timeStr})` : ""}`,
        amount: existing.expectedAmount,
        date: getBrazilDateStamp(),
        paymentMethod: "PIX",
        status: "pago",
        customerId: existing.customerId,
        customerName,
        referenceId: input.appointmentId,
        notes: `Agendado para ${dateStr}${timeStr ? ` \xE0s ${timeStr}` : ""} \xB7 Confirmado automaticamente pelo Mercado Pago.`,
        createdAt: now
      };
      this.upsertCollectionRowInternal("financialEntries", finEntry);
      this.db.prepare(
        `UPDATE pending_pix_payments
           SET status = 'approved',
               appointment_id = ?,
               approved_at = ?,
               updated_at = ?
           WHERE payment_id = ?`
      ).run(input.appointmentId, now, now, input.paymentId);
      const updatedAt = this.touchUpdatedAt();
      return {
        ok: true,
        alreadyFinalized: false,
        appointment,
        updatedAt
      };
    });
  }
  setRadarPosition(customerId, position) {
    return this.runInTransaction(() => {
      const now = (/* @__PURE__ */ new Date()).toISOString();
      this.db.prepare(
        `INSERT INTO radar_positions (customer_id, data_json, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(customer_id) DO UPDATE SET
             data_json = excluded.data_json,
             updated_at = excluded.updated_at`
      ).run(customerId, JSON.stringify(position), now);
      return this.touchUpdatedAt();
    });
  }
  markNotificationsRead(customerId, notificationId) {
    this.runInTransaction(() => {
      const rows = notificationId ? this.db.prepare(
        "SELECT id, data_json FROM notifications WHERE customer_id = ? AND id = ?"
      ).all(customerId, notificationId) : this.db.prepare("SELECT id, data_json FROM notifications WHERE customer_id = ?").all(customerId);
      const now = (/* @__PURE__ */ new Date()).toISOString();
      const updateStmt = this.db.prepare(
        "UPDATE notifications SET data_json = ?, updated_at = ? WHERE id = ?"
      );
      for (const row of rows) {
        const parsed = parseJsonSafe(row.data_json, null);
        if (isValidEntityObject(parsed)) {
          updateStmt.run(JSON.stringify({ ...parsed, readByCustomer: true }), now, row.id);
        }
      }
      if (rows.length > 0) this.touchUpdatedAt();
    });
  }
  getPublicQueueSnapshot(dateISO, currentCustomerId) {
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateISO) ? dateISO : getBrazilDateStamp();
    const updatedAt = this.getUpdatedAt() ?? (/* @__PURE__ */ new Date()).toISOString();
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
        myPosition: null
      };
    }
    const maskPlate = (raw) => {
      const clean = raw.toUpperCase().replace(/[^A-Z0-9-]/g, "");
      const alnum = clean.replace(/-/g, "");
      if (alnum.length < 4) return "\u2022\u2022\u2022";
      const prefix = alnum.slice(0, 3);
      const suffix = alnum.slice(-2);
      return `${prefix}-\u2022\u2022${suffix}`;
    };
    const planRows = this.db.prepare("SELECT id, data_json FROM plans ORDER BY sort_order ASC, rowid ASC").all();
    const plans = [];
    for (const row of planRows) {
      const parsed = parseJsonSafe(row.data_json, null);
      if (isValidEntityObject(parsed) && typeof parsed.id === "string") {
        plans.push({
          id: parsed.id,
          name: typeof parsed.name === "string" ? parsed.name : parsed.id,
          priceMonthly: typeof parsed.priceMonthly === "number" ? parsed.priceMonthly : 0
        });
      }
    }
    const rankedPlans = [...plans].sort((a, b) => b.priceMonthly - a.priceMonthly);
    const getPlanOrder = (planId) => {
      if (!planId) return rankedPlans.length + 1;
      const idx = rankedPlans.findIndex((p) => p.id === planId);
      return idx === -1 ? rankedPlans.length + 1 : idx + 1;
    };
    const getPlanLabel = (planId) => {
      if (!planId) return void 0;
      return rankedPlans.find((p) => p.id === planId)?.name;
    };
    const custRows = this.db.prepare("SELECT id, data_json FROM customers").all();
    const customerPlanMap = /* @__PURE__ */ new Map();
    for (const row of custRows) {
      const parsed = parseJsonSafe(row.data_json, null);
      if (isValidEntityObject(parsed)) {
        customerPlanMap.set(
          row.id,
          typeof parsed.planId === "string" ? parsed.planId : null
        );
      }
    }
    const apptRows = this.db.prepare("SELECT data_json FROM appointments WHERE date = ? ORDER BY time ASC, rowid ASC").all(safeDate);
    const appts = [];
    for (const row of apptRows) {
      const parsed = parseJsonSafe(row.data_json, null);
      if (isValidEntityObject(parsed) && parsed.status !== "Cancelado") {
        appts.push(parsed);
      }
    }
    const getPriorityScore = (appt) => {
      const cid = typeof appt.customerId === "string" ? appt.customerId : "";
      const effectivePlanId = appt.priorityPlanId !== void 0 ? typeof appt.priorityPlanId === "string" ? appt.priorityPlanId : null : customerPlanMap.get(cid) ?? null;
      const baseRank = getPlanOrder(effectivePlanId);
      const fastTrackBonus = appt.vipFastTrack === true ? -0.5 : 0;
      const clubBonus = appt.bookingSource === "clube" ? -0.1 : 0;
      return baseRank + fastTrackBonus + clubBonus;
    };
    const sortByPriority = (list) => [...list].sort((a, b) => {
      const diff = getPriorityScore(a) - getPriorityScore(b);
      if (diff !== 0) return diff;
      return String(a.time ?? "").localeCompare(String(b.time ?? ""));
    });
    const washing = sortByPriority(appts.filter((a) => a.status === "Em lavagem"));
    const waiting = sortByPriority(
      appts.filter((a) => a.status === "Confirmado" || a.status === "Pendente")
    );
    const done = appts.filter((a) => a.status === "Conclu\xEDdo");
    const toPublicItem = (appt, position) => {
      const cid = typeof appt.customerId === "string" ? appt.customerId : "";
      const effectivePlanId = appt.priorityPlanId !== void 0 ? typeof appt.priorityPlanId === "string" ? appt.priorityPlanId : null : customerPlanMap.get(cid) ?? null;
      const rawLabel = typeof appt.vehicleLabel === "string" && appt.vehicleLabel.trim() ? appt.vehicleLabel.trim() : typeof appt.vehicleCategory === "string" ? appt.vehicleCategory.toUpperCase() : "Ve\xEDculo";
      const plateRaw = typeof appt.plate === "string" ? appt.plate : "";
      const status = appt.status === "Em lavagem" || appt.status === "Confirmado" || appt.status === "Pendente" || appt.status === "Conclu\xEDdo" ? appt.status : "Pendente";
      return {
        position,
        status,
        vehicleSummary: rawLabel,
        plateMasked: maskPlate(plateRaw),
        time: typeof appt.time === "string" ? appt.time : "--:--",
        vipFastTrack: appt.vipFastTrack === true,
        isOwnVehicle: Boolean(currentCustomerId && cid === currentCustomerId),
        planLabel: getPlanLabel(effectivePlanId)
      };
    };
    const washingItems = washing.map((a) => toPublicItem(a, 0));
    const waitingItems = waiting.map((a, idx) => toPublicItem(a, idx + 1));
    const lineup = [...washingItems, ...waitingItems];
    let myPosition = null;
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
    const estimatedWaitMinutes = activeCount === 0 && waitingCount === 0 ? 0 : activeCount * 20 + waitingCount * 35;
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
      myPosition
    };
  }
  listCustomers() {
    return this.readCollection("customers");
  }
  customerExists(id) {
    const row = this.db.prepare("SELECT 1 AS ok FROM customers WHERE id = ?").get(id);
    return Boolean(row?.ok);
  }
  createCustomer(customer) {
    return this.runInTransaction(() => {
      this.upsertCollectionRowInternal("customers", customer);
      return this.touchUpdatedAt();
    });
  }
  updateCustomer(id, patch) {
    return this.runInTransaction(() => {
      if (!this.customerExists(id)) return null;
      this.upsertCollectionRowInternal("customers", { ...patch, id });
      return this.touchUpdatedAt();
    });
  }
  deleteCustomer(id) {
    return this.runInTransaction(() => {
      const deleted = this.deleteCollectionRowInternal("customers", id);
      if (!deleted) return null;
      return this.touchUpdatedAt();
    });
  }
  countPendingCustomerBookingsForDate(customerId, dateISO) {
    const row = this.db.prepare(
      `SELECT COUNT(*) AS cnt FROM appointments
         WHERE customer_id = ? AND date = ? AND status = 'Pendente'`
    ).get(customerId, dateISO);
    return Number(row?.cnt ?? 0);
  }
  createRollingBackup(kind = "manual") {
    const now = /* @__PURE__ */ new Date();
    const dateStamp = getBrazilDateStamp(now);
    const timeStamp = getBrazilTimeStamp(now);
    const fileName = kind === "daily" ? `daily-${dateStamp}.sqlite` : `${kind}-${dateStamp}-${timeStamp}.sqlite`;
    const targetPath = path.resolve(this.backupsDir, fileName);
    if (!targetPath.startsWith(this.backupsDir + path.sep)) {
      throw new Error("Caminho de backup inv\xE1lido.");
    }
    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
    }
    try {
      const escaped = targetPath.replace(/'/g, "''");
      this.db.exec(`VACUUM INTO '${escaped}';`);
    } catch {
      this.db.exec("PRAGMA wal_checkpoint(PASSIVE);");
      fs.copyFileSync(this.dbPath, targetPath);
    }
    this.pruneBackupsByPrefix("daily-", 7);
    this.pruneBackupsByPrefix("pre-restore-", 3);
    this.pruneBackupsByPrefix("manual-", 5);
    const stat = fs.statSync(targetPath);
    return {
      fileName,
      sizeBytes: stat.size,
      createdAt: stat.mtime.toISOString()
    };
  }
  ensureDailyBackup() {
    const today = getBrazilDateStamp();
    if (this.lastDailyBackupDate === today) return;
    const dailyPath = path.join(this.backupsDir, `daily-${today}.sqlite`);
    if (fs.existsSync(dailyPath)) {
      this.lastDailyBackupDate = today;
      return;
    }
    try {
      this.createRollingBackup("daily");
      this.lastDailyBackupDate = today;
    } catch {
    }
  }
  pruneBackupsByPrefix(prefix, maxKeep) {
    try {
      const files = fs.readdirSync(this.backupsDir).filter((name) => name.startsWith(prefix) && name.endsWith(".sqlite")).sort().reverse();
      for (const stale of files.slice(maxKeep)) {
        const full = path.resolve(this.backupsDir, stale);
        if (full.startsWith(this.backupsDir + path.sep)) {
          fs.unlinkSync(full);
        }
      }
    } catch {
    }
  }
  listBackups() {
    try {
      const names = fs.readdirSync(this.backupsDir).filter((n) => n.endsWith(".sqlite")).sort().reverse();
      return names.map((fileName) => {
        const full = path.resolve(this.backupsDir, fileName);
        const stat = fs.statSync(full);
        const kind = fileName.startsWith("daily-") ? "daily" : fileName.startsWith("pre-restore-") ? "pre-restore" : "manual";
        return {
          fileName,
          kind,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString()
        };
      });
    } catch {
      return [];
    }
  }
  getDbStats() {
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
    }
    const backups = this.listBackups();
    return {
      dbSizeBytes,
      backupsCount: backups.length,
      lastBackupAt: backups[0]?.createdAt ?? null
    };
  }
  checkpointAndClose() {
    try {
      this.db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
    }
    try {
      this.db.close();
    } catch {
    }
  }
};

// server.ts
dotenv.config();
var __filename = fileURLToPath(import.meta.url);
var __dirname = path2.dirname(__filename);
var ROOT_DIR = path2.basename(__dirname) === "dist-server" ? path2.resolve(__dirname, "..") : __dirname;
var PORT = Number(process.env.PORT || 3e3);
var HOST = process.env.HOST?.trim() || "0.0.0.0";
var DATA_DIR = process.env.DATA_DIR?.trim() ? path2.resolve(process.env.DATA_DIR.trim()) : path2.resolve(ROOT_DIR, "data");
var MERCADO_PAGO_ACCESS_TOKEN = process.env.MERCADO_PAGO_ACCESS_TOKEN?.trim() || "";
var MERCADO_PAGO_WEBHOOK_SECRET = process.env.MERCADO_PAGO_WEBHOOK_SECRET?.trim() || "";
var APP_URL = process.env.APP_URL?.trim() || "";
function isMercadoPagoConfigured() {
  return MERCADO_PAGO_ACCESS_TOKEN.length >= 16;
}
var sqliteDb = new LavaJatoSqliteDb(DATA_DIR);
var SESSION_TTL_MS = 1e3 * 60 * 60 * 24;
var RATE_WINDOW_MS = 1e3 * 60 * 10;
var RATE_MAX_ATTEMPTS = 12;
var PUBLIC_RATE_MAX_ATTEMPTS = 30;
var ALLOWED_BOOKING_SOURCES = /* @__PURE__ */ new Set(["clube", "balcao"]);
var ALLOWED_PAYMENT_METHODS = /* @__PURE__ */ new Set([
  "Plano do Clube",
  "PIX",
  "Cart\xE3o de Cr\xE9dito",
  "Cart\xE3o de D\xE9bito",
  "Dinheiro"
]);
var sessions = /* @__PURE__ */ new Map();
var authAttempts = /* @__PURE__ */ new Map();
var publicAttempts = /* @__PURE__ */ new Map();
var paymentStatusAttempts = /* @__PURE__ */ new Map();
var PAYMENT_STATUS_MAX_ATTEMPTS = 120;
function isValidEntityObject2(body) {
  return Boolean(body) && typeof body === "object" && !Array.isArray(body);
}
function getBrazilTodayISO(date = /* @__PURE__ */ new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}
function hashPasswordScrypt(password, saltHex) {
  return crypto.scryptSync(password, Buffer.from(saltHex, "hex"), 64).toString("hex");
}
function safeCompareText(a, b) {
  const bufA = Buffer.from(a, "utf-8");
  const bufB = Buffer.from(b, "utf-8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
function safeCompareHex(a, b) {
  if (a.length !== b.length || a.length === 0) return false;
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
function getEnvPasscode() {
  return (process.env.ADMIN_PASSCODE ?? "").trim();
}
function getAdminAuthMode() {
  if (getEnvPasscode()) return { configured: true, mode: "env" };
  if (sqliteDb.getAdminAuth()) return { configured: true, mode: "file" };
  return { configured: false, mode: "unset" };
}
function verifyAdminPassword(candidate) {
  const envPass = getEnvPasscode();
  if (envPass) {
    return safeCompareText(candidate, envPass);
  }
  const stored = sqliteDb.getAdminAuth();
  if (!stored) return false;
  const computed = hashPasswordScrypt(candidate, stored.salt);
  return safeCompareHex(computed, stored.hash);
}
function pruneExpiredSessions() {
  const now = Date.now();
  for (const [token, rec] of sessions.entries()) {
    if (rec.expiresAt <= now) {
      sessions.delete(token);
    }
  }
}
function createSession() {
  pruneExpiredSessions();
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAtMs = Date.now() + SESSION_TTL_MS;
  sessions.set(token, {
    expiresAt: expiresAtMs,
    createdAt: (/* @__PURE__ */ new Date()).toISOString()
  });
  return { token, expiresAt: new Date(expiresAtMs).toISOString() };
}
function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token.length > 0 ? token : null;
}
function isTokenValid(token) {
  if (!token) return false;
  const rec = sessions.get(token);
  if (!rec) return false;
  if (rec.expiresAt <= Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}
function requireAdmin(req, res, next) {
  const token = extractBearerToken(req);
  if (!isTokenValid(token)) {
    res.status(401).json({ error: "Sess\xE3o expirada ou acesso n\xE3o autorizado." });
    return;
  }
  next();
}
function checkMapRateLimit(store, req, maxAttempts) {
  const key = req.ip || "unknown";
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
function checkRateLimit(req) {
  return checkMapRateLimit(authAttempts, req, RATE_MAX_ATTEMPTS);
}
function checkPublicMutationRateLimit(req) {
  return checkMapRateLimit(publicAttempts, req, PUBLIC_RATE_MAX_ATTEMPTS);
}
function checkPaymentStatusRateLimit(req) {
  return checkMapRateLimit(paymentStatusAttempts, req, PAYMENT_STATUS_MAX_ATTEMPTS);
}
function clearRateLimit(req) {
  authAttempts.delete(req.ip || "unknown");
}
function pruneAttemptStore(store) {
  const now = Date.now();
  for (const [key, timestamps] of store.entries()) {
    const recent = timestamps.filter((ts) => now - ts < RATE_WINDOW_MS);
    if (recent.length === 0) store.delete(key);
    else store.set(key, recent);
  }
}
var cleanupTimer = setInterval(() => {
  pruneExpiredSessions();
  pruneAttemptStore(authAttempts);
  pruneAttemptStore(publicAttempts);
  pruneAttemptStore(paymentStatusAttempts);
}, 1e3 * 60 * 15);
cleanupTimer.unref();
var app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "geolocation=(self), camera=(self), microphone=()");
  if (req.path.startsWith("/api/")) {
    res.setHeader("Cache-Control", "no-store");
  }
  next();
});
app.use(express.json({ limit: "5mb" }));
app.use((err, _req, res, next) => {
  if (err && err.type === "entity.parse.failed") {
    res.status(400).json({ error: "JSON inv\xE1lido na requisi\xE7\xE3o." });
    return;
  }
  if (err && err.type === "entity.too.large") {
    res.status(413).json({ error: "Arquivo muito grande (limite de 5 MB)." });
    return;
  }
  next(err);
});
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    engine: "SQLite (WAL)",
    initialized: sqliteDb.isInitialized(),
    updatedAt: sqliteDb.getUpdatedAt(),
    uptimeSeconds: Math.round(process.uptime())
  });
});
app.get("/api/auth/status", (req, res) => {
  const authInfo = getAdminAuthMode();
  const authenticated = isTokenValid(extractBearerToken(req));
  res.json({
    configured: authInfo.configured,
    mode: authInfo.mode,
    authenticated
  });
});
app.post("/api/auth/setup", (req, res) => {
  if (!checkRateLimit(req)) {
    res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." });
    return;
  }
  const authInfo = getAdminAuthMode();
  if (authInfo.configured) {
    res.status(409).json({ error: "A senha do dono j\xE1 est\xE1 configurada." });
    return;
  }
  const password = isValidEntityObject2(req.body) && typeof req.body.password === "string" ? req.body.password : "";
  if (password.trim().length < 6) {
    res.status(400).json({ error: "A senha deve ter pelo menos 6 caracteres ou d\xEDgitos." });
    return;
  }
  try {
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = hashPasswordScrypt(password, salt);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    sqliteDb.saveAdminAuth({
      salt,
      hash,
      createdAt: now,
      updatedAt: now
    });
    clearRateLimit(req);
    const session = createSession();
    res.status(201).json({ ok: true, mode: "file", ...session });
  } catch (err) {
    console.error("Erro ao configurar senha do dono:", err);
    res.status(500).json({ error: "Falha ao salvar a senha do dono." });
  }
});
app.post("/api/auth/login", (req, res) => {
  if (!checkRateLimit(req)) {
    res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." });
    return;
  }
  const authInfo = getAdminAuthMode();
  if (!authInfo.configured) {
    res.status(409).json({ error: "Configure a senha do dono antes de entrar." });
    return;
  }
  const password = isValidEntityObject2(req.body) && typeof req.body.password === "string" ? req.body.password : "";
  if (!password || !verifyAdminPassword(password)) {
    res.status(401).json({ error: "Senha incorreta." });
    return;
  }
  clearRateLimit(req);
  const session = createSession();
  res.json({ ok: true, mode: authInfo.mode, ...session });
});
app.post("/api/auth/logout", (req, res) => {
  const token = extractBearerToken(req);
  if (token) sessions.delete(token);
  res.json({ ok: true });
});
app.post("/api/auth/change-password", requireAdmin, (req, res) => {
  if (getEnvPasscode()) {
    res.status(409).json({
      error: "A senha est\xE1 definida pela vari\xE1vel ADMIN_PASSCODE no servidor."
    });
    return;
  }
  const currentPassword = isValidEntityObject2(req.body) && typeof req.body.currentPassword === "string" ? req.body.currentPassword : "";
  const newPassword = isValidEntityObject2(req.body) && typeof req.body.newPassword === "string" ? req.body.newPassword : "";
  if (!verifyAdminPassword(currentPassword)) {
    res.status(401).json({ error: "Senha atual incorreta." });
    return;
  }
  if (newPassword.trim().length < 6) {
    res.status(400).json({ error: "A nova senha deve ter pelo menos 6 caracteres ou d\xEDgitos." });
    return;
  }
  try {
    const existing = sqliteDb.getAdminAuth();
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = hashPasswordScrypt(newPassword, salt);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    sqliteDb.saveAdminAuth({
      salt,
      hash,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now
    });
    const currentToken = extractBearerToken(req);
    for (const token of sessions.keys()) {
      if (token !== currentToken) sessions.delete(token);
    }
    res.json({ ok: true });
  } catch (err) {
    console.error("Erro ao alterar senha do dono:", err);
    res.status(500).json({ error: "Falha ao atualizar a senha." });
  }
});
app.get("/api/public/portal-info", (_req, res) => {
  res.json(sqliteDb.getPublicPortalInfo());
});
app.get("/api/public/queue", (req, res) => {
  const rawDate = typeof req.query.date === "string" ? req.query.date.trim() : "";
  const dateISO = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getBrazilTodayISO();
  let matchedCustomerId;
  const headerPhone = typeof req.headers["x-customer-phone"] === "string" ? req.headers["x-customer-phone"] : "";
  const headerPlate = typeof req.headers["x-customer-plate"] === "string" ? req.headers["x-customer-plate"] : "";
  if (headerPhone && headerPlate && sqliteDb.isInitialized()) {
    const matched = sqliteDb.findVerifiedCustomer(headerPhone, headerPlate);
    if (matched && typeof matched.id === "string") {
      matchedCustomerId = matched.id;
    }
  }
  res.setHeader("Cache-Control", "no-store");
  res.json(sqliteDb.getPublicQueueSnapshot(dateISO, matchedCustomerId));
});
app.post("/api/public/customer-login", (req, res) => {
  if (!checkRateLimit(req)) {
    res.status(429).json({ error: "Muitas tentativas. Aguarde alguns minutos." });
    return;
  }
  if (!sqliteDb.isInitialized()) {
    res.status(404).json({ error: "Nenhum cadastro encontrado ainda." });
    return;
  }
  const phone = isValidEntityObject2(req.body) && typeof req.body.phone === "string" ? req.body.phone : "";
  const plate = isValidEntityObject2(req.body) && typeof req.body.plate === "string" ? req.body.plate : "";
  const customer = sqliteDb.findVerifiedCustomer(phone, plate);
  if (!customer || typeof customer.id !== "string") {
    res.status(404).json({ error: "N\xE3o encontramos um cadastro com esse telefone e placa." });
    return;
  }
  clearRateLimit(req);
  const bundle = sqliteDb.getCustomerPortalBundle(customer.id);
  res.json({
    ok: true,
    customer,
    ...bundle
  });
});
app.post("/api/public/appointments", (req, res) => {
  if (!checkPublicMutationRateLimit(req)) {
    res.status(429).json({ error: "Muitas solicita\xE7\xF5es. Aguarde alguns minutos." });
    return;
  }
  if (!isValidEntityObject2(req.body)) {
    res.status(400).json({ error: "Dados do agendamento inv\xE1lidos." });
    return;
  }
  if (!sqliteDb.isInitialized()) {
    res.status(404).json({ error: "Cadastro n\xE3o encontrado." });
    return;
  }
  const phone = typeof req.body.phone === "string" ? req.body.phone : "";
  const plate = typeof req.body.plate === "string" ? req.body.plate : "";
  const customerId = typeof req.body.customerId === "string" ? req.body.customerId : "";
  const customer = sqliteDb.findVerifiedCustomer(phone, plate, customerId);
  if (!customer || typeof customer.id !== "string") {
    res.status(401).json({ error: "N\xE3o foi poss\xEDvel validar sua conta." });
    return;
  }
  const service = typeof req.body.service === "string" ? req.body.service.trim().slice(0, 160) : "";
  const date = typeof req.body.date === "string" ? req.body.date.trim() : "";
  const time = typeof req.body.time === "string" ? req.body.time.trim() : "";
  const price = typeof req.body.price === "number" && Number.isFinite(req.body.price) && req.body.price >= 0 && req.body.price <= 1e4 ? Number(req.body.price.toFixed(2)) : 0;
  if (!service || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    res.status(400).json({ error: "Servi\xE7o, data ou hor\xE1rio inv\xE1lidos." });
    return;
  }
  if (sqliteDb.countPendingCustomerBookingsForDate(customer.id, date) >= 5) {
    res.status(429).json({
      error: "Voc\xEA j\xE1 possui 5 agendamentos pendentes para esta data. Fale com o lava jato pelo WhatsApp."
    });
    return;
  }
  const bookingSource = typeof req.body.bookingSource === "string" && ALLOWED_BOOKING_SOURCES.has(req.body.bookingSource) ? req.body.bookingSource : "clube";
  const coveredByPlan = Boolean(req.body.coveredByPlan) && Boolean(customer.planId);
  const requiresDeposit = !coveredByPlan && price > 0;
  const expectedDeposit = requiresDeposit ? Number((price * 50 / 100).toFixed(2)) : 0;
  const rawDepositAmount = typeof req.body.depositAmount === "number" && Number.isFinite(req.body.depositAmount) ? Number(req.body.depositAmount.toFixed(2)) : 0;
  const depositPaidFlag = req.body.depositPaid === true;
  const depositPaymentMethod = typeof req.body.depositPaymentMethod === "string" && ALLOWED_PAYMENT_METHODS.has(req.body.depositPaymentMethod) && req.body.depositPaymentMethod !== "Plano do Clube" ? req.body.depositPaymentMethod : void 0;
  if (requiresDeposit) {
    if (isMercadoPagoConfigured() && depositPaymentMethod === "PIX") {
      res.status(402).json({
        error: "Gere e pague o PIX autom\xE1tico do Mercado Pago para confirmar os 50% e concluir o agendamento.",
        requiresMercadoPagoPix: true
      });
      return;
    }
    if (!depositPaidFlag || rawDepositAmount + 0.01 < expectedDeposit || !depositPaymentMethod) {
      res.status(400).json({
        error: `Agendamento n\xE3o efetuado: \xE9 obrigat\xF3rio pagar 50% do servi\xE7o (${expectedDeposit.toFixed(2).replace(".", ",")}) para concluir o agendamento.`
      });
      return;
    }
  }
  const depositAmount = requiresDeposit ? Math.min(price, Math.max(expectedDeposit, rawDepositAmount)) : 0;
  const remainingAmount = requiresDeposit ? Number(Math.max(0, price - depositAmount).toFixed(2)) : 0;
  const addMinutesHHMM = (hhmm, mins) => {
    const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
    if (!m) return hhmm;
    const total = (Number(m[1]) * 60 + Number(m[2]) + mins) % 1440;
    return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
  };
  const arrivalToleranceMinutes = 15;
  const arrivalDeadlineTime = addMinutesHHMM(time, arrivalToleranceMinutes);
  const apptId = `apt-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const newAppointment = {
    id: apptId,
    customerId: customer.id,
    customerName: String(customer.name ?? ""),
    vehicleLabel: `${String(customer.vehicleModel ?? "")} \xB7 ${String(customer.vehicleColor ?? "")}`,
    vehicleCategory: customer.vehicleCategory ?? "hatch",
    plate: String(customer.plate ?? ""),
    service,
    price,
    date,
    time,
    status: "Pendente",
    bookingSource,
    coveredByPlan,
    depositRequired: requiresDeposit,
    depositPercent: requiresDeposit ? 50 : 0,
    depositAmount: requiresDeposit ? depositAmount : 0,
    remainingAmount,
    depositPaid: requiresDeposit,
    depositPaymentMethod: coveredByPlan ? "Plano do Clube" : depositPaymentMethod,
    depositPaidAt: requiresDeposit ? now : void 0,
    arrivalToleranceMinutes,
    arrivalDeadlineTime,
    notes: typeof req.body.notes === "string" ? req.body.notes.slice(0, 500) : void 0,
    priorityPlanId: customer.planId ?? null,
    stampAwarded: false,
    createdAt: now
  };
  try {
    const updatedAt = sqliteDb.insertPublicAppointment(newAppointment);
    res.status(201).json({ ok: true, updatedAt, appointment: newAppointment });
  } catch (err) {
    console.error("Erro ao criar agendamento p\xFAblico:", err);
    res.status(500).json({ error: "Falha ao salvar agendamento." });
  }
});
function addMinutesHHMMServer(hhmm, mins) {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return hhmm;
  const total = (Number(m[1]) * 60 + Number(m[2]) + mins) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
function getSafeWebhookUrl() {
  if (!APP_URL) return void 0;
  try {
    const parsed = new URL(APP_URL);
    if (parsed.protocol !== "https:") return void 0;
    return `${parsed.origin}/api/webhooks/mercadopago`;
  } catch {
    return void 0;
  }
}
function verifyMercadoPagoSignature(req, dataId) {
  if (!MERCADO_PAGO_WEBHOOK_SECRET) return true;
  const xSignature = req.get("x-signature") || "";
  const xRequestId = req.get("x-request-id") || "";
  const parts = Object.fromEntries(
    xSignature.split(",").map((pair) => {
      const idx = pair.indexOf("=");
      return idx === -1 ? [pair.trim(), ""] : [pair.slice(0, idx).trim(), pair.slice(idx + 1).trim()];
    })
  );
  const ts = parts.ts || "";
  const v1 = parts.v1 || "";
  if (!ts || !v1 || !dataId) return false;
  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const computed = crypto.createHmac("sha256", MERCADO_PAGO_WEBHOOK_SECRET).update(manifest).digest("hex");
  return safeCompareText(computed, v1.toLowerCase());
}
async function fetchMercadoPagoPayment(paymentId) {
  if (!/^\d{1,32}$/.test(paymentId) || !isMercadoPagoConfigured()) return null;
  const res = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
    headers: {
      Authorization: `Bearer ${MERCADO_PAGO_ACCESS_TOKEN}`
    }
  });
  if (!res.ok) return null;
  return await res.json();
}
async function syncMercadoPagoPayment(paymentId) {
  const local = sqliteDb.getPendingPixPayment(paymentId);
  if (!local) {
    return { status: "not_found", appointment: null, updatedAt: null };
  }
  if (local.status === "approved" && local.appointmentId) {
    const finalized = sqliteDb.finalizeApprovedPixPayment({
      paymentId,
      approvedAmount: local.expectedAmount,
      appointmentId: local.appointmentId,
      financialEntryId: `fin-mp-${paymentId}`
    });
    return {
      status: "approved",
      appointment: finalized.appointment,
      updatedAt: finalized.updatedAt
    };
  }
  const remote = await fetchMercadoPagoPayment(paymentId);
  if (!remote || typeof remote.status !== "string") {
    return { status: local.status, appointment: null, updatedAt: null };
  }
  if (remote.status === "approved") {
    const approvedAmount = typeof remote.transaction_amount === "number" && Number.isFinite(remote.transaction_amount) ? Number(remote.transaction_amount.toFixed(2)) : 0;
    const apptId = `apt-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
    const finalized = sqliteDb.finalizeApprovedPixPayment({
      paymentId,
      approvedAmount,
      approvedAt: typeof remote.date_approved === "string" ? remote.date_approved : void 0,
      appointmentId: apptId,
      financialEntryId: `fin-mp-${paymentId}`
    });
    if (!finalized.ok) {
      return {
        status: finalized.reason === "amount_mismatch" ? "amount_mismatch" : "error",
        appointment: null,
        updatedAt: null
      };
    }
    return {
      status: "approved",
      appointment: finalized.appointment,
      updatedAt: finalized.updatedAt
    };
  }
  if (remote.status !== local.status) {
    sqliteDb.markPendingPixStatus(paymentId, remote.status);
  }
  return { status: remote.status, appointment: null, updatedAt: null };
}
app.get("/api/public/payments/config", (_req, res) => {
  res.json({
    mercadoPagoConfigured: isMercadoPagoConfigured()
  });
});
app.post("/api/public/payments/mercadopago/pix", async (req, res) => {
  if (!checkPublicMutationRateLimit(req)) {
    res.status(429).json({ error: "Muitas solicita\xE7\xF5es. Aguarde alguns minutos." });
    return;
  }
  if (!isMercadoPagoConfigured()) {
    res.status(503).json({
      error: "PIX autom\xE1tico do Mercado Pago ainda n\xE3o est\xE1 configurado no servidor."
    });
    return;
  }
  if (!isValidEntityObject2(req.body)) {
    res.status(400).json({ error: "Dados do agendamento inv\xE1lidos." });
    return;
  }
  if (!sqliteDb.isInitialized()) {
    res.status(404).json({ error: "Cadastro n\xE3o encontrado." });
    return;
  }
  const phone = typeof req.body.phone === "string" ? req.body.phone : "";
  const plate = typeof req.body.plate === "string" ? req.body.plate : "";
  const customerId = typeof req.body.customerId === "string" ? req.body.customerId : "";
  const customer = sqliteDb.findVerifiedCustomer(phone, plate, customerId);
  if (!customer || typeof customer.id !== "string") {
    res.status(401).json({ error: "N\xE3o foi poss\xEDvel validar sua conta." });
    return;
  }
  const service = typeof req.body.service === "string" ? req.body.service.trim().slice(0, 160) : "";
  const date = typeof req.body.date === "string" ? req.body.date.trim() : "";
  const time = typeof req.body.time === "string" ? req.body.time.trim() : "";
  const price = typeof req.body.price === "number" && Number.isFinite(req.body.price) && req.body.price > 0 && req.body.price <= 1e4 ? Number(req.body.price.toFixed(2)) : 0;
  if (!service || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time) || price <= 0) {
    res.status(400).json({ error: "Servi\xE7o, data, hor\xE1rio ou valor inv\xE1lidos." });
    return;
  }
  if (sqliteDb.countPendingCustomerBookingsForDate(customer.id, date) >= 5) {
    res.status(429).json({
      error: "Voc\xEA j\xE1 possui 5 agendamentos pendentes para esta data. Fale com o lava jato pelo WhatsApp."
    });
    return;
  }
  const depositAmount = Number((price * 50 / 100).toFixed(2));
  const remainingAmount = Number(Math.max(0, price - depositAmount).toFixed(2));
  const arrivalToleranceMinutes = 15;
  const arrivalDeadlineTime = addMinutesHHMMServer(time, arrivalToleranceMinutes);
  const bookingSource = typeof req.body.bookingSource === "string" && ALLOWED_BOOKING_SOURCES.has(req.body.bookingSource) ? req.body.bookingSource : "clube";
  const rawEmail = typeof customer.email === "string" ? customer.email.trim() : "";
  const payerEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : `cliente-${customer.id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 20) || "pix"}@corujalavajato.local`;
  const customerNameParts = String(customer.name ?? "Cliente").trim().split(/\s+/);
  const firstName = customerNameParts[0] || "Cliente";
  const lastName = customerNameParts.slice(1).join(" ") || "Coruja";
  const expiresAtDate = new Date(Date.now() + 30 * 60 * 1e3);
  const notificationUrl = getSafeWebhookUrl();
  const idempotencyKey = crypto.randomUUID();
  const externalRef = `coruja-${customer.id}-${Date.now()}`;
  try {
    const mpRes = await fetch("https://api.mercadopago.com/v1/payments", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${MERCADO_PAGO_ACCESS_TOKEN}`,
        "X-Idempotency-Key": idempotencyKey
      },
      body: JSON.stringify({
        transaction_amount: depositAmount,
        description: `Sinal 50% - ${service} (${date} ${time})`.slice(0, 200),
        payment_method_id: "pix",
        external_reference: externalRef,
        date_of_expiration: expiresAtDate.toISOString(),
        ...notificationUrl ? { notification_url: notificationUrl } : {},
        payer: {
          email: payerEmail,
          first_name: firstName,
          last_name: lastName
        }
      })
    });
    const mpBody = await mpRes.json().catch(() => ({}));
    if (!mpRes.ok || !mpBody.id) {
      res.status(502).json({
        error: "N\xE3o foi poss\xEDvel gerar o PIX no Mercado Pago agora. Tente novamente."
      });
      return;
    }
    const paymentId = String(mpBody.id);
    const txData = mpBody.point_of_interaction?.transaction_data;
    const qrCode = typeof txData?.qr_code === "string" ? txData.qr_code : "";
    const qrCodeBase64 = typeof txData?.qr_code_base64 === "string" ? txData.qr_code_base64 : "";
    const rawTicketUrl = typeof txData?.ticket_url === "string" ? txData.ticket_url : "";
    const ticketUrl = rawTicketUrl.startsWith("https://") ? rawTicketUrl : void 0;
    const expiresAt = typeof mpBody.date_of_expiration === "string" ? mpBody.date_of_expiration : expiresAtDate.toISOString();
    const pendingPayload = {
      customerId: customer.id,
      customerName: String(customer.name ?? ""),
      vehicleLabel: `${String(customer.vehicleModel ?? "")} \xB7 ${String(customer.vehicleColor ?? "")}`,
      vehicleCategory: customer.vehicleCategory ?? "hatch",
      plate: String(customer.plate ?? ""),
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
      notes: typeof req.body.notes === "string" ? req.body.notes.slice(0, 500) : void 0,
      priorityPlanId: customer.planId ?? null,
      stampAwarded: false
    };
    sqliteDb.createPendingPixPayment({
      paymentId,
      customerId: customer.id,
      expectedAmount: depositAmount,
      appointmentPayload: pendingPayload,
      qrCode,
      qrCodeBase64,
      ticketUrl,
      expiresAt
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
      expiresAt
    });
  } catch (err) {
    console.error("Erro ao criar PIX Mercado Pago:", err);
    res.status(502).json({ error: "Falha de comunica\xE7\xE3o com o Mercado Pago." });
  }
});
app.post("/api/public/payments/mercadopago/status", async (req, res) => {
  if (!checkPaymentStatusRateLimit(req)) {
    res.status(429).json({ error: "Muitas consultas. Aguarde instantes." });
    return;
  }
  if (!isValidEntityObject2(req.body)) {
    res.status(400).json({ error: "Dados inv\xE1lidos." });
    return;
  }
  const paymentId = typeof req.body.paymentId === "string" ? req.body.paymentId.trim() : "";
  const phone = typeof req.body.phone === "string" ? req.body.phone : "";
  const plate = typeof req.body.plate === "string" ? req.body.plate : "";
  const customerId = typeof req.body.customerId === "string" ? req.body.customerId : "";
  if (!/^\d{1,32}$/.test(paymentId)) {
    res.status(400).json({ error: "Identificador de pagamento inv\xE1lido." });
    return;
  }
  const customer = sqliteDb.findVerifiedCustomer(phone, plate, customerId);
  if (!customer || typeof customer.id !== "string") {
    res.status(401).json({ error: "N\xE3o foi poss\xEDvel validar sua conta." });
    return;
  }
  const local = sqliteDb.getPendingPixPayment(paymentId);
  if (!local || local.customerId !== customer.id) {
    res.status(404).json({ error: "Cobran\xE7a n\xE3o encontrada." });
    return;
  }
  try {
    const result = await syncMercadoPagoPayment(paymentId);
    res.json({
      ok: true,
      paymentId,
      status: result.status,
      appointment: result.appointment,
      updatedAt: result.updatedAt
    });
  } catch (err) {
    console.error("Erro ao consultar status PIX Mercado Pago:", err);
    res.status(502).json({ error: "Falha ao consultar pagamento no Mercado Pago." });
  }
});
app.post("/api/webhooks/mercadopago", async (req, res) => {
  if (!isMercadoPagoConfigured()) {
    res.status(200).json({ ok: true, ignored: "not_configured" });
    return;
  }
  const rawQueryId = req.query["data.id"] ?? req.query.id;
  const bodyObj = isValidEntityObject2(req.body) ? req.body : {};
  const bodyData = isValidEntityObject2(bodyObj.data) ? bodyObj.data : {};
  const paymentId = String(rawQueryId ?? bodyData.id ?? "").trim();
  const topic = String(req.query.type ?? req.query.topic ?? bodyObj.type ?? "").toLowerCase();
  if (!paymentId || !/^\d{1,32}$/.test(paymentId)) {
    res.status(200).json({ ok: true, ignored: "no_payment_id" });
    return;
  }
  if (topic && topic !== "payment") {
    res.status(200).json({ ok: true, ignored: "non_payment_topic" });
    return;
  }
  if (!verifyMercadoPagoSignature(req, paymentId)) {
    res.status(401).json({ error: "Assinatura do webhook inv\xE1lida." });
    return;
  }
  try {
    await syncMercadoPagoPayment(paymentId);
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error("Erro ao processar webhook Mercado Pago:", err);
    res.status(500).json({ error: "Falha ao processar notifica\xE7\xE3o." });
  }
});
app.post("/api/public/customer-location", (req, res) => {
  if (!checkPublicMutationRateLimit(req)) {
    res.status(429).json({ error: "Muitas atualiza\xE7\xF5es seguidas. Aguarde instantes." });
    return;
  }
  if (!isValidEntityObject2(req.body)) {
    res.status(400).json({ error: "Dados inv\xE1lidos." });
    return;
  }
  const phone = typeof req.body.phone === "string" ? req.body.phone : "";
  const plate = typeof req.body.plate === "string" ? req.body.plate : "";
  const customerId = typeof req.body.customerId === "string" ? req.body.customerId : "";
  const customer = sqliteDb.findVerifiedCustomer(phone, plate, customerId);
  if (!customer || typeof customer.id !== "string") {
    res.status(401).json({ error: "N\xE3o foi poss\xEDvel validar sua conta." });
    return;
  }
  const clampMeters = (raw) => {
    if (typeof raw !== "number" || !Number.isFinite(raw)) return 0;
    return Math.max(-5e4, Math.min(5e4, Math.round(raw)));
  };
  const dxMeters = clampMeters(req.body.dxMeters);
  const dyMeters = clampMeters(req.body.dyMeters);
  const info = sqliteDb.getPublicPortalInfo();
  const radius = info.proximityConfig && typeof info.proximityConfig.radiusMeters === "number" ? info.proximityConfig.radiusMeters : 1e3;
  const dist = Math.round(Math.hypot(dxMeters, dyMeters));
  const nextPos = {
    customerId: customer.id,
    dxMeters,
    dyMeters,
    wasInside: dist <= radius
  };
  try {
    sqliteDb.setRadarPosition(customer.id, nextPos);
    res.json({ ok: true, radarPosition: nextPos });
  } catch (err) {
    console.error("Erro ao atualizar localiza\xE7\xE3o:", err);
    res.status(500).json({ error: "Falha ao atualizar posi\xE7\xE3o." });
  }
});
app.post("/api/public/notifications/read", (req, res) => {
  if (!checkPublicMutationRateLimit(req)) {
    res.status(429).json({ error: "Muitas solicita\xE7\xF5es. Aguarde instantes." });
    return;
  }
  if (!isValidEntityObject2(req.body)) {
    res.status(400).json({ error: "Dados inv\xE1lidos." });
    return;
  }
  const phone = typeof req.body.phone === "string" ? req.body.phone : "";
  const plate = typeof req.body.plate === "string" ? req.body.plate : "";
  const customerId = typeof req.body.customerId === "string" ? req.body.customerId : "";
  const customer = sqliteDb.findVerifiedCustomer(phone, plate, customerId);
  if (!customer || typeof customer.id !== "string") {
    res.status(401).json({ error: "N\xE3o foi poss\xEDvel validar sua conta." });
    return;
  }
  const notificationId = typeof req.body.notificationId === "string" ? req.body.notificationId.slice(0, 120) : null;
  try {
    sqliteDb.markNotificationsRead(customer.id, notificationId);
    res.json({ ok: true });
  } catch (err) {
    console.error("Erro ao marcar notifica\xE7\xE3o como lida:", err);
    res.status(500).json({ error: "Falha ao atualizar aviso." });
  }
});
app.get("/api/db", requireAdmin, (_req, res) => {
  const db = sqliteDb.readDatabase();
  if (!db) {
    res.json({ initialized: false, updatedAt: null, data: null });
    return;
  }
  res.json({ initialized: true, updatedAt: db.updatedAt, version: db.version, data: db.data });
});
app.put("/api/db", requireAdmin, (req, res) => {
  if (!isValidEntityObject2(req.body) || !isValidEntityObject2(req.body.data)) {
    res.status(400).json({ error: "Payload inv\xE1lido para grava\xE7\xE3o no banco." });
    return;
  }
  const incoming = req.body.data;
  if (!Array.isArray(incoming.customers) || !Array.isArray(incoming.plans)) {
    res.status(400).json({ error: "Campos obrigat\xF3rios (customers, plans) ausentes." });
    return;
  }
  try {
    const saved = sqliteDb.replaceDatabase(incoming);
    res.json({ ok: true, updatedAt: saved.updatedAt });
  } catch (err) {
    console.error("Erro ao salvar banco de dados:", err);
    res.status(500).json({ error: "Falha ao gravar dados no banco SQLite." });
  }
});
app.post("/api/sync/ops", requireAdmin, (req, res) => {
  if (!isValidEntityObject2(req.body) || !Array.isArray(req.body.ops)) {
    res.status(400).json({ error: "Lista de opera\xE7\xF5es inv\xE1lida." });
    return;
  }
  if (!sqliteDb.isInitialized()) {
    res.status(409).json({ error: "Banco de dados ainda n\xE3o inicializado." });
    return;
  }
  try {
    const result = sqliteDb.applySyncOps(req.body.ops);
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error("Erro ao aplicar opera\xE7\xF5es de sincroniza\xE7\xE3o:", err);
    res.status(500).json({ error: "Falha ao sincronizar altera\xE7\xF5es no SQLite." });
  }
});
app.get("/api/export", requireAdmin, (_req, res) => {
  const db = sqliteDb.readDatabase();
  if (!db) {
    res.status(404).json({ error: "Banco de dados ainda vazio." });
    return;
  }
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="coruja-lava-jato-backup-${getBrazilTodayISO()}.json"`
  );
  res.send(JSON.stringify(db, null, 2));
});
app.get("/api/admin/backups", requireAdmin, (_req, res) => {
  res.json({
    ok: true,
    stats: sqliteDb.getDbStats(),
    backups: sqliteDb.listBackups()
  });
});
app.post("/api/admin/backups/create", requireAdmin, (_req, res) => {
  try {
    const created = sqliteDb.createRollingBackup("manual");
    res.status(201).json({
      ok: true,
      backup: created,
      stats: sqliteDb.getDbStats(),
      backups: sqliteDb.listBackups()
    });
  } catch (err) {
    console.error("Erro ao gerar snapshot do SQLite:", err);
    res.status(500).json({ error: "Falha ao criar c\xF3pia de seguran\xE7a no servidor." });
  }
});
app.post("/api/restore", requireAdmin, (req, res) => {
  if (!isValidEntityObject2(req.body)) {
    res.status(400).json({ error: "Arquivo de backup inv\xE1lido." });
    return;
  }
  const rawPayload = isValidEntityObject2(req.body.backup) ? req.body.backup : req.body;
  const candidate = isValidEntityObject2(rawPayload.data) ? rawPayload.data : rawPayload;
  if (!Array.isArray(candidate.customers) || !Array.isArray(candidate.plans)) {
    res.status(400).json({
      error: "O backup precisa conter pelo menos as listas de clientes e planos."
    });
    return;
  }
  try {
    if (sqliteDb.isInitialized()) {
      try {
        sqliteDb.createRollingBackup("pre-restore");
      } catch {
      }
    }
    const saved = sqliteDb.replaceDatabase(candidate);
    res.json({
      ok: true,
      updatedAt: saved.updatedAt,
      data: saved.data,
      counts: sqliteDb.getCounts()
    });
  } catch (err) {
    console.error("Erro ao restaurar backup:", err);
    res.status(500).json({ error: "Falha ao restaurar o backup." });
  }
});
app.get("/api/customers", requireAdmin, (_req, res) => {
  res.json({ customers: sqliteDb.listCustomers() });
});
app.post("/api/customers", requireAdmin, (req, res) => {
  if (!isValidEntityObject2(req.body) || typeof req.body.name !== "string" || !req.body.name.trim()) {
    res.status(400).json({ error: "Dados do cliente inv\xE1lidos." });
    return;
  }
  if (!sqliteDb.isInitialized()) {
    res.status(409).json({ error: "Banco de dados ainda n\xE3o inicializado." });
    return;
  }
  try {
    const id = typeof req.body.id === "string" && req.body.id.trim() ? req.body.id.trim() : `cli-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    if (sqliteDb.customerExists(id)) {
      res.status(409).json({ error: "J\xE1 existe um cliente com este identificador." });
      return;
    }
    const customerRecord = { ...req.body, id, name: req.body.name.trim() };
    const updatedAt = sqliteDb.createCustomer(customerRecord);
    res.status(201).json({ ok: true, updatedAt, customer: customerRecord });
  } catch (err) {
    console.error("Erro ao cadastrar cliente:", err);
    res.status(500).json({ error: "Falha ao salvar cliente no banco de dados." });
  }
});
app.put("/api/customers/:id", requireAdmin, (req, res) => {
  if (!isValidEntityObject2(req.body)) {
    res.status(400).json({ error: "Dados inv\xE1lidos." });
    return;
  }
  try {
    const id = req.params.id;
    const updatedAt = sqliteDb.updateCustomer(id, req.body);
    if (!updatedAt) {
      res.status(404).json({ error: "Cliente n\xE3o encontrado." });
      return;
    }
    res.json({ ok: true, updatedAt });
  } catch (err) {
    console.error("Erro ao atualizar cliente:", err);
    res.status(500).json({ error: "Falha ao atualizar cliente no banco de dados." });
  }
});
app.delete("/api/customers/:id", requireAdmin, (req, res) => {
  try {
    const id = req.params.id;
    const updatedAt = sqliteDb.deleteCustomer(id);
    if (!updatedAt) {
      res.status(404).json({ error: "Cliente n\xE3o encontrado." });
      return;
    }
    res.json({ ok: true, updatedAt });
  } catch (err) {
    console.error("Erro ao excluir cliente:", err);
    res.status(500).json({ error: "Falha ao excluir cliente do banco de dados." });
  }
});
async function startServer() {
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path2.resolve(ROOT_DIR, "dist");
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith("sw.js") || filePath.endsWith("registerSW.js")) {
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          } else if (filePath.endsWith("manifest.json")) {
            res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
            res.setHeader("Cache-Control", "public, max-age=3600");
          } else if (filePath.includes(`${path2.sep}assets${path2.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
          }
        }
      })
    );
    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/")) {
        res.status(404).json({ error: "Rota de API n\xE3o encontrada." });
        return;
      }
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path2.join(distPath, "index.html"));
    });
  }
  const server = app.listen(PORT, HOST, () => {
    console.log(`Coruja Lava Jato servidor (SQLite WAL) rodando em http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}`);
  });
  const gracefulShutdown = () => {
    const forceExit = setTimeout(() => {
      sqliteDb.checkpointAndClose();
      process.exit(0);
    }, 4e3);
    forceExit.unref();
    server.close(() => {
      clearTimeout(forceExit);
      sqliteDb.checkpointAndClose();
      process.exit(0);
    });
  };
  process.on("SIGINT", gracefulShutdown);
  process.on("SIGTERM", gracefulShutdown);
}
startServer().catch((err) => {
  console.error("Erro ao iniciar servidor:", err);
  sqliteDb.checkpointAndClose();
  process.exit(1);
});
