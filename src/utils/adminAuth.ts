import { formatTodayISO } from './geo';

export interface AdminAuthStatus {
  configured: boolean;
  mode: 'env' | 'file' | 'unset';
  authenticated: boolean;
}

function buildHeaders(token: string | null, extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchAdminAuthStatus(token: string | null): Promise<AdminAuthStatus> {
  const res = await fetch('/api/auth/status', {
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    throw new Error('Não foi possível verificar o status de acesso.');
  }
  return (await res.json()) as AdminAuthStatus;
}

export async function setupAdminPassword(
  password: string
): Promise<{ token: string; expiresAt: string; mode: 'file' }> {
  const res = await fetch('/api/auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
    token?: string;
    expiresAt?: string;
    mode?: 'file';
  };
  if (!res.ok || !body.token) {
    throw new Error(body.error ?? 'Falha ao criar a senha do dono.');
  }
  return {
    token: body.token,
    expiresAt: body.expiresAt ?? '',
    mode: body.mode ?? 'file',
  };
}

export async function loginAdminPassword(
  password: string
): Promise<{ token: string; expiresAt: string; mode: 'env' | 'file' }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
    token?: string;
    expiresAt?: string;
    mode?: 'env' | 'file';
  };
  if (!res.ok || !body.token) {
    throw new Error(body.error ?? 'Senha incorreta.');
  }
  return {
    token: body.token,
    expiresAt: body.expiresAt ?? '',
    mode: body.mode ?? 'file',
  };
}

export async function logoutAdminSession(token: string | null): Promise<void> {
  if (!token) return;
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: buildHeaders(token),
    });
  } catch {
    // Ignore network errors during logout
  }
}

export async function changeAdminPassword(
  token: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const res = await fetch('/api/auth/change-password', {
    method: 'POST',
    headers: buildHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(body.error ?? 'Não foi possível alterar a senha.');
  }
}

export async function downloadAuthenticatedBackup(token: string): Promise<void> {
  const res = await fetch('/api/export', {
    headers: buildHeaders(token),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'Não foi possível baixar o backup.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `coruja-lava-jato-backup-${formatTodayISO()}.json`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function restoreBackupPayload(
  token: string,
  backupJson: unknown
): Promise<{
  updatedAt: string;
  data: Record<string, unknown>;
  counts: {
    customers: number;
    appointments: number;
    receipts: number;
    financialEntries: number;
  };
}> {
  const res = await fetch('/api/restore', {
    method: 'POST',
    headers: buildHeaders(token, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({ backup: backupJson }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
    updatedAt?: string;
    data?: Record<string, unknown>;
    counts?: {
      customers: number;
      appointments: number;
      receipts: number;
      financialEntries: number;
    };
  };
  if (!res.ok || !body.data || !body.counts) {
    throw new Error(body.error ?? 'Não foi possível restaurar o backup.');
  }
  return {
    updatedAt: body.updatedAt ?? new Date().toISOString(),
    data: body.data,
    counts: body.counts,
  };
}

export interface ServerBackupItem {
  fileName: string;
  kind: 'daily' | 'pre-restore' | 'manual';
  sizeBytes: number;
  createdAt: string;
}

export interface ServerBackupStats {
  dbSizeBytes: number;
  backupsCount: number;
  lastBackupAt: string | null;
}

export async function fetchServerBackups(token: string): Promise<{
  stats: ServerBackupStats;
  backups: ServerBackupItem[];
}> {
  const res = await fetch('/api/admin/backups', {
    headers: buildHeaders(token),
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
    stats?: ServerBackupStats;
    backups?: ServerBackupItem[];
  };
  if (!res.ok || !body.stats) {
    throw new Error(body.error ?? 'Não foi possível consultar cópias no servidor.');
  }
  return {
    stats: body.stats,
    backups: Array.isArray(body.backups) ? body.backups : [],
  };
}

export async function createServerBackupSnapshot(token: string): Promise<{
  backup: ServerBackupItem;
  stats: ServerBackupStats;
  backups: ServerBackupItem[];
}> {
  const res = await fetch('/api/admin/backups/create', {
    method: 'POST',
    headers: buildHeaders(token),
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
    backup?: ServerBackupItem;
    stats?: ServerBackupStats;
    backups?: ServerBackupItem[];
  };
  if (!res.ok || !body.backup || !body.stats) {
    throw new Error(body.error ?? 'Não foi possível criar cópia no servidor.');
  }
  return {
    backup: body.backup,
    stats: body.stats,
    backups: Array.isArray(body.backups) ? body.backups : [],
  };
}

