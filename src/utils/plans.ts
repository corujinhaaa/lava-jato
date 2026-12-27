import type {
  Appointment,
  Customer,
  PlanColorKey,
  PlanTierId,
  ScreenThemeId,
  SubscriptionPlan,
} from '../types/lavajato';

export interface PlanRankInfo {
  /** 1 = highest importance (most expensive plan), 4 = avulso */
  rankOrder: number;
  rankLabel: string;
  priorityLabel: string;
  colorKey: PlanColorKey | 'slate';
  planName: string;
  priceMonthly: number;
  textClass: string;
  dotColor: string;
  surfaceTintClass: string;
  cardGradientClass: string;
  accentHex: string;
}

export interface ScreenThemePalette {
  id: ScreenThemeId;
  label: string;
  shortLabel: string;
  canvasBg: string;
  sidebarBg: string;
  sidebarBorder: string;
  sidebarText: string;
  sidebarActiveBg: string;
  sidebarActiveText: string;
  headerBg: string;
  headerBorder: string;
  primaryBtn: string;
  accentText: string;
  accentSoftBg: string;
  accentBorder: string;
  swatchHex: string;
  bannerGradient: string;
  subtitle: string;
}

const COLOR_STYLES: Record<
  PlanColorKey | 'slate',
  {
    textClass: string;
    dotColor: string;
    surfaceTintClass: string;
    cardGradientClass: string;
    accentHex: string;
  }
> = {
  gold: {
    textClass: 'text-amber-700',
    dotColor: '#d97706',
    surfaceTintClass: 'bg-amber-50/70 border-amber-300',
    cardGradientClass: 'from-neutral-950 via-stone-900 to-amber-950 border-amber-700/50',
    accentHex: '#d97706',
  },
  emerald: {
    textClass: 'text-emerald-700',
    dotColor: '#059669',
    surfaceTintClass: 'bg-emerald-50/70 border-emerald-300',
    cardGradientClass: 'from-emerald-950 via-teal-950 to-slate-950 border-emerald-700/50',
    accentHex: '#059669',
  },
  sky: {
    textClass: 'text-sky-700',
    dotColor: '#0284c7',
    surfaceTintClass: 'bg-sky-50/70 border-sky-300',
    cardGradientClass: 'from-slate-950 via-sky-950 to-blue-950 border-sky-700/50',
    accentHex: '#0284c7',
  },
  slate: {
    textClass: 'text-slate-600',
    dotColor: '#64748b',
    surfaceTintClass: 'bg-white border-slate-200',
    cardGradientClass: 'from-slate-900 via-slate-800 to-slate-950 border-slate-700',
    accentHex: '#475569',
  },
};

export function getScreenThemePalette(
  themeId: ScreenThemeId,
  plans: SubscriptionPlan[]
): ScreenThemePalette {
  const plan = plans.find((p) => p.id === themeId);
  const rank = plan ? getPlanRankOrder(plan.id, plans) : 0;

  if (themeId === 'black' || plan?.colorKey === 'gold') {
    return {
      id: themeId,
      label: plan ? `${plan.name} (Patente ${rank})` : 'Black VIP',
      shortLabel: 'Black VIP',
      canvasBg: '#faf6ee',
      sidebarBg: '#0c0b09',
      sidebarBorder: '#2c2416',
      sidebarText: '#d6cbb8',
      sidebarActiveBg: '#b45309',
      sidebarActiveText: '#ffffff',
      headerBg: 'rgba(253, 251, 246, 0.94)',
      headerBorder: '#e6dcc8',
      primaryBtn: 'bg-amber-700 hover:bg-amber-600 text-white',
      accentText: 'text-amber-800',
      accentSoftBg: 'bg-amber-50',
      accentBorder: 'border-amber-300',
      swatchHex: '#b45309',
      bannerGradient: 'from-neutral-950/95 via-stone-950/60 to-amber-950/25',
      subtitle: 'Tela exclusiva Patente 1 · Prioridade máxima na lavagem e agenda',
    };
  }

  if (themeId === 'prime' || plan?.colorKey === 'emerald') {
    return {
      id: themeId,
      label: plan ? `${plan.name} (Patente ${rank})` : 'Prime',
      shortLabel: 'Prime',
      canvasBg: '#eef8f3',
      sidebarBg: '#06261d',
      sidebarBorder: '#124234',
      sidebarText: '#cbe7dc',
      sidebarActiveBg: '#059669',
      sidebarActiveText: '#ffffff',
      headerBg: 'rgba(244, 252, 248, 0.94)',
      headerBorder: '#cce7da',
      primaryBtn: 'bg-emerald-700 hover:bg-emerald-600 text-white',
      accentText: 'text-emerald-800',
      accentSoftBg: 'bg-emerald-50',
      accentBorder: 'border-emerald-300',
      swatchHex: '#059669',
      bannerGradient: 'from-emerald-950/95 via-emerald-950/55 to-teal-900/25',
      subtitle: 'Tela exclusiva Patente 2 · Alta prioridade e selos em dobro',
    };
  }

  if (themeId === 'essencial' || plan?.colorKey === 'sky') {
    return {
      id: themeId,
      label: plan ? `${plan.name} (Patente ${rank})` : 'Essencial',
      shortLabel: 'Essencial',
      canvasBg: '#eef6ff',
      sidebarBg: '#0a223b',
      sidebarBorder: '#183c63',
      sidebarText: '#cadcf0',
      sidebarActiveBg: '#0284c7',
      sidebarActiveText: '#ffffff',
      headerBg: 'rgba(244, 249, 255, 0.94)',
      headerBorder: '#cde0f5',
      primaryBtn: 'bg-sky-600 hover:bg-sky-500 text-white',
      accentText: 'text-sky-800',
      accentSoftBg: 'bg-sky-50',
      accentBorder: 'border-sky-300',
      swatchHex: '#0284c7',
      bannerGradient: 'from-slate-950/92 via-sky-950/55 to-blue-900/20',
      subtitle: 'Tela exclusiva Patente 3 · Prioridade acima de clientes avulsos',
    };
  }

  return {
    id: 'gestao',
    label: 'Gestão Padrão',
    shortLabel: 'Padrão',
    canvasBg: '#f6f8fa',
    sidebarBg: '#020617',
    sidebarBorder: '#1e293b',
    sidebarText: '#cbd5e1',
    sidebarActiveBg: '#0284c7',
    sidebarActiveText: '#ffffff',
    headerBg: 'rgba(255, 255, 255, 0.95)',
    headerBorder: '#e2e8f0',
    primaryBtn: 'bg-sky-600 hover:bg-sky-500 text-white',
    accentText: 'text-sky-700',
    accentSoftBg: 'bg-sky-50',
    accentBorder: 'border-sky-200',
    swatchHex: '#0f172a',
    bannerGradient: 'from-slate-950/90 via-slate-950/45 to-slate-950/15',
    subtitle: 'Painel completo de operação do lava jato',
  };
}

