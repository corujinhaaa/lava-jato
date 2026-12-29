import { useState } from 'react';
import {
  Bell,
  CalendarPlus,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Droplets,
  FileText,
  Gift,
  LocateFixed,
  MapPin,
  MessageCircle,
  Navigation,
  QrCode,
  ShieldCheck,
  Store,
} from 'lucide-react';
import { DEFAULT_SERVICE_PRICING, TIME_SLOTS } from '../data/seed';
import type {
  Appointment,
  Customer,
  CustomerRadarPosition,
  ExtraService,
  FinancialSettings,
  LoyaltySettings,
  NotificationLog,
  PartnerOffer,
  PaymentMethod,
  PlanTierId,
  ProximityConfig,
  ServicePricingConfig,
  ServiceReceipt,
  SubscriptionPlan,
} from '../types/lavajato';
import {
  buildWhatsAppUrl,
  formatCurrencyBRL,
  formatDateBR,
  formatDateTimeBR,
  formatTodayISO,
  getLoyaltyCardCode,
  getLoyaltyQrPayload,
  haversineDistanceMeters,
  vectorDistanceMeters,
} from '../utils/geo';
import {
  addMinutesToTimeSlot,
  BOOKING_ARRIVAL_TOLERANCE_MINUTES,
  buildManagementBookingWhatsAppMessage,
  calcBookingDeposit,
  getClubSecondWashDiscountInfo,
  getPlanPriceForCategory,
  getPlanPricesByCategory,
  getPlanRankInfo,
  getPlanServiceDiscountPercent,
  getScreenThemePalette,
  mapVehicleToPlanCategory,
  PLAN_CATEGORY_OPTIONS,
  sortPlansByPriority,
  type PlanPriceCategoryKey,
} from '../utils/plans';
import {
  calcVehiclePrice,
  getVehicleCategoryMeta,
  resolveCustomerVehicleCategory,
} from '../utils/vehicles';
import {
  LiveRampLineupCard,
  buildLocalQueueSnapshot,
} from './LiveRampLineupCard';
import { ScannableQrImage } from './ScannableLoyaltyCard';
import { MotosView, type MotoBookingPayload } from './MotosView';
import { UberView } from './UberView';
import { VehicleCategoriesView } from './VehicleCategoriesView';
import { ResilientImage } from './ui/ResilientImage';
import { PWAInstallButton } from './ui/PWAInstallButton';
import { PaymentMethodSelector } from './ui/PaymentMethodSelector';
import {
  WalkInServicesView,
  type WalkInOrderPayload,
} from './WalkInServicesView';

interface CustomerPortalViewProps {
  customers: Customer[];
  selectedCustomerId: string;
  onSelectCustomer: (customerId: string) => void;
  appointments: Appointment[];
  receipts: ServiceReceipt[];
  extraServices: ExtraService[];
  plans: SubscriptionPlan[];
  partners: PartnerOffer[];
  notifications: NotificationLog[];
  proximityConfig: ProximityConfig;
  radarPositions: Record<string, CustomerRadarPosition>;
  loyaltySettings: LoyaltySettings;
  financialSettings: FinancialSettings;
  servicePricing?: ServicePricingConfig;
  onBookClubAppointment: (input: {
    customerId: string;
    service: string;
    price: number;
    date: string;
    time: string;
    notes?: string;
    coveredByPlan: boolean;
    depositRequired?: boolean;
    depositPercent?: number;
    depositAmount?: number;
    remainingAmount?: number;
    depositPaid?: boolean;
    depositPaymentMethod?: PaymentMethod;
  }) => void;
  onBookMoto: (payload: MotoBookingPayload) => void;
  onCreateWalkInOrder: (payload: WalkInOrderPayload) => void;
  onOpenReceipt: (appointmentId: string) => void;
  onOpenQrCard?: (customerId: string) => void;
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: (customerId: string) => void;
  onMoveCustomerOnRadar: (
    customerId: string,
    dxMeters: number,
    dyMeters: number,
    bypassCooldown?: boolean
  ) => void;
  onUpgradePlan: (
    customerId: string,
    planId: PlanTierId,
    paymentMethod?: PaymentMethod
  ) => void;
  onRedeemPartnerCoupon: (partnerId: string) => void;
  /** True when opened from public /cliente link — hides other-customer switcher */
  isPublicCustomerMode?: boolean;
  publicAuth?: { phone: string; plate: string };
  onPublicLogout?: () => void;
}

