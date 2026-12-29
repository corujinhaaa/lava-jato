import type { AppData } from '../types/lavajato';

export type SyncCollectionKey =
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

export type SyncSettingsKey =
  | 'loyaltySettings'
  | 'proximityConfig'
  | 'financialSettings'
  | 'servicePricing';

export type SyncOp =
  | { kind: 'upsert'; collection: SyncCollectionKey; item: Record<string, unknown> }
  | { kind: 'delete'; collection: SyncCollectionKey; id: string }
  | { kind: 'radar_set'; customerId: string; position: Record<string, unknown> }
  | { kind: 'radar_delete'; customerId: string }
  | { kind: 'settings_patch'; key: SyncSettingsKey; value: Record<string, unknown> }
  | { kind: 'theme_set'; value: string };

const QUEUE_STORAGE_KEY = 'coruja_sync_queue_v1';

const COLLECTIONS: SyncCollectionKey[] = [
  'customers',
  'appointments',
  'receipts',
  'extraServices',
  'partners',
  'notifications',
  'financialEntries',
  'inventoryItems',
  'inventoryMovements',
  'uberGroups',
  'plans',
  'templates',
];

const SETTINGS_KEYS: SyncSettingsKey[] = [
  'loyaltySettings',
  'proximityConfig',
  'financialSettings',
  'servicePricing',
];

/** Compute minimal record-level diff ops between two AppData snapshots */
export function computeSyncOps(prev: AppData, next: AppData): SyncOp[] {
  const ops: SyncOp[] = [];

  for (const col of COLLECTIONS) {
    const prevList = prev[col] as unknown as Array<Record<string, unknown>>;
    const nextList = next[col] as unknown as Array<Record<string, unknown>>;
    if (prevList === nextList) continue;

    const prevMap = new Map<string, string>();
    for (const item of prevList) {
      if (typeof item?.id === 'string') {
        prevMap.set(item.id, JSON.stringify(item));
      }
    }

    const seenIds = new Set<string>();
    for (const item of nextList) {
      const id = item?.id;
      if (typeof id !== 'string') continue;
      seenIds.add(id);
      const serialized = JSON.stringify(item);
      if (prevMap.get(id) !== serialized) {
        ops.push({ kind: 'upsert', collection: col, item });
      }
    }

    for (const prevId of prevMap.keys()) {
      if (!seenIds.has(prevId)) {
        ops.push({ kind: 'delete', collection: col, id: prevId });
      }
    }
  }

  if (prev.radarPositions !== next.radarPositions) {
    const prevRadar = prev.radarPositions ?? {};
    const nextRadar = next.radarPositions ?? {};
    const allIds = new Set([...Object.keys(prevRadar), ...Object.keys(nextRadar)]);
    for (const cid of allIds) {
      const prevPos = prevRadar[cid];
      const nextPos = nextRadar[cid];
      if (!nextPos && prevPos) {
        ops.push({ kind: 'radar_delete', customerId: cid });
      } else if (nextPos && JSON.stringify(prevPos) !== JSON.stringify(nextPos)) {
        ops.push({
          kind: 'radar_set',
          customerId: cid,
          position: nextPos as unknown as Record<string, unknown>,
        });
      }
    }
  }

  for (const key of SETTINGS_KEYS) {
    if (prev[key] !== next[key] && JSON.stringify(prev[key]) !== JSON.stringify(next[key])) {
      ops.push({
        kind: 'settings_patch',
        key,
        value: next[key] as unknown as Record<string, unknown>,
      });
    }
  }

  if (prev.activeScreenTheme !== next.activeScreenTheme) {
    ops.push({ kind: 'theme_set', value: next.activeScreenTheme });
  }

  return ops;
}

function opKey(op: SyncOp): string {
  switch (op.kind) {
    case 'upsert':
      return `col:${op.collection}:${String(op.item.id ?? '')}`;
    case 'delete':
      return `col:${op.collection}:${op.id}`;
    case 'radar_set':
    case 'radar_delete':
      return `radar:${op.customerId}`;
    case 'settings_patch':
      return `settings:${op.key}`;
    case 'theme_set':
      return 'theme';
  }
}

/** Coalesce operations targeting the same record so the latest state always wins */
export function mergeSyncOps(existing: SyncOp[], incoming: SyncOp[]): SyncOp[] {
  const byKey = new Map<string, SyncOp>();
  for (const op of existing) {
    const key = opKey(op);
    if (op.kind === 'settings_patch') {
      const prev = byKey.get(key);
      if (prev && prev.kind === 'settings_patch') {
        byKey.set(key, { ...op, value: { ...prev.value, ...op.value } });
        continue;
      }
    }
    byKey.set(key, op);
  }
  for (const op of incoming) {
    const key = opKey(op);
    if (op.kind === 'settings_patch') {
      const prev = byKey.get(key);
      if (prev && prev.kind === 'settings_patch') {
        byKey.set(key, { ...op, value: { ...prev.value, ...op.value } });
        continue;
      }
    }
    byKey.set(key, op);
  }
  return Array.from(byKey.values());
}

export function loadPendingSyncQueue(): SyncOp[] {
  try {
    const raw = window.localStorage.getItem(QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SyncOp[]) : [];
  } catch {
    return [];
  }
}

export function savePendingSyncQueue(ops: SyncOp[]): void {
  try {
    if (ops.length === 0) {
      window.localStorage.removeItem(QUEUE_STORAGE_KEY);
    } else {
      window.localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(ops));
    }
  } catch {
    // Ignore storage quota errors
  }
}