/** Sorts plans from most expensive (Patente 1, highest priority) to least expensive */
export function sortPlansByPriority(plans: SubscriptionPlan[]): SubscriptionPlan[] {
  return [...plans].sort((a, b) => b.priceMonthly - a.priceMonthly);
}

/** Returns 1 for the most expensive plan, 2 for middle, 3 for lowest paid, 4 for Avulso */
export function getPlanRankOrder(
  planId: PlanTierId | null | undefined,
  plans: SubscriptionPlan[]
): number {
  if (!planId) return plans.length + 1;
  const sorted = sortPlansByPriority(plans);
  const idx = sorted.findIndex((p) => p.id === planId);
  return idx >= 0 ? idx + 1 : plans.length + 1;
}

export function getPlanRankInfo(
  planId: PlanTierId | null | undefined,
  plans: SubscriptionPlan[]
): PlanRankInfo {
  if (!planId) {
    const styles = COLOR_STYLES.slate;
    return {
      rankOrder: plans.length + 1,
      rankLabel: 'Sem patente',
      priorityLabel: 'Fila padrão (ordem de chegada)',
      colorKey: 'slate',
      planName: 'Avulso',
      priceMonthly: 0,
      ...styles,
    };
  }

  const sorted = sortPlansByPriority(plans);
  const idx = sorted.findIndex((p) => p.id === planId);
  const plan = idx >= 0 ? sorted[idx] : undefined;

  if (!plan) {
    const styles = COLOR_STYLES.slate;
    return {
      rankOrder: plans.length + 1,
      rankLabel: 'Sem patente',
      priorityLabel: 'Fila padrão',
      colorKey: 'slate',
      planName: 'Avulso',
      priceMonthly: 0,
      ...styles,
    };
  }

  const rankOrder = idx + 1;
  const styles = COLOR_STYLES[plan.colorKey] ?? COLOR_STYLES.sky;
  const priorityLabel =
    rankOrder === 1
      ? 'Prioridade máxima (VIP)'
      : rankOrder === 2
        ? 'Alta prioridade'
        : 'Prioridade clube';

  return {
    rankOrder,
    rankLabel: `Patente ${rankOrder} · ${plan.rankTitle}`,
    priorityLabel,
    colorKey: plan.colorKey,
    planName: plan.name,
    priceMonthly: plan.priceMonthly,
    ...styles,
  };
}

export function getAppointmentPriorityScore(
  appt: Appointment,
  customers: Customer[],
  plans: SubscriptionPlan[]
): number {
  const customer = customers.find((c) => c.id === appt.customerId);
  const effectivePlanId =
    appt.priorityPlanId !== undefined ? appt.priorityPlanId : (customer?.planId ?? null);
  const baseRank = getPlanRankOrder(effectivePlanId, plans); // 1 = most expensive
  // Manual VIP fast-track and club bookings break ties inside same tier or bump by 0.2
  const fastTrackBonus = appt.vipFastTrack ? -0.5 : 0;
  const clubBonus = appt.bookingSource === 'clube' ? -0.1 : 0;
  return baseRank + fastTrackBonus + clubBonus;
}

