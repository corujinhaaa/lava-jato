import type { Customer, SubscriptionPlan } from '../types/lavajato';

const EARTH_RADIUS_METERS = 6371000;

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Exact Haversine great-circle distance in meters between two GPS coordinates */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_METERS * c);
}

/** Converts lat/lng delta relative to a base point into approximate local meters (dx east, dy north) */
export function latLngToOffsetMeters(
  baseLat: number,
  baseLng: number,
  targetLat: number,
  targetLng: number
): { dxMeters: number; dyMeters: number } {
  const dyMeters = (targetLat - baseLat) * 111320;
  const dxMeters =
    (targetLng - baseLng) * (111320 * Math.cos(toRadians(baseLat)));
  return {
    dxMeters: Math.round(dxMeters),
    dyMeters: Math.round(dyMeters),
  };
}

/** Converts local meter offsets (dx east, dy north) back to lat/lng coordinates */
export function offsetMetersToLatLng(
  baseLat: number,
  baseLng: number,
  dxMeters: number,
  dyMeters: number
): { lat: number; lng: number } {
  const lat = baseLat + dyMeters / 111320;
  const lng = baseLng + dxMeters / (111320 * Math.cos(toRadians(baseLat)));
  return { lat, lng };
}

export function vectorDistanceMeters(dxMeters: number, dyMeters: number): number {
  return Math.round(Math.hypot(dxMeters, dyMeters));
}

export function normalizeBrazilianPhone(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && (digits.length === 11 || digits.length === 12)) {
    digits = digits.slice(1);
  }
  if (digits.startsWith('55') && digits.length >= 12) return digits;
  return `55${digits}`;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const normalized = normalizeBrazilianPhone(phone);
  const encoded = encodeURIComponent(message);
  return `https://wa.me/${normalized}?text=${encoded}`;
}

export function formatCurrencyBRL(value: number): string {
  const safeValue = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(safeValue);
}

export function formatTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateBR(dateISO: string): string {
  if (!dateISO) return '';
  const dateOnly = dateISO.trim().split('T')[0];
  if (dateOnly.includes('/')) {
    const slashParts = dateOnly.split('/');
    if (slashParts.length === 3) {
      return `${slashParts[0].padStart(2, '0')}/${slashParts[1].padStart(2, '0')}/${slashParts[2]}`;
    }
    return dateOnly;
  }
  const parts = dateOnly.split('-');
  if (parts.length !== 3) return dateISO;
  return `${parts[2].padStart(2, '0')}/${parts[1].padStart(2, '0')}/${parts[0]}`;
}

export function formatDateTimeBR(isoString: string): string {
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return isoString;
  return dt.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatPlate(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 8);
}

export function interpolateTemplate(
  template: string,
  params: {
    customer: Customer;
    plan?: SubscriptionPlan | null;
    stampsGoal: number;
    distanceMeters?: number;
    date?: string;
    time?: string;
    service?: string;
    couponCode?: string;
    partnerName?: string;
    shopName?: string;
  }
): string {
  const firstName = params.customer.name.trim().split(/\s+/)[0] || params.customer.name;
  const remaining = Math.max(0, params.stampsGoal - params.customer.stamps);

  return template
    .replaceAll('{nome}', firstName)
    .replaceAll('{nome_completo}', params.customer.name)
    .replaceAll('{veiculo}', `${params.customer.vehicleModel} (${params.customer.plate})`)
    .replaceAll('{placa}', params.customer.plate)
    .replaceAll('{selos}', String(params.customer.stamps))
    .replaceAll('{meta_selos}', String(params.stampsGoal))
    .replaceAll('{faltam}', String(remaining))
    .replaceAll('{plano}', params.plan ? params.plan.name : 'Avulso')
    .replaceAll('{distancia}', params.distanceMeters !== undefined ? `${params.distanceMeters} m` : '1000 m')
    .replaceAll('{data}', params.date ? formatDateBR(params.date) : formatDateBR(formatTodayISO()))
    .replaceAll('{horario}', params.time || '14:00')
    .replaceAll('{servico}', params.service || 'Lavagem Completa')
    .replaceAll('{cupom}', params.couponCode || 'CORUJA15')
    .replaceAll('{parceiro}', params.partnerName || 'Clube de Parceiros')
    .replaceAll('{lava_jato}', params.shopName || 'Coruja Lava Jato');
}

export function playSoftAlertChime(): void {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Audio playback may be blocked until user interaction
  }
}