export function CustomerPortalView({
  customers,
  selectedCustomerId,
  onSelectCustomer,
  appointments,
  receipts,
  extraServices,
  plans,
  partners,
  notifications,
  proximityConfig,
  radarPositions,
  loyaltySettings,
  financialSettings,
  servicePricing = DEFAULT_SERVICE_PRICING,
  onBookClubAppointment,
  onBookMoto,
  onCreateWalkInOrder,
  onOpenReceipt,
  onOpenQrCard,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onMoveCustomerOnRadar,
  onUpgradePlan,
  onRedeemPartnerCoupon,
  isPublicCustomerMode = false,
  publicAuth,
  onPublicLogout,
}: CustomerPortalViewProps) {
  const serviceOptions =
    servicePricing.carWashes.length > 0
      ? servicePricing.carWashes
      : DEFAULT_SERVICE_PRICING.carWashes;
  const defaultServiceOpt = serviceOptions[1] ?? serviceOptions[0];
  const today = formatTodayISO();
  const [subTab, setSubTab] = useState<
    'inicio' | 'avulso' | 'categorias' | 'uber' | 'motos' | 'agendar' | 'parceiros' | 'plano'
  >('inicio');
  const [service, setService] = useState(defaultServiceOpt.name);
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('10:00');
  const [notes, setNotes] = useState('');
  const [depositPaymentMethod, setDepositPaymentMethod] = useState<PaymentMethod>('PIX');
  const [depositConfirmed, setDepositConfirmed] = useState(false);
  const [pendingPlanId, setPendingPlanId] = useState<PlanTierId | null>(null);
  const [planPaymentMethod, setPlanPaymentMethod] = useState<PaymentMethod>('PIX');
  const [selectedPlanCategoryByCustomer, setSelectedPlanCategoryByCustomer] =
    useState<Record<string, PlanPriceCategoryKey>>({});
  const [lastBookingNotice, setLastBookingNotice] = useState<{
    service: string;
    date: string;
    time: string;
    totalPrice: number;
    depositAmount: number;
    remainingAmount: number;
    depositPaymentMethod?: PaymentMethod;
    coveredByPlan: boolean;
    whatsappUrl: string;
  } | null>(null);
  const [copiedCoupon, setCopiedCoupon] = useState<string | null>(null);
  const [gpsFeedback, setGpsFeedback] = useState<string | null>(null);

  const customer =
    customers.find((c) => c.id === selectedCustomerId) ?? customers[0] ?? null;

  if (!customer) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
        <p className="text-sm font-semibold text-slate-900">
          Nenhum cliente cadastrado ainda.
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Acesse a aba ADM para cadastrar o primeiro cliente.
        </p>
      </div>
    );
  }

  // Locate birthDate for the logged-in customer (also cross-matching normalized phone + plate)
  const normalizePhone = (p?: string) => (p ?? '').replace(/\D/g, '');
  const normalizePlate = (p?: string) => (p ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const targetPhone = normalizePhone(customer.phone);
  const targetPlate = normalizePlate(customer.plate);
  const matchedByPhoneAndPlate =
    targetPhone.length > 0 && targetPlate.length > 0
      ? customers.find(
          (c) =>
            normalizePhone(c.phone) === targetPhone &&
            normalizePlate(c.plate) === targetPlate &&
            Boolean(c.birthDate?.trim())
        )
      : undefined;
  const rawBirthDate = (customer.birthDate ?? matchedByPhoneAndPlate?.birthDate ?? '').trim();

  // Extract strictly day & month (ignoring year), immune to timezone/DST and year rollover
  const now = new Date();
  const todayDay = now.getDate();
  const todayMonth = now.getMonth() + 1;

  let birthDay: number | null = null;
  let birthMonth: number | null = null;
  if (rawBirthDate) {
    const dateOnly = rawBirthDate.split('T')[0];
    if (dateOnly.includes('-')) {
      const parts = dateOnly.split('-').map(Number);
      if (parts.length === 3 && !Number.isNaN(parts[1]) && !Number.isNaN(parts[2])) {
        birthMonth = parts[1];
        birthDay = parts[2];
      }
    } else if (dateOnly.includes('/')) {
      const parts = dateOnly.split('/').map(Number);
      if (parts.length >= 2 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
        birthDay = parts[0];
        birthMonth = parts[1];
      }
    }
  }

  let isBirthdayBannerActive = false;
  if (
    birthDay !== null &&
    birthMonth !== null &&
    birthMonth >= 1 &&
    birthMonth <= 12 &&
    birthDay >= 1 &&
    birthDay <= 31
  ) {
    const todayUtc = Date.UTC(now.getFullYear(), todayMonth - 1, todayDay);
    const makeSafeBdayUtc = (year: number, month: number, day: number) => {
      const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
      const safeDay = month === 2 && day === 29 && !isLeap ? 28 : day;
      return Date.UTC(year, month - 1, safeDay);
    };
    let lastBdayUtc = makeSafeBdayUtc(now.getFullYear(), birthMonth, birthDay);
    if (lastBdayUtc > todayUtc) {
      lastBdayUtc = makeSafeBdayUtc(now.getFullYear() - 1, birthMonth, birthDay);
    }
    const diffDays = Math.floor((todayUtc - lastBdayUtc) / 86400000);
    isBirthdayBannerActive = diffDays >= 0 && diffDays <= 7;
  }

  const rank = getPlanRankInfo(customer.planId, plans);
  const palette = getScreenThemePalette(customer.planId ?? 'gestao', plans);
  const rankedPlans = sortPlansByPriority(plans);
  const customerPlan = customer.planId
    ? plans.find((p) => p.id === customer.planId) ?? null
    : null;

  const customerNotifications = notifications.filter((n) => n.customerId === customer.id);
  const unreadNotifications = customerNotifications.filter((n) => !n.readByCustomer);
  const unreadCarReadyAlert = unreadNotifications.find((n) => n.type === 'carro_pronto') ?? null;

  const customerAppointments = appointments
    .filter((a) => a.customerId === customer.id)
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));

  const latestCustomerReceipt =
    receipts
      .filter((r) => r.customerId === customer.id)
      .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))[0] ?? null;

  const radarPos = radarPositions[customer.id];
  const distanceMeters = radarPos
    ? vectorDistanceMeters(radarPos.dxMeters, radarPos.dyMeters)
    : 1400;
  const insideRadius = distanceMeters <= proximityConfig.radiusMeters;

  const customerCategory = resolveCustomerVehicleCategory(customer);
  const customerCategoryMeta = getVehicleCategoryMeta(customerCategory);

  const selectedServiceOpt =
    serviceOptions.find((s) => s.name === service) ?? defaultServiceOpt;
  const adjustedServicePrice = calcVehiclePrice(
    selectedServiceOpt.price,
    customerCategory
  );
  const secondWashDiscount = getClubSecondWashDiscountInfo({
    customer,
    dateISO: date,
    appointments,
    basePrice: adjustedServicePrice,
  });

  const bookingFinalPrice = secondWashDiscount.eligible
    ? secondWashDiscount.finalPrice
    : adjustedServicePrice;
  const bookingCoveredByPlan = Boolean(customer.planId) && !secondWashDiscount.eligible;
  const bookingDeposit = calcBookingDeposit(bookingFinalPrice, bookingCoveredByPlan);
  const managementPhone = proximityConfig.managementPhone?.replace(/\D/g, '') || '';

  const depositMethodOptions: PaymentMethod[] = (
    ['PIX', 'Cartão de Crédito', 'Cartão de Débito', 'Dinheiro'] as PaymentMethod[]
  ).filter((m) => {
    if (m === 'PIX') return financialSettings.acceptedMethods.pix;
    if (m === 'Cartão de Crédito') return financialSettings.acceptedMethods.creditCard;
    if (m === 'Cartão de Débito') return financialSettings.acceptedMethods.debitCard;
    if (m === 'Dinheiro') return financialSettings.acceptedMethods.cash;
    return true;
  });

  const planMethodOptions: PaymentMethod[] =
    depositMethodOptions.length > 0
      ? depositMethodOptions
      : (['PIX', 'Cartão de Crédito', 'Cartão de Débito', 'Dinheiro'] as PaymentMethod[]);

  const effectiveDepositMethod: PaymentMethod = planMethodOptions.includes(
    depositPaymentMethod
  )
    ? depositPaymentMethod
    : planMethodOptions[0];

  const effectivePlanMethod: PaymentMethod = planMethodOptions.includes(
    planPaymentMethod
  )
    ? planPaymentMethod
    : planMethodOptions[0];

  const handleBookSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (bookingDeposit.required && !depositConfirmed) return;

    const finalNotesParts: string[] = [];
    if (secondWashDiscount.eligible) finalNotesParts.push(secondWashDiscount.badgeText);
    if (bookingDeposit.required) {
      finalNotesParts.push(
        `Sinal 50% pago (${formatCurrencyBRL(bookingDeposit.depositAmount)} via ${effectiveDepositMethod})`
      );
    }
    finalNotesParts.push(
      `Tolerância ${BOOKING_ARRIVAL_TOLERANCE_MINUTES} min (até ${addMinutesToTimeSlot(time, BOOKING_ARRIVAL_TOLERANCE_MINUTES)})`
    );
    if (notes.trim()) finalNotesParts.push(notes.trim());
    const finalNotes = finalNotesParts.length > 0 ? finalNotesParts.join(' · ') : undefined;

    onBookClubAppointment({
      customerId: customer.id,
      service: selectedServiceOpt.name,
      price: bookingFinalPrice,
      date,
      time,
      notes: finalNotes,
      coveredByPlan: bookingCoveredByPlan,
      depositRequired: bookingDeposit.required,
      depositPercent: bookingDeposit.required ? bookingDeposit.percent : undefined,
      depositAmount: bookingDeposit.required ? bookingDeposit.depositAmount : undefined,
      remainingAmount: bookingDeposit.required ? bookingDeposit.remainingAmount : undefined,
      depositPaid: bookingDeposit.required ? true : undefined,
      depositPaymentMethod: bookingDeposit.required ? effectiveDepositMethod : undefined,
    });

    const managementMsg = buildManagementBookingWhatsAppMessage({
      shopName: proximityConfig.shopName,
      customerName: customer.name,
      customerPhone: customer.phone,
      vehicleLabel: `${customer.vehicleModel} · ${customer.vehicleColor}`,
      plate: customer.plate,
      service: selectedServiceOpt.name,
      dateBR: formatDateBR(date),
      time,
      totalFormatted: formatCurrencyBRL(bookingFinalPrice),
      depositFormatted: bookingDeposit.required
        ? formatCurrencyBRL(bookingDeposit.depositAmount)
        : undefined,
      remainingFormatted: bookingDeposit.required
        ? formatCurrencyBRL(bookingDeposit.remainingAmount)
        : undefined,
      depositPaymentMethod: bookingDeposit.required ? effectiveDepositMethod : undefined,
      coveredByPlan: bookingCoveredByPlan,
    });

    setLastBookingNotice({
      service: selectedServiceOpt.name,
      date,
      time,
      totalPrice: bookingFinalPrice,
      depositAmount: bookingDeposit.depositAmount,
      remainingAmount: bookingDeposit.remainingAmount,
      depositPaymentMethod: bookingDeposit.required ? effectiveDepositMethod : undefined,
      coveredByPlan: bookingCoveredByPlan,
      whatsappUrl: buildWhatsAppUrl(managementPhone || customer.phone, managementMsg),
    });

    setNotes('');
    setDepositConfirmed(false);
    setSubTab('inicio');
  };

  const simulateEnterRadius = () => {
    const dist = Math.max(180, Math.round(proximityConfig.radiusMeters * 0.65));
    const angle = Math.random() * Math.PI * 2;
    onMoveCustomerOnRadar(
      customer.id,
      Math.round(Math.cos(angle) * dist),
      Math.round(Math.sin(angle) * dist),
      true
    );
  };

  const checkMyGps = () => {
    if (!navigator.geolocation) {
      setGpsFeedback('Geolocalização não suportada neste dispositivo.');
      return;
    }
    setGpsFeedback('Consultando seu GPS...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const dist = haversineDistanceMeters(
          pos.coords.latitude,
          pos.coords.longitude,
          proximityConfig.latitude,
          proximityConfig.longitude
        );
        const dy = Math.round((pos.coords.latitude - proximityConfig.latitude) * 111320);
        const dx = Math.round(
          (pos.coords.longitude - proximityConfig.longitude) *
            (111320 * Math.cos((proximityConfig.latitude * Math.PI) / 180))
        );
        setGpsFeedback(
          dist <= proximityConfig.radiusMeters
            ? `Você está a ${dist} m do ${proximityConfig.shopName} — dentro do raio de ${proximityConfig.radiusMeters} m! Notificação de lavagem enviada.`
            : `Você está a ${dist} m do ${proximityConfig.shopName} (fora do raio de ${proximityConfig.radiusMeters} m).`
        );
        onMoveCustomerOnRadar(customer.id, dx, dy, false);
      },
      (err) => {
        setGpsFeedback(`Não foi possível obter sua localização (${err.message}).`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const copyCoupon = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCoupon(code);
      window.setTimeout(() => setCopiedCoupon(null), 1800);
    } catch {
      setCopiedCoupon(null);
    }
  };

  const eligiblePartners = partners.filter((p) => {
    if (!p.active) return false;
    if (p.minRequirement === 'Assinantes') return customer.planId !== null;
    if (p.minRequirement === 'Membros 3+ selos') return customer.stamps >= 3;
    return true;
  });

  const stampsSlots = Array.from({ length: loyaltySettings.stampsGoal });

  return (
    <div className="space-y-6">
      {/* Birthday Free Wash Banner (top of Customer Portal, depends ONLY on day/month vs today + 7 days) */}
      {isBirthdayBannerActive && (
        <section
          className="rounded-2xl bg-yellow-400 text-slate-950 p-5 sm:p-7 border-2 border-yellow-500 shadow-lg flex items-center gap-4"
          role="alert"
        >
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-yellow-300 border border-yellow-500/60 flex items-center justify-center shrink-0">
            <Gift className="w-7 h-7 sm:w-8 sm:h-8 text-slate-950" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-lg sm:text-2xl font-bold leading-snug text-slate-950">
              🎉 Parabéns! Você ganhou 1 lavagem GRÁTIS de aniversário!
            </p>
          </div>
        </section>
      )}

      {/* Unread Car Ready Highlight Banner */}
      {unreadCarReadyAlert && (
        <section
          className="rounded-2xl bg-emerald-600 text-white p-5 sm:p-6 border border-emerald-500 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm"
          role="alert"
        >
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="p-2.5 rounded-xl bg-white/15 shrink-0">
              <CheckCircle2 className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-emerald-100">
                Aviso do {proximityConfig.shopName} · {formatDateTimeBR(unreadCarReadyAlert.createdAt)}
              </p>
              <h2 className="font-display text-xl font-semibold text-white mt-0.5">
                {unreadCarReadyAlert.title ?? 'Seu carro está pronto para retirada!'}
              </h2>
              <p className="text-sm text-emerald-50 mt-1 leading-relaxed">
                {unreadCarReadyAlert.message}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {latestCustomerReceipt && (
              <button
                type="button"
                onClick={() => onOpenReceipt(latestCustomerReceipt.appointmentId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-800/70 text-white text-xs font-semibold hover:bg-emerald-800 whitespace-nowrap cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                Ver recibo
              </button>
            )}
            <button
              type="button"
              onClick={() => onMarkNotificationRead(unreadCarReadyAlert.id)}
              className="px-4 py-2 rounded-lg bg-white text-emerald-800 text-xs font-semibold hover:bg-emerald-50 whitespace-nowrap cursor-pointer"
            >
              Confirmar retirada
            </button>
            <a
              href={buildWhatsAppUrl(unreadCarReadyAlert.phone, unreadCarReadyAlert.message)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-800/70 text-white text-xs font-semibold hover:bg-emerald-800 whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </a>
          </div>
        </section>
      )}

      {/* Post-Booking Notice with Direct WhatsApp to Management */}
      {lastBookingNotice && (
        <section
          className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          role="status"
        >
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Agendamento concluído · Aguardando confirmação da gestão
            </p>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {lastBookingNotice.service} · {formatDateBR(lastBookingNotice.date)} às{' '}
              {lastBookingNotice.time}
            </h2>
            <p className="text-xs text-slate-700 leading-relaxed tabular-nums">
              {lastBookingNotice.depositAmount > 0
                ? `Sinal de 50% pago: ${formatCurrencyBRL(lastBookingNotice.depositAmount)} (${lastBookingNotice.depositPaymentMethod}). Saldo restante na retirada: ${formatCurrencyBRL(lastBookingNotice.remainingAmount)}. `
                : 'Serviço coberto pelo seu plano do Clube. '}
              <strong className="text-amber-900">
                Chegue até {addMinutesToTimeSlot(lastBookingNotice.time, BOOKING_ARRIVAL_TOLERANCE_MINUTES)} ({BOOKING_ARRIVAL_TOLERANCE_MINUTES} min de tolerância)
              </strong>{' '}
              — após esse prazo, perde a vez{lastBookingNotice.depositAmount > 0 ? ' e o dinheiro dos 50%' : ''}.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={lastBookingNotice.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              Notificar WhatsApp da gestão
            </a>
            <button
              type="button"
              onClick={() => setLastBookingNotice(null)}
              className="px-3 py-2.5 rounded-lg border border-emerald-300 text-emerald-900 text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </section>
      )}

      {/* Customer Account Switcher Header */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <p className={`text-xs font-semibold flex items-center gap-1.5 ${rank.textClass}`}>
            <Crown className="w-3.5 h-3.5" />
            {rank.rankLabel} · {rank.priorityLabel}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight mt-1">
            Olá, {customer.name.split(' ')[0]}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {customer.vehicleModel} ({customerCategoryMeta.shortLabel}) ·{' '}
            <span className="font-mono font-medium text-slate-700">{customer.plate}</span> ·{' '}
            {customerPlan
              ? `Plano ${customerPlan.name} (${getPlanServiceDiscountPercent(customerPlan.id)}% OFF em serviços)`
              : 'Cliente Avulso'}{' '}
            · Distância atual: <span className="font-mono font-semibold text-slate-800 tabular-nums">{distanceMeters} m</span>
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
          {isPublicCustomerMode ? (
            onPublicLogout ? (
              <button
                type="button"
                onClick={onPublicLogout}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Sair da conta
              </button>
            ) : null
          ) : (
            <label className="text-xs text-slate-500 flex flex-col gap-1">
              <span>Visualizar conta do cliente</span>
              <select
                value={customer.id}
                onChange={(e) => onSelectCustomer(e.target.value)}
                className="min-h-[48px] sm:min-h-[40px] px-3.5 py-2.5 text-base sm:text-sm font-medium text-slate-900 border border-slate-200 rounded-xl bg-white w-full sm:min-w-[220px]"
              >
                {customers.map((c) => {
                  const r = getPlanRankInfo(c.planId, plans);
                  const unread = notifications.filter(
                    (n) => n.customerId === c.id && !n.readByCustomer
                  ).length;
                  return (
                    <option key={c.id} value={c.id}>
                      {c.name} — {r.planName}
                      {unread > 0 ? ` (${unread} nova${unread > 1 ? 's' : ''})` : ''}
                    </option>
                  );
                })}
              </select>
            </label>
          )}
        </div>
      </section>

      {/* Install App Banner on Customer Home (visible only when installable or on iOS Safari) */}
      <PWAInstallButton variant="banner" />

      {/* Customer Sub-Navigation */}
      <div className="flex items-center gap-1.5 p-1.5 bg-slate-200/70 rounded-xl overflow-x-auto w-full sm:w-fit max-w-full">
        {(
          [
            {
              id: 'inicio',
              label:
                unreadNotifications.length > 0
                  ? `Início & Avisos (${unreadNotifications.length})`
                  : 'Início & Avisos',
            },
            { id: 'avulso', label: 'Avulso & Extras' },
            { id: 'categorias', label: 'Categorias de Carros' },
            { id: 'uber', label: 'Uber' },
            { id: 'motos', label: 'Motos' },
            { id: 'agendar', label: 'Agendar lavagem' },
            { id: 'parceiros', label: 'Clube de Parceiros' },
            { id: 'plano', label: 'Meu plano' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`min-h-[44px] sm:min-h-[38px] px-4 sm:px-3.5 py-2.5 sm:py-2 text-xs sm:text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === tab.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Sub-tab 1: Home, Live Ramp Lineup, Wash Notifications Inbox & Digital Loyalty Card */}
      {subTab === 'inicio' && (
        <div className="space-y-6">
          <LiveRampLineupCard
            pollRemote={isPublicCustomerMode}
            publicAuth={publicAuth}
            snapshot={
              isPublicCustomerMode
                ? undefined
                : buildLocalQueueSnapshot({
                    date: today,
                    appointments,
                    customers,
                    plans,
                    currentCustomerId: customer.id,
                  })
            }
            variant="full"
          />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Loyalty Card + Proximity Test */}
          <div className="lg:col-span-7 space-y-6">
            {/* Digital Loyalty Card */}
            <section
              className={`rounded-2xl bg-gradient-to-br text-white p-6 sm:p-8 border ${rank.cardGradientClass}`}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-white/80 tracking-wide">
                    {proximityConfig.shopName} · {rank.rankLabel}
                  </p>
                  <h2 className="font-display text-2xl font-semibold mt-1">
                    {customer.name}
                  </h2>
                  <p className="text-xs text-slate-200 mt-1">
                    {customer.vehicleModel} · <span className="font-mono">{customer.plate}</span>
                  </p>
                  <p className="text-[11px] font-medium text-white/75 mt-1.5">
                    {rank.priorityLabel} · <span className="font-mono">{getLoyaltyCardCode(customer)}</span>
                  </p>
                </div>
                <ScannableQrImage
                  value={getLoyaltyQrPayload(customer)}
                  size={200}
                  className="w-20 h-20 rounded-xl bg-white p-1.5 shrink-0"
                  alt={`QR Code escaneável de ${customer.name}`}
                />
              </div>

              <div className="my-7 grid grid-cols-5 gap-3 sm:gap-4">
                {stampsSlots.map((_, idx) => {
                  const filled = idx < customer.stamps;
                  const isRewardSlot = idx === stampsSlots.length - 1;
                  return (
                    <div
                      key={idx}
                      className={`aspect-square rounded-xl flex flex-col items-center justify-center border ${
                        filled
                          ? 'bg-white/25 border-white/60 text-white'
                          : isRewardSlot
                            ? 'bg-white/10 border-white/40 text-white/80 border-dashed'
                            : 'bg-white/5 border-white/15 text-white/45'
                      }`}
                    >
                      {isRewardSlot ? (
                        <Gift className="w-5 h-5" />
                      ) : (
                        <Droplets className={`w-5 h-5 ${filled ? 'fill-white/30' : ''}`} />
                      )}
                      <span className="font-mono text-[10px] mt-1 tabular-nums">{idx + 1}</span>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-white/85 border-t border-white/15 pt-4">
                <span>
                  Prêmio: <strong className="text-white">{loyaltySettings.rewardLabel}</strong>
                </span>
                <div className="flex items-center gap-3">
                  <span className="font-mono tabular-nums">
                    {customer.stamps}/{loyaltySettings.stampsGoal} selos
                  </span>
                  {onOpenQrCard && (
                    <button
                      type="button"
                      onClick={() => onOpenQrCard(customer.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-slate-900 font-semibold text-[11px] hover:bg-slate-100 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      Abrir cartão QR
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Proximity Radar Card for the Customer */}
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
                    <MapPin className={`w-4 h-4 ${palette.accentText}`} />
                    Alerta de proximidade ({proximityConfig.radiusMeters} m)
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Quando você entra no raio de {proximityConfig.radiusMeters} m do {proximityConfig.shopName}, recebe automaticamente uma notificação de lavagem aqui e no WhatsApp.
                  </p>
                </div>
                <span
                  className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${
                    insideRadius ? 'text-emerald-700' : 'text-slate-700'
                  }`}
                >
                  {distanceMeters} m
                </span>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={simulateEnterRadius}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold cursor-pointer ${palette.primaryBtn}`}
                >
                  <Navigation className="w-3.5 h-3.5" />
                  Simular passagem no raio ({proximityConfig.radiusMeters} m)
                </button>
                <button
                  type="button"
                  onClick={checkMyGps}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <LocateFixed className="w-3.5 h-3.5" />
                  Verificar com meu GPS
                </button>
              </div>

              {gpsFeedback && (
                <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 leading-relaxed">
                  {gpsFeedback}
                </p>
              )}
            </section>
          </div>

          {/* Right Column: Customer Wash Notifications Inbox & Upcoming Bookings */}
          <div className="lg:col-span-5 space-y-6">
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <Bell className={`w-4 h-4 ${palette.accentText}`} />
                  Notificações de lavagem
                </h2>
                {unreadNotifications.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onMarkAllNotificationsRead(customer.id)}
                    className={`text-xs font-semibold hover:underline cursor-pointer ${palette.accentText}`}
                  >
                    Marcar lidas
                  </button>
                )}
              </div>

              {customerNotifications.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  Nenhuma notificação ainda. Ao entrar no raio de {proximityConfig.radiusMeters} m do radar, seu aviso de lavagem aparecerá aqui automaticamente.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto pr-1">
                  {customerNotifications.map((notif) => {
                    const isUnread = !notif.readByCustomer;
                    return (
                      <article
                        key={notif.id}
                        className={`py-3.5 first:pt-0 last:pb-0 space-y-2 ${
                          isUnread ? 'bg-sky-50/40 -mx-3 px-3 rounded-lg' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-slate-900">
                            {notif.title ??
                              (notif.type === 'proximidade'
                                ? `Você está perto (${notif.distanceMeters ?? proximityConfig.radiusMeters} m) — Lavagem disponível!`
                                : notif.type === 'carro_pronto'
                                  ? 'Seu carro está pronto!'
                                  : notif.type === 'fidelidade'
                                    ? 'Atualização do cartão fidelidade'
                                    : notif.type === 'parceiro'
                                      ? 'Benefício do Clube de Parceiros'
                                      : 'Aviso do Coruja Lava Jato')}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                            {formatDateTimeBR(notif.createdAt)}
                          </span>
                        </div>

                        <p className="text-xs text-slate-700 leading-relaxed">{notif.message}</p>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {notif.type === 'proximidade' && (
                            <button
                              type="button"
                              onClick={() => {
                                onMarkNotificationRead(notif.id);
                                setSubTab('agendar');
                              }}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer ${palette.primaryBtn}`}
                            >
                              <CalendarPlus className="w-3 h-3" />
                              Agendar lavagem agora
                            </button>
                          )}
                          <a
                            href={buildWhatsAppUrl(notif.phone, notif.message)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100"
                          >
                            <MessageCircle className="w-3 h-3" />
                            WhatsApp
                          </a>
                          {isUnread && (
                            <button
                              type="button"
                              onClick={() => onMarkNotificationRead(notif.id)}
                              className="text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                            >
                              Marcar lida
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Customer Appointments */}
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Meus agendamentos
                </h2>
                <button
                  type="button"
                  onClick={() => setSubTab('agendar')}
                  className={`text-xs font-semibold hover:underline cursor-pointer ${palette.accentText}`}
                >
                  Novo horário
                </button>
              </div>
              {customerAppointments.length === 0 ? (
                <p className="text-xs text-slate-500 py-3">
                  Você ainda não possui agendamentos.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {customerAppointments.slice(0, 5).map((a) => {
                    const apptReceipt = receipts.find((r) => r.appointmentId === a.id);
                    return (
                      <li key={a.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 truncate">{a.service}</p>
                          <p className="text-slate-500 tabular-nums mt-0.5">
                            {formatDateBR(a.date)} às {a.time} · {a.status}
                            {a.depositPaid && a.depositAmount
                              ? ` · Sinal 50% pago (${formatCurrencyBRL(a.depositAmount)})`
                              : ''}
                            {a.managementConfirmed ? ' · Confirmado pela gestão' : ''}
                            {apptReceipt ? ` · ${apptReceipt.receiptNumber}` : ''}
                          </p>
                          {a.noShowForfeited ? (
                            <p className="text-[11px] font-semibold text-rose-700 mt-0.5">
                              Perdeu a vez (tolerância de {a.arrivalToleranceMinutes ?? BOOKING_ARRIVAL_TOLERANCE_MINUTES} min encerrada)
                              {a.depositForfeited && a.depositAmount
                                ? ` · Sinal 50% (${formatCurrencyBRL(a.depositAmount)}) retido`
                                : ''}
                            </p>
                          ) : a.status === 'Pendente' || a.status === 'Confirmado' ? (
                            <p className="text-[11px] font-medium text-amber-800 mt-0.5 tabular-nums">
                              Chegue até {a.arrivalDeadlineTime ?? addMinutesToTimeSlot(a.time, BOOKING_ARRIVAL_TOLERANCE_MINUTES)} ({a.arrivalToleranceMinutes ?? BOOKING_ARRIVAL_TOLERANCE_MINUTES} min de tolerância — após isso perde a vez{a.depositPaid ? ' e os 50%' : ''})
                            </p>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-semibold text-slate-700">
                            {a.coveredByPlan ? 'Plano' : formatCurrencyBRL(a.price)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onOpenReceipt(a.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                              apptReceipt || a.status === 'Concluído'
                                ? 'border-slate-300 bg-slate-50 text-slate-900 hover:bg-slate-100'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <FileText className="w-3 h-3" />
                            Recibo
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
          </div>
        </div>
      )}

      {/* Sub-tab 2: Club Booking Form */}
      {subTab === 'agendar' && (
        <section className="max-w-2xl bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
          <div>
            <p className={`text-xs font-semibold ${rank.textClass}`}>
              Agendamento pelo Clube · {rank.rankLabel}
            </p>
            <h2 className="font-display text-xl font-semibold text-slate-900 mt-1">
              Reservar minha lavagem
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Seu plano garante automaticamente sua posição prioritária na fila do {proximityConfig.shopName}. Todos os planos têm duração de 30 dias e as lavagens não se acumulam de um dia para o outro.
            </p>
          </div>

          <form onSubmit={handleBookSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Escolha o serviço
              </label>
              <select
                value={service}
                onChange={(e) => setService(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {serviceOptions.map((opt) => (
                  <option key={opt.id} value={opt.name}>
                    {opt.name} —{' '}
                    {customer.planId
                      ? 'Coberto / desconto do clube'
                      : `${formatCurrencyBRL(calcVehiclePrice(opt.price, customerCategory))} (${customerCategoryMeta.shortLabel})`}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Data
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Horário preferido
                </label>
                <select
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white font-mono tabular-nums"
                >
                  {TIME_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Observações para a equipe
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: cuidado extra nas rodas, sem perfume..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-none"
              />
            </div>

            {secondWashDiscount.eligible && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-900 leading-relaxed">
                <strong>{secondWashDiscount.badgeText}:</strong> você já possui uma lavagem agendada nesta data. Sua{' '}
                {secondWashDiscount.washNumber}ª lavagem no mesmo dia sai por{' '}
                <strong>{formatCurrencyBRL(secondWashDiscount.finalPrice)}</strong> (de{' '}
                <span className="line-through">{formatCurrencyBRL(secondWashDiscount.originalPrice)}</span>).
              </div>
            )}

            {bookingDeposit.required ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    Agendamento somente mediante pagamento de 50%
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Sem efetuar o pagamento dos 50%, o agendamento não será efetuado.
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                  <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                    <p className="text-[11px] text-slate-500">Valor total</p>
                    <p className="font-mono text-sm font-semibold text-slate-900">
                      {formatCurrencyBRL(bookingDeposit.totalPrice)}
                    </p>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                    <p className="text-[11px] text-emerald-800">Sinal agora (50%)</p>
                    <p className="font-mono text-sm font-semibold text-emerald-900">
                      {formatCurrencyBRL(bookingDeposit.depositAmount)}
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                    <p className="text-[11px] text-slate-500">Na retirada (50%)</p>
                    <p className="font-mono text-sm font-semibold text-slate-900">
                      {formatCurrencyBRL(bookingDeposit.remainingAmount)}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-amber-950 leading-relaxed tabular-nums">
                  <strong>Regra de tolerância ({BOOKING_ARRIVAL_TOLERANCE_MINUTES} minutos):</strong>{' '}
                  após o horário agendado (<strong>{time}</strong>), você tem até{' '}
                  <strong>{addMinutesToTimeSlot(time, BOOKING_ARRIVAL_TOLERANCE_MINUTES)}</strong>{' '}
                  para chegar. Caso não compareça, <strong>perderá a vez e o dinheiro dos 50%</strong>.
                </div>

                <PaymentMethodSelector
                  value={effectiveDepositMethod}
                  onChange={setDepositPaymentMethod}
                  options={planMethodOptions}
                  label="Escolha como pagar o sinal (50%)"
                  financialSettings={financialSettings}
                />

                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={depositConfirmed}
                    onChange={(e) => setDepositConfirmed(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-emerald-600 rounded shrink-0"
                  />
                  <span>
                    Confirmo o pagamento de 50% (
                    <strong className="font-mono">
                      {formatCurrencyBRL(bookingDeposit.depositAmount)}
                    </strong>
                    ) via {effectiveDepositMethod} e estou ciente da tolerância de{' '}
                    <strong>{BOOKING_ARRIVAL_TOLERANCE_MINUTES} minutos</strong> (após{' '}
                    <strong className="font-mono">{addMinutesToTimeSlot(time, BOOKING_ARRIVAL_TOLERANCE_MINUTES)}</strong>
                    , perco a vez e o valor dos 50%).
                  </span>
                </label>
              </div>
            ) : (
              <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-950 leading-relaxed tabular-nums">
                <strong>Tolerância de {BOOKING_ARRIVAL_TOLERANCE_MINUTES} minutos:</strong>{' '}
                após o horário agendado (<strong>{time}</strong>), chegue até{' '}
                <strong>{addMinutesToTimeSlot(time, BOOKING_ARRIVAL_TOLERANCE_MINUTES)}</strong>{' '}
                para não perder a vez.
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <p className="text-xs text-slate-500">
                Valor ({customerCategoryMeta.shortLabel}):{' '}
                {secondWashDiscount.eligible ? (
                  <>
                    <span className="line-through mr-1.5">
                      {formatCurrencyBRL(secondWashDiscount.originalPrice)}
                    </span>
                    <strong className="text-emerald-700">
                      {formatCurrencyBRL(secondWashDiscount.finalPrice)} (50% OFF)
                    </strong>
                  </>
                ) : (
                  <strong className="text-slate-900">
                    {bookingCoveredByPlan
                      ? 'Incluso no plano'
                      : formatCurrencyBRL(bookingFinalPrice)}
                  </strong>
                )}
              </p>
              <button
                type="submit"
                disabled={bookingDeposit.required && !depositConfirmed}
                className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50 cursor-pointer ${palette.primaryBtn}`}
              >
                <CheckCircle2 className="w-4 h-4" />
                {bookingDeposit.required
                  ? `Pagar sinal (${formatCurrencyBRL(bookingDeposit.depositAmount)}) e agendar`
                  : 'Concluir agendamento'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Sub-tab 3: Partner Club for Customer */}
      {subTab === 'parceiros' && (
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900 flex items-center gap-2">
              <Store className={`w-5 h-5 ${palette.accentText}`} />
              Benefícios disponíveis para você
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Mostre o cupom no balcão do estabelecimento parceiro enquanto seu carro lava.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {eligiblePartners.map((p) => (
              <article
                key={p.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
              >
                {p.imageUrl ? (
                  <div className="aspect-[4/3] w-full bg-slate-100 overflow-hidden">
                    <ResilientImage
                      src={p.imageUrl}
                      alt={p.name}
                      className="w-full h-full object-cover"
                      fallbackTitle={p.name}
                      fallbackSubtitle={p.category}
                    />
                  </div>
                ) : (
                  <div className="aspect-[4/3] w-full bg-slate-900 p-6 flex flex-col justify-between text-white">
                    <span className="text-xs text-sky-300">{p.category} · {p.distanceLabel}</span>
                    <p className="font-display text-xl font-semibold">{p.name}</p>
                  </div>
                )}
                <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-xs text-slate-500">{p.category} · {p.distanceLabel}</p>
                    <h3 className="font-display text-lg font-semibold text-slate-900 mt-0.5">{p.name}</h3>
                    <p className={`text-sm font-semibold mt-1.5 ${palette.accentText}`}>{p.benefitTitle}</p>
                    <p className="text-xs text-slate-500 mt-1">{p.description}</p>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => copyCoupon(p.couponCode)}
                      className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-slate-900 cursor-pointer"
                    >
                      {copiedCoupon === p.couponCode ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-slate-400" />
                      )}
                      {p.couponCode}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRedeemPartnerCoupon(p.id)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Usar cupom
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Sub-tab 4: Customer Plan & Upgrade */}
      {subTab === 'plano' && (() => {
        const defaultCatKey = mapVehicleToPlanCategory(customerCategory);
        const activePlanCategory =
          selectedPlanCategoryByCustomer[customer.id] ?? defaultCatKey;
        const setActivePlanCategory = (key: PlanPriceCategoryKey) =>
          setSelectedPlanCategoryByCustomer((prev) => ({
            ...prev,
            [customer.id]: key,
          }));
        const activePlanCatMeta =
          PLAN_CATEGORY_OPTIONS.find((o) => o.key === activePlanCategory) ??
          PLAN_CATEGORY_OPTIONS[0];
        return (
          <section className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-900">
                  Planos do clube
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Preços separados para <strong>Hatch</strong>, <strong>SUV</strong> e <strong>Picape</strong>. Seu veículo está identificado como{' '}
                  <strong className="text-slate-800">{customerCategoryMeta.shortLabel}</strong>.
                </p>
              </div>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-full sm:w-auto">
                {PLAN_CATEGORY_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setActivePlanCategory(opt.key)}
                    className={`flex-1 sm:flex-none px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      activePlanCategory === opt.key
                        ? 'bg-slate-900 text-white shadow-sm'
                        : 'text-slate-700 hover:text-slate-900'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {rankedPlans.map((p) => {
                const isCurrent = customer.planId === p.id;
                const pRank = getPlanRankInfo(p.id, plans);
                const catPrices = getPlanPricesByCategory(p);
                const displayPrice = catPrices[activePlanCategory];
                return (
                  <article
                    key={p.id}
                    className={`rounded-2xl bg-gradient-to-br text-white p-6 flex flex-col justify-between border ${pRank.cardGradientClass}`}
                  >
                    <div>
                      <p className="text-xs font-semibold text-white/80">
                        {pRank.priorityLabel}
                      </p>
                      <h3 className="font-display text-2xl font-semibold mt-1">{p.name}</h3>
                      <p className="font-display text-3xl font-semibold tabular-nums mt-4">
                        {formatCurrencyBRL(displayPrice)}
                        <span className="text-xs font-normal text-white/75">
                          {' '}
                          / {activePlanCatMeta.shortLabel} · {p.durationDays ?? 30} dias
                        </span>
                      </p>

                      <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl bg-black/25 p-1.5 text-center border border-white/10">
                        {PLAN_CATEGORY_OPTIONS.map((opt) => {
                          const active = activePlanCategory === opt.key;
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => setActivePlanCategory(opt.key)}
                              className={`rounded-lg py-1.5 px-1 transition-colors cursor-pointer ${
                                active ? 'bg-white text-slate-900' : 'text-white/80 hover:bg-white/10'
                              }`}
                            >
                              <p className={`text-[10px] font-medium ${active ? 'text-slate-600' : 'text-white/65'}`}>
                                {opt.shortLabel}
                              </p>
                              <p className="font-mono text-[11px] font-semibold tabular-nums">
                                {formatCurrencyBRL(catPrices[opt.key])}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      <p className="text-xs font-medium text-white/85 mt-3">
                        {p.nonCumulativeRule ?? 'Duração de 30 dias · Lavagens não acumulam de um dia para o outro'} · 2ª lavagem no mesmo dia: 50% OFF
                      </p>
                      <p className="text-xs font-semibold text-white mt-1.5">
                        +{getPlanServiceDiscountPercent(p.id)}% de desconto em serviços e extras
                      </p>
                      <ul className="mt-5 pt-5 border-t border-white/15 space-y-2.5 text-sm text-white/90">
                        {p.features.map((f) => (
                          <li key={f} className="flex items-start gap-2">
                            <Check className="w-4 h-4 shrink-0 mt-0.5 text-white/80" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <button
                      type="button"
                      disabled={isCurrent}
                      onClick={() => setPendingPlanId(p.id)}
                      className="mt-6 w-full py-2.5 px-4 rounded-lg bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 disabled:bg-white/20 disabled:text-white cursor-pointer"
                    >
                      {isCurrent ? 'Plano atual ativo' : `Escolher ${p.name}`}
                    </button>
                  </article>
                );
              })}
            </div>

            {pendingPlanId && customer.planId !== pendingPlanId && (() => {
              const targetPlan = plans.find((item) => item.id === pendingPlanId);
              if (!targetPlan) return null;
              const targetPrice = getPlanPriceForCategory(targetPlan, defaultCatKey);
              return (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h3 className="font-display text-lg font-semibold text-slate-900">
                        Confirmar assinatura: {targetPlan.name} ({customerCategoryMeta.shortLabel})
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Valor mensal para seu veículo:{' '}
                        <strong className="text-slate-900 font-mono">
                          {formatCurrencyBRL(targetPrice)}
                        </strong>{' '}
                        / {targetPlan.durationDays ?? 30} dias. Escolha como deseja efetuar o pagamento.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingPlanId(null)}
                      className="self-start sm:self-center px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>

                  <PaymentMethodSelector
                    value={effectivePlanMethod}
                    onChange={setPlanPaymentMethod}
                    options={planMethodOptions}
                    label="Forma de pagamento do plano"
                    financialSettings={financialSettings}
                  />

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onUpgradePlan(customer.id, targetPlan.id, effectivePlanMethod);
                        setPendingPlanId(null);
                      }}
                      className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer ${palette.primaryBtn}`}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Confirmar {targetPlan.name} ({effectivePlanMethod})
                    </button>
                  </div>
                </div>
              );
            })()}
          </section>
        );
      })()}
      {/* Sub-tab: Walk-in Washes & Extra Services */}
      {subTab === 'avulso' && (
        <WalkInServicesView
          mode="cliente"
          customers={customers}
          appointments={appointments}
          lockedCustomerId={customer.id}
          extraServices={extraServices}
          proximityConfig={proximityConfig}
          financialSettings={financialSettings}
          servicePricing={servicePricing}
          themePalette={palette}
          onCreateWalkInOrder={onCreateWalkInOrder}
          onOpenQrCard={onOpenQrCard}
          onNavigateToPlans={() => setSubTab('plano')}
        />
      )}

      {/* Sub-tab: Separated Car Categories */}
      {subTab === 'categorias' && (
        <VehicleCategoriesView
          mode="cliente"
          customers={customers}
          extraServices={extraServices}
          servicePricing={servicePricing}
          themePalette={palette}
          onOpenWalkIn={() => setSubTab('avulso')}
          onOpenUber={() => setSubTab('uber')}
        />
      )}

      {/* Sub-tab: Uber Categories */}
      {subTab === 'uber' && (
        <UberView
          mode="cliente"
          customers={customers}
          lockedCustomerId={customer.id}
          appointments={appointments}
          extraServices={extraServices}
          proximityConfig={proximityConfig}
          financialSettings={financialSettings}
          servicePricing={servicePricing}
          themePalette={palette}
          onCreateWalkInOrder={onCreateWalkInOrder}
          onOpenReceipt={onOpenReceipt}
          onOpenQrCard={onOpenQrCard}
          onOpenCategories={() => setSubTab('categorias')}
        />
      )}

      {/* Sub-tab: Motos (3 wash types + 50% deposit) */}
      {subTab === 'motos' && (
        <MotosView
          mode="cliente"
          customers={customers}
          lockedCustomerId={customer.id}
          appointments={appointments}
          proximityConfig={proximityConfig}
          financialSettings={financialSettings}
          servicePricing={servicePricing}
          themePalette={palette}
          onBookMoto={onBookMoto}
          onOpenReceipt={onOpenReceipt}
        />
      )}
    </div>
  );
}