export function sortAppointmentsByPriority(
  appointments: Appointment[],
  customers: Customer[],
  plans: SubscriptionPlan[]
): Appointment[] {
  return [...appointments].sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;

    const scoreA = getAppointmentPriorityScore(a, customers, plans);
    const scoreB = getAppointmentPriorityScore(b, customers, plans);
    if (scoreA !== scoreB) return scoreA - scoreB;

    return a.time.localeCompare(b.time);
  });
}

export function getPlanThemeStyles(colorKey: PlanColorKey | 'slate') {
  return COLOR_STYLES[colorKey] ?? COLOR_STYLES.slate;
}

export const CLUB_SECOND_WASH_DISCOUNT_PERCENT = 50;

export interface ClubSecondWashDiscountInfo {
  eligible: boolean;
  sameDayCount: number;
  washNumber: number;
  discountPercent: number;
  originalPrice: number;
  discountAmount: number;
  finalPrice: number;
  badgeText: string;
}

/** Counts non-canceled washes already registered for a customer on a given ISO date */
export function getClubSameDayWashCount(
  customerId: string | null | undefined,
  dateISO: string,
  appointments: Appointment[],
  excludeAppointmentId?: string | null
): number {
  if (!customerId) return 0;
  return appointments.filter(
    (a) =>
      a.customerId === customerId &&
      a.date === dateISO &&
      a.status !== 'Cancelado' &&
      a.id !== excludeAppointmentId
  ).length;
}

/** Applies 50% off starting from the 2nd wash on the same day for club members */
export function getClubSecondWashDiscountInfo(input: {
  customer?: Pick<Customer, 'id' | 'planId'> | null;
  dateISO: string;
  appointments: Appointment[];
  basePrice: number;
  excludeAppointmentId?: string | null;
}): ClubSecondWashDiscountInfo {
  const originalPrice = Math.max(0, Number(input.basePrice) || 0);
  if (!input.customer || input.customer.planId === null) {
    return {
      eligible: false,
      sameDayCount: 0,
      washNumber: 1,
      discountPercent: 0,
      originalPrice,
      discountAmount: 0,
      finalPrice: originalPrice,
      badgeText: '',
    };
  }

  const sameDayCount = getClubSameDayWashCount(
    input.customer.id,
    input.dateISO,
    input.appointments,
    input.excludeAppointmentId
  );

  if (sameDayCount < 1) {
    return {
      eligible: false,
      sameDayCount: 0,
      washNumber: 1,
      discountPercent: 0,
      originalPrice,
      discountAmount: 0,
      finalPrice: originalPrice,
      badgeText: '',
    };
  }

  const discountAmount = Math.round(
    (originalPrice * CLUB_SECOND_WASH_DISCOUNT_PERCENT) / 100
  );
  const finalPrice = Math.max(0, originalPrice - discountAmount);
  const washNumber = sameDayCount + 1;

  return {
    eligible: true,
    sameDayCount,
    washNumber,
    discountPercent: CLUB_SECOND_WASH_DISCOUNT_PERCENT,
    originalPrice,
    discountAmount,
    finalPrice,
    badgeText: `${washNumber}ª lavagem no dia · 50% OFF Clube`,
  };
}

export const PLAN_SERVICE_DISCOUNT_PERCENT: Record<PlanTierId, number> = {
  black: 20,
  prime: 15,
  essencial: 5,
};

export interface PlanServiceDiscountInfo {
  eligible: boolean;
  planId: PlanTierId | null;
  percent: number;
  originalPrice: number;
  discountAmount: number;
  finalPrice: number;
  label: string;
}

/** Returns service/extra discount percentage based on customer's plan tier */
export function getPlanServiceDiscountPercent(
  planId?: PlanTierId | null
): number {
  if (!planId) return 0;
  return PLAN_SERVICE_DISCOUNT_PERCENT[planId] ?? 0;
}

/** Calculates plan member discount (Black 20%, Prime 15%, Essencial 5%) */
export function calcPlanServiceDiscount(
  basePrice: number,
  planId?: PlanTierId | null
): PlanServiceDiscountInfo {
  const originalPrice = Math.max(0, Number(basePrice) || 0);
  const percent = getPlanServiceDiscountPercent(planId);
  if (!planId || percent <= 0) {
    return {
      eligible: false,
      planId: null,
      percent: 0,
      originalPrice,
      discountAmount: 0,
      finalPrice: originalPrice,
      label: '',
    };
  }
  const discountAmount = Math.round((originalPrice * percent) / 100);
  const finalPrice = Math.max(0, originalPrice - discountAmount);
  const planName =
    planId === 'black' ? 'Black' : planId === 'prime' ? 'Prime' : 'Essencial';
  return {
    eligible: true,
    planId,
    percent,
    originalPrice,
    discountAmount,
    finalPrice,
    label: `Desconto plano ${planName} (${percent}% OFF)`,
  };
}