export function isCooldownActive(
  lastAlertAt: string | undefined,
  cooldownMinutes: number
): boolean {
  if (!lastAlertAt) return false;
  const lastMs = new Date(lastAlertAt).getTime();
  if (Number.isNaN(lastMs)) return false;
  const elapsedMs = Date.now() - lastMs;
  return elapsedMs < cooldownMinutes * 60 * 1000;
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Deterministic human-readable code for a customer's scannable loyalty card */
export function getLoyaltyCardCode(customer: Customer): string {
  const cleanPlate = customer.plate.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 7) || 'VEIC';
  let h = 2166136261;
  for (let i = 0; i < customer.id.length; i += 1) {
    h ^= customer.id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const suffix = String((h >>> 0) % 10000).padStart(4, '0');
  const prefix = customer.planId ? 'CLU' : 'AVU';
  return `CRJ-${prefix}-${cleanPlate}-${suffix}`;
}

/** Raw payload encoded inside the real scannable QR code */
export function getLoyaltyQrPayload(customer: Customer): string {
  return `CORUJA:CARD:${customer.id}:${getLoyaltyCardCode(customer)}`;
}

/** Matches a scanned QR payload, card code, customer id, or vehicle plate to a customer */
export function findCustomerByScannedCode(
  raw: string,
  customers: Customer[]
): Customer | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.toUpperCase().startsWith('CORUJA:CARD:')) {
    const parts = trimmed.split(':');
    const idPart = parts[2];
    const codePart = parts[3];
    const byId = customers.find((c) => c.id === idPart);
    if (byId) return byId;
    if (codePart) {
      const byCode = customers.find(
        (c) => getLoyaltyCardCode(c).toUpperCase() === codePart.toUpperCase()
      );
      if (byCode) return byCode;
    }
  }

  const upper = trimmed.toUpperCase();
  const normalizedQuery = upper.replace(/[^A-Z0-9]/g, '');

  return (
    customers.find(
      (c) =>
        getLoyaltyCardCode(c).toUpperCase() === upper ||
        c.id.toUpperCase() === upper ||
        (normalizedQuery.length > 0 &&
          c.plate.replace(/[^A-Z0-9]/gi, '').toUpperCase() === normalizedQuery)
    ) ?? null
  );
}

export interface BirthdayStatusInfo {
  hasBirthDate: boolean;
  isToday: boolean;
  isThisMonth: boolean;
  daysUntil: number | null;
  dayMonthLabel: string;
}

/** Local-timezone safe birthday check (supports YYYY-MM-DD, ISO timestamps, and DD/MM/YYYY; leap-year & DST safe) */
export function getBirthdayStatus(birthDate?: string): BirthdayStatusInfo {
  const empty: BirthdayStatusInfo = {
    hasBirthDate: false,
    isToday: false,
    isThisMonth: false,
    daysUntil: null,
    dayMonthLabel: '',
  };
  if (!birthDate?.trim()) return empty;

  const dateOnly = birthDate.trim().split('T')[0];
  let month = 0;
  let day = 0;
  if (dateOnly.includes('-')) {
    const parts = dateOnly.split('-').map(Number);
    if (parts.length !== 3) return empty;
    month = parts[1];
    day = parts[2];
  } else if (dateOnly.includes('/')) {
    const parts = dateOnly.split('/').map(Number);
    if (parts.length < 2) return empty;
    day = parts[0];
    month = parts[1];
  } else {
    return empty;
  }

  if (
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return empty;
  }

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();

  const makeSafeUtc = (year: number, m: number, d: number) => {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const safeDay = m === 2 && d === 29 && !isLeap ? 28 : d;
    return Date.UTC(year, m - 1, safeDay);
  };

  const todayUtc = Date.UTC(currentYear, currentMonth - 1, currentDay);
  let nextBirthdayUtc = makeSafeUtc(currentYear, month, day);
  if (nextBirthdayUtc < todayUtc) {
    nextBirthdayUtc = makeSafeUtc(currentYear + 1, month, day);
  }
  const diffDays = Math.floor((nextBirthdayUtc - todayUtc) / 86400000);

  return {
    hasBirthDate: true,
    isToday: diffDays === 0,
    isThisMonth: month === currentMonth,
    daysUntil: diffDays,
    dayMonthLabel: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`,
  };
}

export function buildBirthdayCouponCode(customer: Customer): string {
  const platePart =
    customer.plate.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 4) || 'VIP';
  const yearSuffix = String(new Date().getFullYear()).slice(-2);
  return `NIVER-${platePart}-${yearSuffix}`;
}

export function buildBirthdayMessage(
  customer: Customer,
  shopName: string,
  couponCode: string
): string {
  const firstName = customer.name.trim().split(/\s+/)[0] || customer.name;
  return `Parabéns, ${firstName}! Feliz aniversário! Como presente do ${shopName}, você ganhou 1 Lavagem Completa Grátis para deixar seu ${customer.vehicleModel} (${customer.plate}) brilhando! Apresente o cupom ${couponCode} ou agende direto pelo aplicativo. Felicidades!`;
}


