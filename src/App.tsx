/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import {
  Award,
  Bike,
  CalendarDays,
  CalendarPlus,
  Car,
  CreditCard,
  Database,
  FileText,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  MessageCircle,
  Package,
  QrCode,
  Radar,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserCircle2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AdminAuthGate } from './components/AdminAuthGate';
import { AppointmentsView } from './components/AppointmentsView';
import { BackupSecurityModal } from './components/BackupSecurityModal';
import {
  CustomerPortalAuthGate,
  type PublicCustomerSession,
} from './components/CustomerPortalAuthGate';
import { CustomerPortalView } from './components/CustomerPortalView';
import { CustomersView } from './components/CustomersView';
import { DashboardView } from './components/DashboardView';
import { FinanceView } from './components/FinanceView';
import { InventoryView } from './components/InventoryView';
import { LoyaltyPartnersView } from './components/LoyaltyPartnersView';
import { PlansView } from './components/PlansView';
import { ProximityWhatsAppView } from './components/ProximityWhatsAppView';
import { LoyaltyScannerModal } from './components/LoyaltyScannerModal';
import { ReceiptModal } from './components/ReceiptModal';
import { PrintableLoyaltyCardModal } from './components/ScannableLoyaltyCard';
import { ShareAppModal } from './components/ShareAppModal';
import { AnimatedOwlLogo } from './components/ui/AnimatedOwlLogo';
import { OfflineIndicator } from './components/ui/OfflineIndicator';
import { PWAInstallButton } from './components/ui/PWAInstallButton';
import {
  MercadoPagoPixModal,
  type ActiveMercadoPagoPix,
} from './components/MercadoPagoPixModal';
import { MotosView, type MotoBookingPayload } from './components/MotosView';
import { UberView } from './components/UberView';
import { VehicleCategoriesView } from './components/VehicleCategoriesView';
import {
  WalkInServicesView,
  type WalkInOrderPayload,
} from './components/WalkInServicesView';
import type { PricingEditorTab } from './components/ServicePricingEditor';
import {
  createSeedData,
  DEFAULT_SERVICE_PRICING,
  getDefaultBreakdownForService,
} from './data/seed';
import type {
  AppData,
  Appointment,
  AppointmentStatus,
  AppViewMode,
  Customer,
  ExtraService,
  FinancialEntry,
  FinancialSettings,
  InventoryItem,
  InventoryMovement,
  InventoryMovementType,
  LoyaltySettings,
  NavSection,
  NotificationLog,
  NotificationType,
  PartnerOffer,
  PaymentMethod,
  PlanTierId,
  ProximityConfig,
  ScreenThemeId,
  ServicePricingConfig,
  ServiceReceipt,
  SubscriptionPlan,
  UberPartnerGroup,
} from './types/lavajato';
import {
  buildBirthdayCouponCode,
  buildBirthdayMessage,
  buildWhatsAppUrl,
  formatCurrencyBRL,
  formatDateBR,
  formatTodayISO,
  interpolateTemplate,
  isCooldownActive,
  makeId,
  playSoftAlertChime,
  vectorDistanceMeters,
} from './utils/geo';
import {
  addMinutesToTimeSlot,
  BOOKING_ARRIVAL_TOLERANCE_MINUTES,
  buildCustomerConfirmedWhatsAppMessage,
  buildManagementBookingWhatsAppMessage,
  buildNoShowForfeitedWhatsAppMessage,
  calcBookingDeposit,
  DEFAULT_PLAN_CATEGORY_PRICES,
  getPlanPriceForCategory,
  getPlanRankInfo,
  getScreenThemePalette,
  sortPlansByPriority,
} from './utils/plans';
import {
  inferVehicleCategory,
  resolveCustomerVehicleCategory,
} from './utils/vehicles';

import {
  fetchAdminAuthStatus,
  logoutAdminSession,
} from './utils/adminAuth';
import {
  computeSyncOps,
  loadPendingSyncQueue,
  mergeSyncOps,
  savePendingSyncQueue,
  type SyncOp,
} from './utils/syncQueue';

const STORAGE_KEY = 'brilho_urbano_lavajato_v2';

function detectInitialAppMode(): AppViewMode {
  if (typeof window === 'undefined') return 'adm';
  const path = window.location.pathname.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  if (path.startsWith('/cliente') || params.get('modo') === 'cliente') {
    return 'cliente';
  }
  return 'adm';
}

interface ToastItem {
  id: string;
  title: string;
  message: string;
  whatsappUrl?: string;
  viewCustomerId?: string;
  receiptAppointmentId?: string;
  qrCardCustomerId?: string;
}

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Visão geral', shortLabel: 'Início', icon: LayoutDashboard },
  { id: 'agendamentos', label: 'Agendamentos', shortLabel: 'Agenda', icon: CalendarDays },
  { id: 'avulso', label: 'Avulso & Extras', shortLabel: 'Avulso', icon: Sparkles },
  { id: 'categorias', label: 'Categorias de Carros', shortLabel: 'Carros', icon: LayoutGrid },
  { id: 'uber', label: 'Uber', shortLabel: 'Uber', icon: Car },
  { id: 'motos', label: 'Motos', shortLabel: 'Motos', icon: Bike },
  { id: 'clientes', label: 'Clientes', shortLabel: 'Clientes', icon: Users },
  { id: 'fidelidade', label: 'Fidelidade & Parceiros', shortLabel: 'Clube', icon: Award },
  { id: 'planos', label: 'Planos', shortLabel: 'Planos', icon: CreditCard },
  { id: 'financeiro', label: 'Financeiro', shortLabel: 'Caixa', icon: Wallet },
  { id: 'estoque', label: 'Estoque', shortLabel: 'Estoque', icon: Package },
  { id: 'proximidade', label: 'Radar 1000 m', shortLabel: 'Radar', icon: Radar },
];

/** Fixed 4-button bottom navigation bar displayed for the Owner (ADM) on mobile */
const MOBILE_BOTTOM_NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Início', icon: LayoutDashboard },
  { id: 'clientes', label: 'Clientes', icon: Users },
  { id: 'avulso', label: 'Lançar Lavagem', icon: Sparkles },
  { id: 'agendamentos', label: 'Agendamentos', icon: CalendarDays },
];

/** Normalizes older cached payloads so newly added rank/color/notification fields always exist */
function hydrateAppData(raw: Partial<AppData> | null | undefined): AppData {
  const seed = createSeedData();
  if (!raw || !Array.isArray(raw.customers) || !Array.isArray(raw.plans)) {
    return seed;
  }

  const mergedPlans: SubscriptionPlan[] = raw.plans.map((p) => {
    const seedPlan = seed.plans.find((sp) => sp.id === p.id);
    const isLegacyPricing = !p.pricesByCategory;
    const isLegacyPrimeName = p.id === 'prime' && p.name.toLowerCase() === 'prime';
    const isLegacyBlackName = p.id === 'black' && p.name.toLowerCase() === 'black ilimitado';
    const defaultPrices = DEFAULT_PLAN_CATEGORY_PRICES[p.id] ?? {
      hatch: p.priceMonthly,
      suv: p.priceMonthly,
      picape: p.priceMonthly,
    };
    const nextPrices = isLegacyPricing ? defaultPrices : p.pricesByCategory!;
    return {
      ...(seedPlan ?? seed.plans[0]),
      ...p,
      name: isLegacyPrimeName ? 'Esmeralda' : isLegacyBlackName ? 'Black' : p.name,
      rankTitle:
        isLegacyPrimeName
          ? 'Esmeralda'
          : isLegacyBlackName
            ? 'Black'
            : p.rankTitle ?? seedPlan?.rankTitle ?? p.name,
      priceMonthly: isLegacyPricing ? defaultPrices.hatch : p.priceMonthly,
      pricesByCategory: nextPrices,
      colorKey: p.colorKey ?? seedPlan?.colorKey ?? 'sky',
      priorityDescription: p.priorityDescription ?? seedPlan?.priorityDescription ?? '',
      durationDays: p.durationDays ?? seedPlan?.durationDays ?? 30,
      nonCumulativeRule:
        p.nonCumulativeRule ??
        seedPlan?.nonCumulativeRule ??
        'Duração de 30 dias · Lavagens não acumulam de um dia para o outro',
    };
  });

  const mergedAppointments: Appointment[] = (raw.appointments ?? seed.appointments).map((a) => ({
    ...a,
    bookingSource: a.bookingSource ?? 'clube',
    priorityPlanId: a.priorityPlanId !== undefined ? a.priorityPlanId : undefined,
  }));

  const rawConfig = raw.proximityConfig ?? seed.proximityConfig;
  const migratedConfig: ProximityConfig = {
    ...seed.proximityConfig,
    ...rawConfig,
    shopName:
      !rawConfig.shopName || rawConfig.shopName.toLowerCase().includes('brilho urbano')
        ? 'Coruja Lava Jato'
        : rawConfig.shopName,
    razaoSocial:
      rawConfig.razaoSocial ??
      seed.proximityConfig.razaoSocial ??
      'Coruja Lava Jato & Estética Automotiva LTDA',
    cnpj: rawConfig.cnpj ?? seed.proximityConfig.cnpj ?? '00.000.000/0001-00',
    managementPhone:
      rawConfig.managementPhone ?? seed.proximityConfig.managementPhone ?? '11999990000',
  };

  const migratedCustomers: Customer[] = raw.customers.map((c) => {
    const seedCust = seed.customers.find((sc) => sc.id === c.id);
    return {
      ...c,
      vehicleCategory: c.vehicleCategory ?? inferVehicleCategory(c.vehicleModel),
      birthDate: c.birthDate ?? seedCust?.birthDate,
    };
  });

  const mergedTemplates = (() => {
    const existing = Array.isArray(raw.templates) && raw.templates.length > 0 ? raw.templates : seed.templates;
    const existingIds = new Set(existing.map((t) => t.id));
    const missing = seed.templates.filter((t) => !existingIds.has(t.id));
    return [...existing, ...missing];
  })();

  return {
    ...seed,
    ...raw,
    customers: migratedCustomers,
    proximityConfig: migratedConfig,
    plans: mergedPlans,
    templates: mergedTemplates,
    appointments: mergedAppointments,
    receipts: Array.isArray(raw.receipts) ? raw.receipts : seed.receipts,
    extraServices: (() => {
      if (!Array.isArray(raw.extraServices) || raw.extraServices.length === 0) {
        return seed.extraServices;
      }
      const existingIds = new Set(raw.extraServices.map((e) => e.id));
      const missingDefaults = seed.extraServices.filter(
        (def) => !existingIds.has(def.id)
      );
      return [...missingDefaults, ...raw.extraServices];
    })(),
    financialEntries: Array.isArray(raw.financialEntries)
      ? raw.financialEntries
      : seed.financialEntries,
    financialSettings: {
      ...seed.financialSettings,
      ...(raw.financialSettings ?? {}),
      acceptedMethods: {
        ...seed.financialSettings.acceptedMethods,
        ...(raw.financialSettings?.acceptedMethods ?? {}),
      },
    },
    inventoryItems: Array.isArray(raw.inventoryItems)
      ? raw.inventoryItems
      : seed.inventoryItems,
    inventoryMovements: Array.isArray(raw.inventoryMovements)
      ? raw.inventoryMovements
      : seed.inventoryMovements,
    uberGroups: Array.isArray(raw.uberGroups)
      ? raw.uberGroups
      : seed.uberGroups,
    servicePricing: mergeServicePricing(raw.servicePricing),
    activeScreenTheme: raw.activeScreenTheme ?? 'gestao',
  };
}

function mergeServicePricing(
  raw: Partial<ServicePricingConfig> | null | undefined
): ServicePricingConfig {
  const def = DEFAULT_SERVICE_PRICING;
  if (!raw || typeof raw !== 'object') return def;
  return {
    carWashes:
      Array.isArray(raw.carWashes) && raw.carWashes.length > 0
        ? raw.carWashes
        : def.carWashes,
    uberStandardPrices: {
      ...def.uberStandardPrices,
      ...(raw.uberStandardPrices ?? {}),
    },
    uberServices:
      Array.isArray(raw.uberServices) && raw.uberServices.length > 0
        ? raw.uberServices
        : def.uberServices,
    uberTierPrices: {
      ...def.uberTierPrices,
      ...(raw.uberTierPrices ?? {}),
    },
    motoWashes:
      Array.isArray(raw.motoWashes) && raw.motoWashes.length > 0
        ? raw.motoWashes
        : def.motoWashes,
    motoSizeMultipliers: {
      ...def.motoSizeMultipliers,
      ...(raw.motoSizeMultipliers ?? {}),
    },
  };
}

function loadCachedData(): AppData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return hydrateAppData(JSON.parse(raw) as Partial<AppData>);
    }
  } catch {
    // Fallback to clean seed
  }
  return createSeedData();
}

export default function App() {
  const [data, setData] = useState<AppData>(loadCachedData);
  const [appMode, setAppMode] = useState<AppViewMode>(detectInitialAppMode);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [portalCustomerId, setPortalCustomerId] = useState<string>(
    () => data.customers[0]?.id ?? ''
  );
  const [createApptModalOpen, setCreateApptModalOpen] = useState(false);
  const [activeReceiptModal, setActiveReceiptModal] = useState<ServiceReceipt | null>(null);
  const [activeQrCardCustomerId, setActiveQrCardCustomerId] = useState<string | null>(null);
  const [scannerModalOpen, setScannerModalOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [shareAppModalOpen, setShareAppModalOpen] = useState(false);
  const [toast, setToast] = useState<ToastItem | null>(null);

  // Admin auth state (session token lives strictly in React memory)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [authConfigured, setAuthConfigured] = useState(false);
  const [authMode, setAuthMode] = useState<'env' | 'file' | 'unset'>('unset');

  // Public customer portal state (used on /cliente when not logged in as admin)
  const [publicSession, setPublicSession] = useState<PublicCustomerSession | null>(null);
  const [pricingEditorTab, setPricingEditorTab] = useState<PricingEditorTab>('carros');
  const [mercadoPagoConfigured, setMercadoPagoConfigured] = useState(false);
  const [activePixPayment, setActivePixPayment] = useState<ActiveMercadoPagoPix | null>(null);
  const [publicPortalMeta, setPublicPortalMeta] = useState<{
    plans: SubscriptionPlan[];
    extraServices: ExtraService[];
    partners: PartnerOffer[];
    proximityConfig: ProximityConfig | null;
    loyaltySettings: LoyaltySettings | null;
    financialSettings: Partial<FinancialSettings> | null;
    servicePricing: Partial<ServicePricingConfig> | null;
  } | null>(null);

  // Sync & offline queue state
  const [dbState, setDbState] = useState<'loading' | 'connected' | 'saving' | 'offline'>('loading');
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [pendingOpsCount, setPendingOpsCount] = useState<number>(
    () => loadPendingSyncQueue().length
  );
  const hydratedFromServerRef = useRef(false);
  const skipNextSaveRef = useRef(false);
  const lastSyncedDataRef = useRef<AppData>(data);
  const latestDataRef = useRef<AppData>(data);
  const pendingQueueRef = useRef<SyncOp[]>(loadPendingSyncQueue());
  const flushingRef = useRef(false);
  const adminTokenRef = useRef<string | null>(null);
  latestDataRef.current = data;
  adminTokenRef.current = adminToken;

  const updatePendingQueue = (ops: SyncOp[]) => {
    pendingQueueRef.current = ops;
    setPendingOpsCount(ops.length);
    savePendingSyncQueue(ops);
  };

  // Switch between /admin and /cliente cleanly in URL history
  const navigateMode = (nextMode: AppViewMode) => {
    setAppMode(nextMode);
    if (typeof window !== 'undefined') {
      const targetPath = nextMode === 'cliente' ? '/cliente' : '/admin';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ mode: nextMode }, '', targetPath);
      }
    }
  };

  // Serve dedicated customer manifest when on /cliente so installed app opens straight into Customer Portal
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (!link) return;
    const nextHref = appMode === 'cliente' ? '/cliente-manifest.json' : '/manifest.json';
    if (link.getAttribute('href') !== nextHref) {
      link.setAttribute('href', nextHref);
    }
  }, [appMode]);

  useEffect(() => {
    const onPopState = () => {
      setAppMode(detectInitialAppMode());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Load auth status & public portal metadata on mount
  useEffect(() => {
    let active = true;
    fetchAdminAuthStatus(null)
      .then((status) => {
        if (!active) return;
        setAuthConfigured(status.configured);
        setAuthMode(status.mode);
      })
      .catch(() => {
        // Keep defaults if offline
      })
      .finally(() => {
        if (active) setAuthLoaded(true);
      });

    fetch('/api/public/portal-info')
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          initialized: boolean;
          plans: SubscriptionPlan[];
          extraServices: ExtraService[];
          partners: PartnerOffer[];
          proximityConfig: ProximityConfig | null;
          loyaltySettings: LoyaltySettings | null;
          financialSettings: Partial<FinancialSettings> | null;
          servicePricing: Partial<ServicePricingConfig> | null;
        };
      })
      .then((info) => {
        if (active && info && info.initialized) {
          setPublicPortalMeta({
            plans: info.plans,
            extraServices: info.extraServices,
            partners: info.partners,
            proximityConfig: info.proximityConfig,
            loyaltySettings: info.loyaltySettings,
            financialSettings: info.financialSettings,
            servicePricing: info.servicePricing ?? null,
          });
        }
      })
      .catch(() => {
        // Fallback to bundled defaults offline
      });

    fetch('/api/public/payments/config')
      .then(async (res) => (res.ok ? ((await res.json()) as { mercadoPagoConfigured?: boolean }) : null))
      .then((cfg) => {
        if (active && cfg) setMercadoPagoConfigured(Boolean(cfg.mercadoPagoConfigured));
      })
      .catch(() => {
        // Keep false when offline
      });

    return () => {
      active = false;
    };
  }, []);

  // Flush queued granular ops to /api/sync/ops
  const flushSyncQueue = async (tokenOverride?: string): Promise<boolean> => {
    const token = tokenOverride ?? adminTokenRef.current;
    if (!token || flushingRef.current) return false;
    const opsToSend = [...pendingQueueRef.current];
    if (opsToSend.length === 0) return true;

    flushingRef.current = true;
    // Clear queue before sending so mid-flight edits start a fresh batch instead of
    // coalescing into indices 0..opsToSend.length-1 and getting silently sliced off.
    updatePendingQueue([]);
    setDbState('saving');
    try {
      const res = await fetch('/api/sync/ops', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ops: opsToSend }),
      });
      if (res.status === 401) {
        updatePendingQueue(mergeSyncOps(opsToSend, pendingQueueRef.current));
        setAdminToken(null);
        setDbState('offline');
        return false;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = (await res.json()) as {
        updatedAt?: string;
        data?: Partial<AppData>;
      };
      if (payload.updatedAt) setLastSavedAt(payload.updatedAt);
      if (pendingQueueRef.current.length === 0 && payload.data) {
        const hydrated = hydrateAppData(payload.data);
        lastSyncedDataRef.current = hydrated;
        skipNextSaveRef.current = true;
        setData(hydrated);
      }
      setDbState('connected');
      return true;
    } catch {
      updatePendingQueue(mergeSyncOps(opsToSend, pendingQueueRef.current));
      setDbState('offline');
      return false;
    } finally {
      flushingRef.current = false;
    }
  };

  // Pull latest server state (conflict-free when queue is empty)
  const pullFromServer = async (tokenOverride?: string): Promise<void> => {
    const token = tokenOverride ?? adminTokenRef.current;
    if (!token) return;
    const res = await fetch('/api/db', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      setAdminToken(null);
      throw new Error('Sessão expirada.');
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const payload = (await res.json()) as {
      initialized: boolean;
      updatedAt: string | null;
      data: Partial<AppData> | null;
    };
    if (payload.initialized && payload.data) {
      const hydrated = hydrateAppData(payload.data);
      lastSyncedDataRef.current = hydrated;
      skipNextSaveRef.current = true;
      setData(hydrated);
      setLastSavedAt(payload.updatedAt);
      if (hydrated.customers[0]) {
        setPortalCustomerId((prev) =>
          hydrated.customers.some((c) => c.id === prev) ? prev : hydrated.customers[0].id
        );
      }
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(hydrated));
      } catch {
        // Ignore storage errors
      }
    } else if (!payload.initialized) {
      const initial = latestDataRef.current;
      const initRes = await fetch('/api/db', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ data: initial }),
      });
      if (!initRes.ok) throw new Error(`HTTP ${initRes.status}`);
      const saved = (await initRes.json()) as { updatedAt?: string };
      lastSyncedDataRef.current = initial;
      if (saved.updatedAt) setLastSavedAt(saved.updatedAt);
    }
    hydratedFromServerRef.current = true;
    setDbState('connected');
  };

  const handleSyncNow = async (): Promise<void> => {
    if (!adminTokenRef.current) return;
    if (pendingQueueRef.current.length > 0) {
      const ok = await flushSyncQueue();
      if (!ok) throw new Error('Falha ao sincronizar fila pendente.');
    }
    await pullFromServer();
  };

  // Load full DB when admin logs in, then flush any queued offline ops
  useEffect(() => {
    if (!adminToken) {
      hydratedFromServerRef.current = false;
      return;
    }
    let active = true;
    setDbState('loading');
    pullFromServer(adminToken)
      .then(async () => {
        if (!active) return;
        if (pendingQueueRef.current.length > 0) {
          await flushSyncQueue(adminToken);
        }
      })
      .catch(() => {
        if (!active) return;
        hydratedFromServerRef.current = true;
        setDbState('offline');
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken]);

  // Save changes locally immediately and emit minimal granular ops into offline queue
  useEffect(() => {
    if (!adminToken) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors
    }

    if (!hydratedFromServerRef.current) return;
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return;
    }

    const diffOps = computeSyncOps(lastSyncedDataRef.current, data);
    if (diffOps.length === 0) return;

    lastSyncedDataRef.current = data;
    const mergedQueue = mergeSyncOps(pendingQueueRef.current, diffOps);
    updatePendingQueue(mergedQueue);

    const timer = window.setTimeout(() => {
      void flushSyncQueue();
    }, 300);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, adminToken]);

  // Auto-flush offline queue when connection returns & refresh every 30s when visible
  useEffect(() => {
    if (!adminToken) return;
    const handleOnline = () => {
      void flushSyncQueue().then(() => {
        if (pendingQueueRef.current.length === 0) {
          void pullFromServer().catch(() => undefined);
        }
      });
    };
    window.addEventListener('online', handleOnline);

    const interval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (!navigator.onLine) return;
      if (pendingQueueRef.current.length > 0) {
        void flushSyncQueue();
      } else if (!flushingRef.current) {
        void pullFromServer().catch(() => undefined);
      }
    }, 30000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken]);

  // In Cliente mode, automatically wear the selected customer's plan color!
  const portalCustomer =
    data.customers.find((c) => c.id === portalCustomerId) ?? data.customers[0] ?? null;

  const effectiveThemeId: ScreenThemeId =
    appMode === 'cliente'
      ? (portalCustomer?.planId ?? 'gestao')
      : data.activeScreenTheme;

  const themePalette = getScreenThemePalette(effectiveThemeId, data.plans);
  const rankedPlans = sortPlansByPriority(data.plans);

  const unreadCustomerAlertsTotal = data.notifications.filter(
    (n) => !n.readByCustomer
  ).length;

  const showToast = (
    title: string,
    message: string,
    options?: {
      whatsappUrl?: string;
      viewCustomerId?: string;
      receiptAppointmentId?: string;
      qrCardCustomerId?: string;
    }
  ) => {
    const id = makeId('toast');
    setToast({
      id,
      title,
      message,
      whatsappUrl: options?.whatsappUrl,
      viewCustomerId: options?.viewCustomerId,
      receiptAppointmentId: options?.receiptAppointmentId,
      qrCardCustomerId: options?.qrCardCustomerId,
    });
    window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 7000);
  };

  const buildReceiptForAppointment = (
    appt: Appointment,
    cust: Customer | undefined,
    plans: SubscriptionPlan[],
    config: ProximityConfig,
    existingCount: number
  ): ServiceReceipt => {
    const year = new Date().getFullYear();
    const effectivePlanId =
      appt.priorityPlanId !== undefined ? appt.priorityPlanId : cust?.planId;
    const plan = effectivePlanId ? plans.find((p) => p.id === effectivePlanId) : undefined;
    const receiptNumber = `REC-${year}-${String(existingCount + 1).padStart(4, '0')}`;
    return {
      id: makeId('rec'),
      receiptNumber,
      appointmentId: appt.id,
      customerId: appt.customerId,
      customerName: appt.customerName,
      customerPhone: cust?.phone ?? '',
      vehicleLabel: appt.vehicleLabel,
      vehicleCategory:
        appt.vehicleCategory ?? resolveCustomerVehicleCategory(cust),
      plate: appt.plate,
      planName: plan ? plan.name : 'Avulso',
      serviceName: appt.service,
      items: getDefaultBreakdownForService(appt.service, appt.price),
      totalPrice: appt.price,
      coveredByPlan: appt.coveredByPlan,
      paymentMethod: appt.coveredByPlan ? 'Plano do Clube' : (appt.depositPaymentMethod ?? 'PIX'),
      shopName: config.shopName,
      razaoSocial:
        config.razaoSocial ?? 'Coruja Lava Jato & Estética Automotiva LTDA',
      cnpj: config.cnpj ?? '00.000.000/0001-00',
      address: config.address,
      notes: appt.notes,
      issuedAt: new Date().toISOString(),
    };
  };

  const handleOpenOrCreateReceipt = (appointmentId: string) => {
    const existing = data.receipts.find((r) => r.appointmentId === appointmentId);
    if (existing) {
      setActiveReceiptModal(existing);
      return;
    }
    const appt = data.appointments.find((a) => a.id === appointmentId);
    if (!appt) return;
    const cust = data.customers.find((c) => c.id === appt.customerId);
    const created = buildReceiptForAppointment(
      appt,
      cust,
      data.plans,
      data.proximityConfig,
      data.receipts.length
    );
    setData((prev) => {
      if (prev.receipts.some((r) => r.appointmentId === appointmentId)) return prev;
      return {
        ...prev,
        receipts: [created, ...prev.receipts],
      };
    });
    setActiveReceiptModal(created);
    showToast(
      `Recibo ${created.receiptNumber} emitido`,
      `CNPJ ${created.cnpj} · ${created.serviceName} salvo no banco.`
    );
  };

  const handleSaveReceipt = (
    updated: ServiceReceipt,
    persistCnpjGlobally: boolean
  ) => {
    setData((prev) => ({
      ...prev,
      receipts: prev.receipts.map((r) => (r.id === updated.id ? updated : r)),
      proximityConfig: persistCnpjGlobally
        ? {
            ...prev.proximityConfig,
            cnpj: updated.cnpj,
            razaoSocial: updated.razaoSocial,
          }
        : prev.proximityConfig,
    }));
    setActiveReceiptModal(updated);
    showToast(
      'Recibo atualizado',
      persistCnpjGlobally
        ? `Recibo ${updated.receiptNumber} e CNPJ ${updated.cnpj} salvos para próximos serviços.`
        : `Recibo ${updated.receiptNumber} salvo no banco.`
    );
  };

  const handleCreateExtraService = (input: Omit<ExtraService, 'id'>) => {
    const created: ExtraService = { ...input, id: makeId('ext') };
    setData((prev) => ({
      ...prev,
      extraServices: [...prev.extraServices, created],
    }));
    showToast('Serviço extra criado', `${created.name} adicionado ao catálogo avulso.`);
  };

  const handleUpdateExtraService = (id: string, patch: Partial<ExtraService>) => {
    setData((prev) => ({
      ...prev,
      extraServices: prev.extraServices.map((e) =>
        e.id === id ? { ...e, ...patch } : e
      ),
    }));
    showToast('Catálogo atualizado', 'Alteração no serviço extra salva no banco.');
  };

  const handleDeleteExtraService = (id: string) => {
    setData((prev) => ({
      ...prev,
      extraServices: prev.extraServices.filter((e) => e.id !== id),
    }));
    showToast('Serviço extra removido', 'O item foi retirado do catálogo avulso.');
  };

  const handleCreateWalkInOrder = (payload: WalkInOrderPayload) => {
    const now = new Date();
    const today = formatTodayISO();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    let resolvedCustomer: Customer | undefined;
    let newlyCreatedCustomer: Customer | undefined;

    if (payload.existingCustomerId) {
      resolvedCustomer = data.customers.find(
        (c) => c.id === payload.existingCustomerId
      );
    }

    if (!resolvedCustomer && payload.newCustomer) {
      newlyCreatedCustomer = {
        id: makeId('cli'),
        name: payload.newCustomer.name,
        phone: payload.newCustomer.phone,
        email: '',
        vehicleModel: payload.newCustomer.vehicleModel,
        vehicleColor: payload.newCustomer.vehicleColor,
        vehicleCategory:
          payload.newCustomer.vehicleCategory ??
          payload.vehicleCategory ??
          inferVehicleCategory(payload.newCustomer.vehicleModel),
        plate: payload.newCustomer.plate,
        planId: null,
        stamps: 0,
        totalWashes: 0,
        rewardsRedeemed: 0,
        whatsappOptIn: true,
        proximityOptIn: true,
        notes: 'Cliente avulso cadastrado em loja',
        createdAt: now.toISOString(),
      };
      resolvedCustomer = newlyCreatedCustomer;
    }

    if (!resolvedCustomer) return;

    const resolvedCategory =
      payload.vehicleCategory ??
      payload.newCustomer?.vehicleCategory ??
      resolveCustomerVehicleCategory(resolvedCustomer);

    const effectivePlan = resolvedCustomer.planId
      ? data.plans.find((p) => p.id === resolvedCustomer!.planId)
      : undefined;

    const newAppt: Appointment = {
      id: makeId('ag'),
      customerId: resolvedCustomer.id,
      customerName: resolvedCustomer.name,
      vehicleLabel: `${resolvedCustomer.vehicleModel} · ${resolvedCustomer.vehicleColor}`,
      vehicleCategory: resolvedCategory,
      plate: resolvedCustomer.plate,
      service: payload.serviceSummaryName,
      price: payload.totalPrice,
      date: today,
      time: timeStr,
      status: 'Confirmado',
      coveredByPlan: false,
      stampAwarded: false,
      bookingSource: 'balcao',
      priorityPlanId: resolvedCustomer.planId,
      notes: payload.notes,
      createdAt: now.toISOString(),
    };

    const year = now.getFullYear();
    const receipt: ServiceReceipt = {
      id: makeId('rec'),
      receiptNumber: `REC-${year}-${String(data.receipts.length + 1).padStart(4, '0')}`,
      appointmentId: newAppt.id,
      customerId: resolvedCustomer.id,
      customerName: resolvedCustomer.name,
      customerPhone: resolvedCustomer.phone,
      vehicleLabel: newAppt.vehicleLabel,
      vehicleCategory: resolvedCategory,
      plate: newAppt.plate,
      planName: effectivePlan ? effectivePlan.name : 'Avulso',
      shopName: data.proximityConfig.shopName,
      razaoSocial:
        data.proximityConfig.razaoSocial ??
        'Coruja Lava Jato & Estética Automotiva LTDA',
      cnpj: data.proximityConfig.cnpj ?? '00.000.000/0001-00',
      address: data.proximityConfig.address,
      serviceName: payload.serviceSummaryName,
      items: payload.items,
      totalPrice: payload.totalPrice,
      coveredByPlan: false,
      paymentMethod: payload.paymentMethod,
      notes: payload.notes,
      issuedAt: now.toISOString(),
    };

    setData((prev) => ({
      ...prev,
      customers: newlyCreatedCustomer
        ? [newlyCreatedCustomer, ...prev.customers]
        : prev.customers,
      radarPositions: newlyCreatedCustomer
        ? {
            ...prev.radarPositions,
            [newlyCreatedCustomer.id]: {
              customerId: newlyCreatedCustomer.id,
              dxMeters: 180,
              dyMeters: 120,
              wasInside: true,
            },
          }
        : prev.radarPositions,
      appointments: [newAppt, ...prev.appointments],
      receipts: [receipt, ...prev.receipts],
    }));

    setActiveReceiptModal(receipt);
    showToast(
      `Pedido avulso registrado`,
      `${resolvedCustomer.name} · ${receipt.receiptNumber} emitido com CNPJ.`,
      {
        receiptAppointmentId: newAppt.id,
        qrCardCustomerId: resolvedCustomer.id,
        viewCustomerId: resolvedCustomer.id,
      }
    );
  };

  const handleSelectScreenTheme = (themeId: ScreenThemeId) => {
    setData((prev) => ({ ...prev, activeScreenTheme: themeId }));
    const nextPalette = getScreenThemePalette(themeId, data.plans);
    showToast('Cor da tela alterada', `Visualizando tema ${nextPalette.label}.`);
  };

  const logWhatsApp = (
    customer: Customer,
    message: string,
    type: NotificationType,
    distanceMeters?: number
  ) => {
    const entry: NotificationLog = {
      id: makeId('not'),
      customerId: customer.id,
      customerName: customer.name,
      phone: customer.phone,
      type,
      title:
        type === 'proximidade'
          ? `Você está a ${distanceMeters ?? data.proximityConfig.radiusMeters} m — Lavagem disponível!`
          : undefined,
      message,
      distanceMeters,
      channel: type === 'proximidade' ? 'App + WhatsApp' : 'WhatsApp',
      status: 'Enviado',
      readByCustomer: false,
      ctaAction: type === 'proximidade' ? 'agendar_lavagem' : undefined,
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({
      ...prev,
      notifications: [entry, ...prev.notifications].slice(0, 100),
    }));
    if (type === 'proximidade') {
      showToast(
        `Notificação de lavagem enviada para ${customer.name}`,
        'A mensagem já está na aba Cliente e pronta para o WhatsApp.',
        { viewCustomerId: customer.id }
      );
    }
  };

  const handleMarkNotificationSent = (id: string) => {
    setData((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === id ? { ...n, status: 'Enviado' } : n
      ),
    }));
  };

  const handleMarkNotificationRead = (id: string) => {
    setData((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === id ? { ...n, readByCustomer: true } : n
      ),
    }));
  };

  const handleMarkAllNotificationsRead = (customerId: string) => {
    setData((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.customerId === customerId ? { ...n, readByCustomer: true } : n
      ),
    }));
  };

  const handleAddStamp = (customerId: string, delta = 1) => {
    let feedbackTitle = '';
    let feedbackMsg = '';

    setData((prev) => {
      const target = prev.customers.find((c) => c.id === customerId);
      if (!target) return prev;
      const goal = prev.loyaltySettings.stampsGoal;
      const nextStamps = Math.max(0, Math.min(goal, target.stamps + delta));
      const nextTotal = delta > 0 ? target.totalWashes + delta : target.totalWashes;

      if (delta > 0) {
        feedbackTitle = nextStamps >= goal ? 'Prêmio liberado!' : 'Selo adicionado';
        feedbackMsg = `${target.name} agora está com ${nextStamps}/${goal} selos no cartão digital.`;
      } else {
        feedbackTitle = 'Selo removido';
        feedbackMsg = `${target.name} agora tem ${nextStamps}/${goal} selos.`;
      }

      return {
        ...prev,
        customers: prev.customers.map((c) =>
          c.id === customerId ? { ...c, stamps: nextStamps, totalWashes: nextTotal } : c
        ),
      };
    });

    if (feedbackTitle) showToast(feedbackTitle, feedbackMsg);
  };

  const handleRedeemReward = (customerId: string) => {
    const target = data.customers.find((c) => c.id === customerId);
    if (!target || target.stamps < data.loyaltySettings.stampsGoal) return;

    const msg = `Parabéns, ${target.name.split(' ')[0]}! Sua recompensa "${data.loyaltySettings.rewardLabel}" foi resgatada no ${data.proximityConfig.shopName}. Seu novo cartão fidelidade já começou!`;

    setData((prev) => ({
      ...prev,
      customers: prev.customers.map((c) =>
        c.id === customerId
          ? { ...c, stamps: 0, rewardsRedeemed: c.rewardsRedeemed + 1 }
          : c
      ),
      notifications: [
        {
          id: makeId('not'),
          customerId: target.id,
          customerName: target.name,
          phone: target.phone,
          type: 'fidelidade' as NotificationType,
          title: 'Recompensa resgatada!',
          message: msg,
          channel: 'App + WhatsApp' as const,
          status: 'Pronto para enviar' as const,
          readByCustomer: false,
          createdAt: new Date().toISOString(),
        },
        ...prev.notifications,
      ].slice(0, 100),
    }));

    showToast(
      'Recompensa resgatada',
      `${target.name} resgatou ${data.loyaltySettings.rewardLabel}.`,
      { whatsappUrl: buildWhatsAppUrl(target.phone, msg), viewCustomerId: target.id }
    );
  };

  const handleCreateAppointment = (
    input: Omit<Appointment, 'id' | 'createdAt' | 'stampAwarded'>
  ) => {
    const depositCheck = calcBookingDeposit(input.price, input.coveredByPlan);
    if (
      depositCheck.required &&
      (!input.depositPaid || (input.depositAmount ?? 0) + 0.01 < depositCheck.depositAmount)
    ) {
      showToast(
        'Pagamento de 50% obrigatório',
        `Para agendar, confirme o pagamento de ${formatCurrencyBRL(depositCheck.depositAmount)}.`
      );
      return;
    }

    const nowISO = new Date().toISOString();
    const apptId = makeId('ag');
    const toleranceMin =
      input.arrivalToleranceMinutes ?? BOOKING_ARRIVAL_TOLERANCE_MINUTES;
    const deadlineTime =
      input.arrivalDeadlineTime ?? addMinutesToTimeSlot(input.time, toleranceMin);
    const hasPaidDeposit = depositCheck.required && Boolean(input.depositPaid);
    const paidAmount = hasPaidDeposit
      ? Number((input.depositAmount ?? depositCheck.depositAmount).toFixed(2))
      : 0;

    const next: Appointment = {
      ...input,
      id: apptId,
      depositRequired: depositCheck.required,
      depositPercent: depositCheck.required ? depositCheck.percent : 0,
      depositAmount: paidAmount,
      remainingAmount: hasPaidDeposit
        ? Number(Math.max(0, input.price - paidAmount).toFixed(2))
        : 0,
      depositPaid: hasPaidDeposit,
      depositPaidAt: hasPaidDeposit ? nowISO : undefined,
      arrivalToleranceMinutes: toleranceMin,
      arrivalDeadlineTime: deadlineTime,
      stampAwarded: false,
      createdAt: nowISO,
    };

    const depositEntry: FinancialEntry | null = hasPaidDeposit
      ? {
          id: makeId('fin'),
          type: 'receita',
          description: `Sinal 50% — ${next.service} (${next.customerName})`,
          category: 'Avulso & Extras',
          amount: paidAmount,
          date: next.date,
          paymentMethod: next.depositPaymentMethod ?? 'PIX',
          status: 'Pago',
          referenceId: apptId,
          notes: `Sinal antecipado do agendamento (${formatDateBR(next.date)} às ${next.time}). Tolerância ${toleranceMin} min (até ${deadlineTime}).`,
          createdAt: nowISO,
        }
      : null;

    setData((prev) => ({
      ...prev,
      appointments: [next, ...prev.appointments],
      financialEntries: depositEntry
        ? [depositEntry, ...prev.financialEntries]
        : prev.financialEntries,
    }));
    const rank = getPlanRankInfo(next.priorityPlanId, data.plans);
    showToast(
      'Agendamento salvo no banco',
      `${next.customerName} (${rank.rankLabel}) às ${next.time} · tolerância até ${deadlineTime}.`
    );
  };

  const handleBookClubAppointment = (input: {
    customerId: string;
    service: string;
    price: number;
    date: string;
    time: string;
    notes?: string;
    coveredByPlan: boolean;
    useBirthdayFreeWash?: boolean;
    depositRequired?: boolean;
    depositPercent?: number;
    depositAmount?: number;
    remainingAmount?: number;
    depositPaid?: boolean;
    depositPaymentMethod?: PaymentMethod;
  }) => {
    const c = data.customers.find((item) => item.id === input.customerId);
    if (!c) return;
    const rank = getPlanRankInfo(c.planId, data.plans);
    const couponTag =
      input.useBirthdayFreeWash && c.birthdayGiftCouponCode
        ? `Presente de Aniversário (${c.birthdayGiftCouponCode})`
        : input.useBirthdayFreeWash
          ? 'Presente de Aniversário (Lavagem Grátis)'
          : '';
    const finalNotes = couponTag
      ? input.notes
        ? `${couponTag} · ${input.notes}`
        : couponTag
      : input.notes;
    const nowISO = new Date().toISOString();
    const finalPrice = input.useBirthdayFreeWash ? 0 : input.price;
    const depositCheck = calcBookingDeposit(finalPrice, input.coveredByPlan);
    if (
      depositCheck.required &&
      (!input.depositPaid || (input.depositAmount ?? 0) + 0.01 < depositCheck.depositAmount)
    ) {
      showToast(
        'Pagamento de 50% obrigatório',
        `O agendamento não foi realizado. É necessário pagar ${formatCurrencyBRL(depositCheck.depositAmount)} (50%) para agendar.`
      );
      return;
    }
    const hasPaidDeposit = Boolean(input.depositPaid && (input.depositAmount ?? 0) > 0);
    const deadlineTime = addMinutesToTimeSlot(
      input.time,
      BOOKING_ARRIVAL_TOLERANCE_MINUTES
    );
    const apptId = makeId('ag');

    const next: Appointment = {
      id: apptId,
      customerId: c.id,
      customerName: c.name,
      vehicleLabel: `${c.vehicleModel} · ${c.vehicleColor}`,
      vehicleCategory: resolveCustomerVehicleCategory(c),
      plate: c.plate,
      service: input.service,
      price: finalPrice,
      date: input.date,
      time: input.time,
      status: 'Pendente',
      coveredByPlan: input.coveredByPlan,
      stampAwarded: false,
      bookingSource: 'clube',
      priorityPlanId: c.planId,
      vipFastTrack: rank.rankOrder === 1,
      depositRequired: depositCheck.required,
      depositPercent: depositCheck.required ? depositCheck.percent : 0,
      depositAmount: hasPaidDeposit ? input.depositAmount : 0,
      remainingAmount: hasPaidDeposit ? input.remainingAmount : 0,
      depositPaid: hasPaidDeposit,
      depositPaymentMethod: input.depositPaymentMethod,
      depositPaidAt: hasPaidDeposit ? nowISO : undefined,
      arrivalToleranceMinutes: BOOKING_ARRIVAL_TOLERANCE_MINUTES,
      arrivalDeadlineTime: deadlineTime,
      managementConfirmed: false,
      managementWhatsappNotifiedAt: nowISO,
      notes: finalNotes,
      createdAt: nowISO,
    };

    const depositEntry: FinancialEntry | null = hasPaidDeposit
      ? {
          id: makeId('fin'),
          type: 'receita',
          description: `Sinal 50% — ${input.service} (${c.name})`,
          category: 'Avulso & Extras',
          amount: Number((input.depositAmount ?? 0).toFixed(2)),
          date: input.date,
          paymentMethod: input.depositPaymentMethod ?? 'PIX',
          status: 'Pago',
          referenceId: apptId,
          notes: `Sinal antecipado do agendamento (${formatDateBR(input.date)} às ${input.time}). Restante: ${formatCurrencyBRL(input.remainingAmount ?? 0)}.`,
          createdAt: nowISO,
        }
      : null;

    const managementMsg = buildManagementBookingWhatsAppMessage({
      shopName: data.proximityConfig.shopName,
      customerName: c.name,
      customerPhone: c.phone,
      vehicleLabel: next.vehicleLabel,
      plate: c.plate,
      service: input.service,
      dateBR: formatDateBR(input.date),
      time: input.time,
      totalFormatted: formatCurrencyBRL(finalPrice),
      depositFormatted: hasPaidDeposit
        ? formatCurrencyBRL(input.depositAmount ?? 0)
        : undefined,
      remainingFormatted: hasPaidDeposit
        ? formatCurrencyBRL(input.remainingAmount ?? 0)
        : undefined,
      depositPaymentMethod: input.depositPaymentMethod,
      coveredByPlan: input.coveredByPlan,
    });

    const mgmtPhone = data.proximityConfig.managementPhone?.replace(/\D/g, '') || c.phone;
    const mgmtNotif: NotificationLog = {
      id: makeId('not'),
      customerId: c.id,
      customerName: c.name,
      phone: mgmtPhone,
      type: 'agendamento',
      title: 'Aguardando confirmação da gestão',
      message: managementMsg,
      channel: 'App + WhatsApp',
      status: 'Pronto para enviar',
      readByCustomer: true,
      createdAt: nowISO,
    };

    setData((prev) => ({
      ...prev,
      customers: input.useBirthdayFreeWash
        ? prev.customers.map((item) =>
            item.id === c.id
              ? { ...item, birthdayFreeWashAvailable: false }
              : item
          )
        : prev.customers,
      appointments: [next, ...prev.appointments],
      financialEntries: depositEntry
        ? [depositEntry, ...prev.financialEntries]
        : prev.financialEntries,
      notifications: [mgmtNotif, ...prev.notifications].slice(0, 100),
    }));

    showToast(
      hasPaidDeposit
        ? 'Sinal 50% registrado! Notifique a gestão'
        : input.useBirthdayFreeWash
          ? 'Lavagem grátis de aniversário agendada!'
          : 'Agendamento enviado para confirmação!',
      hasPaidDeposit
        ? `${c.name} pagou ${formatCurrencyBRL(input.depositAmount ?? 0)}. Envie no WhatsApp da gestão para confirmar.`
        : `${c.name} reservou ${input.service} para ${input.time}. Aguardando confirmação da gestão.`,
      {
        whatsappUrl: buildWhatsAppUrl(mgmtPhone, managementMsg),
      }
    );
  };

  const handleBookMoto = (payload: MotoBookingPayload) => {
    const c = data.customers.find((item) => item.id === payload.customerId);
    if (!c) return;
    const depositCheck = calcBookingDeposit(payload.price, false);
    if (
      depositCheck.required &&
      (!payload.depositPaid || (payload.depositAmount ?? 0) + 0.01 < depositCheck.depositAmount)
    ) {
      showToast(
        'Pagamento de 50% obrigatório',
        `Para agendar a moto, confirme o sinal de ${formatCurrencyBRL(depositCheck.depositAmount)}.`
      );
      return;
    }
    const nowISO = new Date().toISOString();
    const apptId = makeId('ag');
    const isClientBooking = Boolean(payload.fromCustomerPortal);
    const hasPaidDeposit = Boolean(payload.depositPaid && (payload.depositAmount ?? 0) > 0);
    const deadlineTime = addMinutesToTimeSlot(
      payload.time,
      BOOKING_ARRIVAL_TOLERANCE_MINUTES
    );

    const next: Appointment = {
      id: apptId,
      customerId: c.id,
      customerName: c.name,
      vehicleLabel: payload.vehicleLabel,
      plate: payload.plate,
      service: payload.service,
      price: payload.price,
      date: payload.date,
      time: payload.time,
      status: isClientBooking ? 'Pendente' : 'Confirmado',
      coveredByPlan: false,
      stampAwarded: false,
      bookingSource: isClientBooking ? 'clube' : 'balcao',
      priorityPlanId: c.planId,
      depositRequired: depositCheck.required,
      depositPercent: depositCheck.required ? depositCheck.percent : 0,
      depositAmount: hasPaidDeposit ? payload.depositAmount : 0,
      remainingAmount: hasPaidDeposit ? payload.remainingAmount : 0,
      depositPaid: hasPaidDeposit,
      depositPaymentMethod: payload.depositPaymentMethod,
      depositPaidAt: hasPaidDeposit ? nowISO : undefined,
      arrivalToleranceMinutes: BOOKING_ARRIVAL_TOLERANCE_MINUTES,
      arrivalDeadlineTime: deadlineTime,
      managementConfirmed: !isClientBooking,
      managementWhatsappNotifiedAt: isClientBooking ? nowISO : undefined,
      notes: payload.notes,
      createdAt: nowISO,
    };

    const finEntry: FinancialEntry = {
      id: makeId('fin'),
      type: 'receita',
      description: hasPaidDeposit
        ? `Sinal 50% — ${payload.service} (${c.name})`
        : `${payload.service} (${c.name})`,
      category: 'Avulso & Extras',
      amount: Number((hasPaidDeposit ? payload.depositAmount ?? 0 : payload.price).toFixed(2)),
      date: payload.date,
      paymentMethod: payload.depositPaymentMethod ?? 'PIX',
      status: 'Pago',
      referenceId: apptId,
      notes: hasPaidDeposit
        ? `Sinal antecipado moto (${formatDateBR(payload.date)} às ${payload.time}). Restante: ${formatCurrencyBRL(payload.remainingAmount ?? 0)}.`
        : `Atendimento registrado na aba Motos (${payload.plate}).`,
      createdAt: nowISO,
    };

    const managementMsg = buildManagementBookingWhatsAppMessage({
      shopName: data.proximityConfig.shopName,
      customerName: c.name,
      customerPhone: c.phone,
      vehicleLabel: payload.vehicleLabel,
      plate: payload.plate,
      service: payload.service,
      dateBR: formatDateBR(payload.date),
      time: payload.time,
      totalFormatted: formatCurrencyBRL(payload.price),
      depositFormatted: hasPaidDeposit
        ? formatCurrencyBRL(payload.depositAmount ?? 0)
        : undefined,
      remainingFormatted: hasPaidDeposit
        ? formatCurrencyBRL(payload.remainingAmount ?? 0)
        : undefined,
      depositPaymentMethod: payload.depositPaymentMethod,
    });

    const mgmtPhone = data.proximityConfig.managementPhone?.replace(/\D/g, '') || c.phone;

    setData((prev) => ({
      ...prev,
      appointments: [next, ...prev.appointments],
      financialEntries: [finEntry, ...prev.financialEntries],
    }));

    showToast(
      isClientBooking
        ? 'Agendamento de moto concluído! Avisar gestão'
        : 'Lavagem de moto registrada',
      isClientBooking
        ? `${payload.service} com sinal de 50% pago (${formatCurrencyBRL(payload.depositAmount ?? 0)}).`
        : `${payload.service} salva para ${c.name} em ${formatDateBR(payload.date)} às ${payload.time}.`,
      isClientBooking
        ? { whatsappUrl: buildWhatsAppUrl(mgmtPhone, managementMsg) }
        : undefined
    );
  };

  const handleConfirmAppointment = (appointmentId: string) => {
    const appt = data.appointments.find((a) => a.id === appointmentId);
    if (!appt) return;
    const customer = data.customers.find((c) => c.id === appt.customerId);
    if (!customer) return;
    const nowISO = new Date().toISOString();

    const msg = buildCustomerConfirmedWhatsAppMessage({
      shopName: data.proximityConfig.shopName,
      customerFirstName: customer.name.split(' ')[0],
      vehicleLabel: appt.vehicleLabel,
      plate: appt.plate,
      service: appt.service,
      dateBR: formatDateBR(appt.date),
      time: appt.time,
      depositPaid: appt.depositPaid,
      remainingFormatted:
        appt.remainingAmount !== undefined ? formatCurrencyBRL(appt.remainingAmount) : undefined,
      coveredByPlan: appt.coveredByPlan,
    });

    const notif: NotificationLog = {
      id: makeId('not'),
      customerId: customer.id,
      customerName: customer.name,
      phone: customer.phone,
      type: 'agendamento',
      title: `Agendamento confirmado (${formatDateBR(appt.date)} às ${appt.time})`,
      message: msg,
      channel: 'App + WhatsApp',
      status: 'Enviado',
      readByCustomer: false,
      createdAt: nowISO,
    };

    setData((prev) => ({
      ...prev,
      appointments: prev.appointments.map((a) =>
        a.id === appointmentId
          ? {
              ...a,
              status: 'Confirmado',
              managementConfirmed: true,
              customerConfirmationSentAt: nowISO,
            }
          : a
      ),
      notifications: [notif, ...prev.notifications].slice(0, 100),
    }));

    showToast(
      `Confirmado! Enviar WhatsApp para ${customer.name.split(' ')[0]}`,
      'O cliente já recebeu a confirmação no aplicativo. Clique para enviar no WhatsApp.',
      {
        whatsappUrl: buildWhatsAppUrl(customer.phone, msg),
        viewCustomerId: customer.id,
      }
    );
  };

  const handleSendBirthdayGift = (customerId: string) => {
    const cust = data.customers.find((c) => c.id === customerId);
    if (!cust) return;
    const currentYear = new Date().getFullYear();
    const couponCode = cust.birthdayGiftCouponCode ?? buildBirthdayCouponCode(cust);
    const tpl = data.templates.find((t) => t.type === 'aniversario');
    const plan = data.plans.find((p) => p.id === cust.planId) ?? null;
    const message = tpl
      ? interpolateTemplate(tpl.body, {
          customer: cust,
          plan,
          stampsGoal: data.loyaltySettings.stampsGoal,
          couponCode,
          shopName: data.proximityConfig.shopName,
        })
      : buildBirthdayMessage(cust, data.proximityConfig.shopName, couponCode);

    const entry: NotificationLog = {
      id: makeId('not'),
      customerId: cust.id,
      customerName: cust.name,
      phone: cust.phone,
      type: 'aniversario',
      title: 'Feliz Aniversário! Você ganhou 1 Lavagem Grátis',
      message,
      channel: 'App + WhatsApp',
      status: 'Enviado',
      readByCustomer: false,
      ctaAction: 'agendar_lavagem',
      createdAt: new Date().toISOString(),
    };

    setData((prev) => ({
      ...prev,
      customers: prev.customers.map((c) =>
        c.id === customerId
          ? {
              ...c,
              birthdayFreeWashAvailable: true,
              birthdayGiftSentYear: currentYear,
              birthdayGiftCouponCode: couponCode,
            }
          : c
      ),
      notifications: [entry, ...prev.notifications].slice(0, 100),
    }));

    if (data.proximityConfig.soundAlert) playSoftAlertChime();

    showToast(
      `Presente de aniversário enviado: ${cust.name}`,
      `Cupom ${couponCode} (1 Lavagem Grátis) entregue na aba Cliente e pronto no WhatsApp.`,
      {
        whatsappUrl: buildWhatsAppUrl(cust.phone, message),
        viewCustomerId: cust.id,
      }
    );
  };

  const handleUpdateAppointment = (id: string, input: Partial<Appointment>) => {
    setData((prev) => ({
      ...prev,
      appointments: prev.appointments.map((a) => (a.id === id ? { ...a, ...input } : a)),
    }));
    showToast('Agendamento atualizado', 'Alterações salvas no banco de dados.');
  };

  const fireCarReadySideEffects = (
    cust: Customer,
    message: string,
    receiptAppointmentId?: string
  ) => {
    if (data.proximityConfig.soundAlert) playSoftAlertChime();
    if (
      data.proximityConfig.autoBrowserNotification &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification(`Carro pronto! — ${data.proximityConfig.shopName}`, {
          body: `${cust.name} (${cust.plate}) já pode retirar o veículo.`,
        });
      } catch {
        // Ignore notification errors in restricted frames
      }
    }
    showToast(
      `Carro pronto: ${cust.name}`,
      'Notificação e recibo com CNPJ entregues na aba Cliente e prontos para o WhatsApp.',
      {
        whatsappUrl: buildWhatsAppUrl(cust.phone, message),
        viewCustomerId: cust.id,
        receiptAppointmentId,
      }
    );
  };

  const handleNotifyCarReady = (appointmentId: string) => {
    const appt = data.appointments.find((a) => a.id === appointmentId);
    if (!appt) return;
    const cust = data.customers.find((c) => c.id === appt.customerId);
    if (!cust) return;

    const existingReceipt = data.receipts.find((r) => r.appointmentId === appointmentId);
    const receipt =
      existingReceipt ??
      buildReceiptForAppointment(
        appt,
        cust,
        data.plans,
        data.proximityConfig,
        data.receipts.length
      );

    const readyMsg = `Olá, ${cust.name.split(' ')[0]}! Seu ${cust.vehicleModel} (${cust.plate}) está pronto para retirada no ${data.proximityConfig.shopName}. Recibo ${receipt.receiptNumber} (CNPJ: ${receipt.cnpj}) disponível no aplicativo. Seu cartão fidelidade está com ${cust.stamps}/${data.loyaltySettings.stampsGoal} selos. Te esperamos!`;

    const entry: NotificationLog = {
      id: makeId('not'),
      customerId: cust.id,
      customerName: cust.name,
      phone: cust.phone,
      type: 'carro_pronto',
      title: 'Seu carro está pronto para retirada!',
      message: readyMsg,
      channel: 'App + WhatsApp',
      status: 'Enviado',
      readByCustomer: false,
      ctaAction: 'ver_cartao',
      createdAt: new Date().toISOString(),
    };

    setData((prev) => ({
      ...prev,
      receipts: existingReceipt ? prev.receipts : [receipt, ...prev.receipts],
      notifications: [entry, ...prev.notifications].slice(0, 100),
    }));

    fireCarReadySideEffects(cust, readyMsg, appt.id);
  };

  const handleUpdateAppointmentStatus = (id: string, status: AppointmentStatus) => {
    let notifiedCustomer: Customer | undefined;
    let notifiedMsg = '';
    let issuedAppointmentId: string | undefined;
    let stampsAdded = 0;

    setData((prev) => {
      const appt = prev.appointments.find((a) => a.id === id);
      if (!appt) return prev;

      const transitioningToReady = status === 'Concluído' && appt.status !== 'Concluído';
      const shouldAwardStamp = status === 'Concluído' && !appt.stampAwarded;
      let nextCustomers = prev.customers;
      let nextNotifications = prev.notifications;
      let nextReceipts = prev.receipts;

      if (transitioningToReady || shouldAwardStamp) {
        const cust = prev.customers.find((c) => c.id === appt.customerId);
        if (cust) {
          const existingReceipt = prev.receipts.find((r) => r.appointmentId === appt.id);
          const receipt =
            existingReceipt ??
            buildReceiptForAppointment(
              appt,
              cust,
              prev.plans,
              prev.proximityConfig,
              prev.receipts.length
            );
          if (!existingReceipt) {
            nextReceipts = [receipt, ...prev.receipts];
          }
          issuedAppointmentId = appt.id;

          const plan = prev.plans.find((p) => p.id === cust.planId);
          stampsAdded = shouldAwardStamp ? (plan?.stampsMultiplier ?? 1) : 0;
          const newStampTotal = Math.min(
            prev.loyaltySettings.stampsGoal,
            cust.stamps + stampsAdded
          );
          notifiedCustomer = cust;
          notifiedMsg = shouldAwardStamp
            ? `Olá, ${cust.name.split(' ')[0]}! Seu ${cust.vehicleModel} (${cust.plate}) está pronto para retirada no ${prev.proximityConfig.shopName} e você ganhou +${stampsAdded} selo(s) (${newStampTotal}/${prev.loyaltySettings.stampsGoal}). Recibo ${receipt.receiptNumber} (CNPJ: ${receipt.cnpj}) disponível no aplicativo.`
            : `Olá, ${cust.name.split(' ')[0]}! Seu ${cust.vehicleModel} (${cust.plate}) está pronto para retirada no ${prev.proximityConfig.shopName}. Selos atuais: ${cust.stamps}/${prev.loyaltySettings.stampsGoal}. Recibo ${receipt.receiptNumber} (CNPJ: ${receipt.cnpj}) disponível no aplicativo.`;

          if (shouldAwardStamp) {
            nextCustomers = prev.customers.map((c) =>
              c.id === cust.id
                ? {
                    ...c,
                    stamps: newStampTotal,
                    totalWashes: c.totalWashes + 1,
                  }
                : c
            );
          }

          nextNotifications = [
            {
              id: makeId('not'),
              customerId: cust.id,
              customerName: cust.name,
              phone: cust.phone,
              type: 'carro_pronto' as NotificationType,
              title: 'Seu carro está pronto para retirada!',
              message: notifiedMsg,
              channel: 'App + WhatsApp' as const,
              status: 'Enviado' as const,
              readByCustomer: false,
              ctaAction: 'ver_cartao' as const,
              createdAt: new Date().toISOString(),
            },
            ...prev.notifications,
          ].slice(0, 100);
        }
      }

      return {
        ...prev,
        customers: nextCustomers,
        notifications: nextNotifications,
        receipts: nextReceipts,
        appointments: prev.appointments.map((a) =>
          a.id === id
            ? { ...a, status, stampAwarded: a.stampAwarded || shouldAwardStamp }
            : a
        ),
      };
    });

    if (notifiedCustomer && notifiedMsg) {
      fireCarReadySideEffects(notifiedCustomer, notifiedMsg, issuedAppointmentId);
    } else {
      showToast('Status atualizado', `Agendamento marcado como ${status}.`);
    }
  };

  const handleMarkAppointmentNoShow = (appointmentId: string) => {
    const appt = data.appointments.find((a) => a.id === appointmentId);
    if (!appt || appt.noShowForfeited) return;
    const customer = data.customers.find((c) => c.id === appt.customerId);
    const nowISO = new Date().toISOString();
    const hasDeposit = Boolean(appt.depositPaid && (appt.depositAmount ?? 0) > 0);
    const retainedAmount = hasDeposit ? Number((appt.depositAmount ?? 0).toFixed(2)) : 0;
    const existingFin = data.financialEntries.some((e) => e.referenceId === appt.id);
    const retainedEntry: FinancialEntry | null =
      hasDeposit && !existingFin
        ? {
            id: makeId('fin'),
            type: 'receita',
            description: `Sinal 50% retido (não compareceu) — ${appt.service} (${appt.customerName})`,
            category: 'Avulso & Extras',
            amount: retainedAmount,
            date: appt.date,
            paymentMethod: appt.depositPaymentMethod ?? 'PIX',
            status: 'Pago',
            referenceId: appt.id,
            notes: `Cliente excedeu a tolerância de ${appt.arrivalToleranceMinutes ?? BOOKING_ARRIVAL_TOLERANCE_MINUTES} min após ${appt.time}. Vez perdida e sinal retido.`,
            createdAt: nowISO,
          }
        : null;

    const msg = buildNoShowForfeitedWhatsAppMessage({
      shopName: data.proximityConfig.shopName,
      customerFirstName: (customer?.name ?? appt.customerName).split(' ')[0],
      vehicleLabel: appt.vehicleLabel,
      plate: appt.plate,
      service: appt.service,
      dateBR: formatDateBR(appt.date),
      time: appt.time,
      depositForfeitedFormatted: hasDeposit ? formatCurrencyBRL(retainedAmount) : undefined,
    });

    const notif: NotificationLog | null = customer
      ? {
          id: makeId('not'),
          customerId: customer.id,
          customerName: customer.name,
          phone: customer.phone,
          type: 'agendamento',
          title: 'Vez perdida (tolerância de 15 min encerrada)',
          message: msg,
          channel: 'App + WhatsApp',
          status: 'Enviado',
          readByCustomer: false,
          createdAt: nowISO,
        }
      : null;

    setData((prev) => ({
      ...prev,
      appointments: prev.appointments.map((a) =>
        a.id === appointmentId
          ? {
              ...a,
              status: 'Cancelado',
              noShowForfeited: true,
              depositForfeited: hasDeposit,
              noShowAt: nowISO,
            }
          : a
      ),
      financialEntries: retainedEntry
        ? [retainedEntry, ...prev.financialEntries]
        : prev.financialEntries,
      notifications: notif
        ? [notif, ...prev.notifications].slice(0, 100)
        : prev.notifications,
    }));

    showToast(
      'Vez perdida registrada',
      hasDeposit
        ? `${appt.customerName} não chegou em 15 min. Horário liberado e sinal de ${formatCurrencyBRL(retainedAmount)} retido.`
        : `${appt.customerName} não chegou em 15 min. Horário liberado.`,
      customer
        ? {
            whatsappUrl: buildWhatsAppUrl(customer.phone, msg),
            viewCustomerId: customer.id,
          }
        : undefined
    );
  };

  const handleDeleteAppointment = (id: string) => {
    setData((prev) => ({
      ...prev,
      appointments: prev.appointments.filter((a) => a.id !== id),
    }));
    showToast('Agendamento removido', 'O horário foi liberado na agenda.');
  };

  const handleCreateCustomer = (
    input: Omit<Customer, 'id' | 'createdAt' | 'totalWashes' | 'rewardsRedeemed'>
  ): string => {
    const newId = makeId('cli');
    const created: Customer = {
      ...input,
      id: newId,
      totalWashes: input.stamps,
      rewardsRedeemed: 0,
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({
      ...prev,
      customers: [created, ...prev.customers],
      radarPositions: {
        ...prev.radarPositions,
        [newId]: {
          customerId: newId,
          dxMeters: Math.round((Math.random() - 0.5) * 2000),
          dyMeters: Math.round((Math.random() - 0.5) * 2000),
          wasInside: false,
        },
      },
    }));
    showToast('Cliente salvo no banco', `${created.name} adicionado com cartão fidelidade digital.`);
    return newId;
  };

  const handleUpdateCustomer = (id: string, input: Partial<Customer>) => {
    setData((prev) => ({
      ...prev,
      customers: prev.customers.map((c) => (c.id === id ? { ...c, ...input } : c)),
      appointments:
        input.planId !== undefined
          ? prev.appointments.map((a) =>
              a.customerId === id && a.status !== 'Concluído'
                ? { ...a, priorityPlanId: input.planId }
                : a
            )
          : prev.appointments,
    }));
    showToast('Cadastro atualizado', 'Dados e prioridade salvos no banco.');
  };

  const handleDeleteCustomer = (id: string) => {
    const nextCustomers = data.customers.filter((c) => c.id !== id);
    setData((prev) => {
      const nextPositions = { ...prev.radarPositions };
      delete nextPositions[id];
      return {
        ...prev,
        customers: prev.customers.filter((c) => c.id !== id),
        appointments: prev.appointments.filter((a) => a.customerId !== id),
        radarPositions: nextPositions,
      };
    });
    if (portalCustomerId === id) {
      setPortalCustomerId(nextCustomers[0]?.id ?? '');
    }
    if (activeQrCardCustomerId === id) {
      setActiveQrCardCustomerId(null);
    }
    if (activeReceiptModal?.customerId === id) {
      setActiveReceiptModal(null);
    }
    showToast('Cliente removido', 'O cadastro foi excluído do banco de dados.');
  };

  const handleUpdateLoyaltySettings = (next: LoyaltySettings) => {
    setData((prev) => ({ ...prev, loyaltySettings: next }));
    showToast('Regra atualizada', `Meta definida em ${next.stampsGoal} selos.`);
  };

  const handleCreatePartner = (input: Omit<PartnerOffer, 'id' | 'redemptions'>) => {
    const partner: PartnerOffer = { ...input, id: makeId('par'), redemptions: 0 };
    setData((prev) => ({ ...prev, partners: [partner, ...prev.partners] }));
    showToast('Parceiro adicionado', `${partner.name} agora faz parte do clube.`);
  };

  const handleUpdatePartner = (id: string, input: Partial<PartnerOffer>) => {
    setData((prev) => ({
      ...prev,
      partners: prev.partners.map((p) => (p.id === id ? { ...p, ...input } : p)),
    }));
    showToast('Parceiro atualizado', 'Benefício salvo com sucesso.');
  };

  const handleDeletePartner = (id: string) => {
    setData((prev) => ({
      ...prev,
      partners: prev.partners.filter((p) => p.id !== id),
    }));
    showToast('Parceiro removido', 'Oferta retirada do clube.');
  };

  const handleRedeemPartnerCoupon = (partnerId: string) => {
    const p = data.partners.find((item) => item.id === partnerId);
    setData((prev) => ({
      ...prev,
      partners: prev.partners.map((item) =>
        item.id === partnerId ? { ...item, redemptions: item.redemptions + 1 } : item
      ),
    }));
    if (p) showToast('Cupom validado', `Resgate registrado em ${p.name} (${p.couponCode}).`);
  };

  const handleUpdatePlan = (id: PlanTierId, next: Partial<SubscriptionPlan>) => {
    setData((prev) => ({
      ...prev,
      plans: prev.plans.map((p) => (p.id === id ? { ...p, ...next } : p)),
    }));
    showToast(
      'Plano atualizado',
      'A ordem de prioridade foi recalculada conforme o valor mensal.'
    );
  };

  const handleAssignCustomerPlan = (
    customerId: string,
    planId: PlanTierId | null,
    paymentMethod?: PaymentMethod
  ) => {
    const customer = data.customers.find((c) => c.id === customerId);
    const rank = getPlanRankInfo(planId, data.plans);
    const selectedPlan = planId ? data.plans.find((p) => p.id === planId) ?? null : null;
    const nowISO = new Date().toISOString();
    const todayISO = formatTodayISO();
    const customerCategory = customer ? resolveCustomerVehicleCategory(customer) : 'hatch';
    const planCharge = selectedPlan
      ? getPlanPriceForCategory(selectedPlan, customerCategory)
      : 0;
    const entry: FinancialEntry | null =
      customer && selectedPlan && paymentMethod
        ? {
            id: makeId('fin'),
            type: 'receita',
            description: `Assinatura ${selectedPlan.name} (${customerCategory.toUpperCase()}) — ${customer.name}`,
            category: 'Assinatura Clube',
            amount: Number(planCharge.toFixed(2)),
            date: todayISO,
            paymentMethod,
            status: 'Pago',
            notes: `Plano mensal (${selectedPlan.durationDays ?? 30} dias) para categoria ${customerCategory} pago via ${paymentMethod}.`,
            createdAt: nowISO,
          }
        : null;

    setData((prev) => ({
      ...prev,
      customers: prev.customers.map((c) => (c.id === customerId ? { ...c, planId } : c)),
      appointments: prev.appointments.map((a) =>
        a.customerId === customerId && a.status !== 'Concluído'
          ? { ...a, priorityPlanId: planId }
          : a
      ),
      financialEntries: entry
        ? [entry, ...prev.financialEntries]
        : prev.financialEntries,
    }));
    if (customer) {
      showToast(
        'Plano atualizado',
        paymentMethod
          ? `${customer.name} agora está em ${rank.rankLabel} (pagamento via ${paymentMethod}).`
          : `${customer.name} agora está em ${rank.rankLabel} (${rank.priorityLabel}).`
      );
    }
  };

  const handleUpdateProximityConfig = (next: ProximityConfig) => {
    setData((prev) => ({ ...prev, proximityConfig: next }));
    showToast('Configurações salvas', `Raio de detecção ajustado para ${next.radiusMeters} m.`);
  };

  const handleUpdateTemplate = (id: string, body: string) => {
    setData((prev) => ({
      ...prev,
      templates: prev.templates.map((t) => (t.id === id ? { ...t, body } : t)),
    }));
    showToast('Modelo salvo', 'O texto do WhatsApp foi atualizado.');
  };

  const handleResetCustomerCooldown = (customerId: string) => {
    setData((prev) => ({
      ...prev,
      customers: prev.customers.map((c) =>
        c.id === customerId ? { ...c, lastProximityAlertAt: undefined } : c
      ),
    }));
    showToast('Cooldown resetado', 'Este cliente já pode receber novo alerta de proximidade.');
  };

  const handleMoveCustomerOnRadar = (
    customerId: string,
    dxMeters: number,
    dyMeters: number,
    bypassCooldown = false
  ) => {
    const customer = data.customers.find((c) => c.id === customerId);
    if (!customer) return;

    const prevPos = data.radarPositions[customerId];
    const nextDist = vectorDistanceMeters(dxMeters, dyMeters);
    const isInside = nextDist <= data.proximityConfig.radiusMeters;
    const justEntered = isInside && (!prevPos?.wasInside || bypassCooldown);
    const cooldownBlocked =
      !bypassCooldown &&
      isCooldownActive(customer.lastProximityAlertAt, data.proximityConfig.cooldownMinutes);

    const shouldNotify =
      justEntered && customer.proximityOptIn && !cooldownBlocked;

    let alertMessage = '';
    if (shouldNotify) {
      const tpl =
        data.templates.find((t) => t.type === 'proximidade') ?? data.templates[0];
      const plan = data.plans.find((p) => p.id === customer.planId) ?? null;
      const partner = data.partners[0];
      alertMessage = interpolateTemplate(tpl.body, {
        customer,
        plan,
        stampsGoal: data.loyaltySettings.stampsGoal,
        distanceMeters: nextDist,
        couponCode: partner?.couponCode,
        partnerName: partner?.name,
        shopName: data.proximityConfig.shopName,
      });
    }

    setData((prev) => ({
      ...prev,
      radarPositions: {
        ...prev.radarPositions,
        [customerId]: {
          customerId,
          dxMeters,
          dyMeters,
          wasInside: isInside,
        },
      },
      customers: shouldNotify
        ? prev.customers.map((c) =>
            c.id === customerId
              ? { ...c, lastProximityAlertAt: new Date().toISOString() }
              : c
          )
        : prev.customers,
      notifications: shouldNotify
        ? [
            {
              id: makeId('not'),
              customerId: customer.id,
              customerName: customer.name,
              phone: customer.phone,
              type: 'proximidade' as NotificationType,
              title: `Você está a ${nextDist} m — Hora de lavar seu carro!`,
              message: alertMessage,
              distanceMeters: nextDist,
              channel: 'App + WhatsApp' as const,
              status: 'Enviado' as const,
              readByCustomer: false,
              ctaAction: 'agendar_lavagem' as const,
              createdAt: new Date().toISOString(),
            },
            ...prev.notifications,
          ].slice(0, 100)
        : prev.notifications,
    }));

    if (shouldNotify) {
      if (data.proximityConfig.soundAlert) playSoftAlertChime();

      if (
        data.proximityConfig.autoBrowserNotification &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        try {
          new Notification(`Notificação de lavagem (${nextDist} m) — ${data.proximityConfig.shopName}`, {
            body: `${customer.name} (${customer.plate}) entrou no raio de ${data.proximityConfig.radiusMeters} m e recebeu o aviso de lavagem.`,
          });
        } catch {
          // Ignore browser restrictions
        }
      }

      showToast(
        `Notificação de lavagem enviada: ${customer.name}`,
        `Entrou no raio (${nextDist} m)! Aviso entregue na aba Cliente e pronto no WhatsApp.`,
        {
          whatsappUrl: buildWhatsAppUrl(customer.phone, alertMessage),
          viewCustomerId: customer.id,
        }
      );
    } else if (justEntered && !customer.proximityOptIn) {
      showToast(
        'Cliente sem consentimento',
        `${customer.name} está a ${nextDist} m, mas o alerta de proximidade está pausado no cadastro.`
      );
    }
  };

  const handleCreateFinancialEntry = (input: Omit<FinancialEntry, 'id' | 'createdAt'>) => {
    const next: FinancialEntry = {
      ...input,
      id: makeId('fin'),
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({
      ...prev,
      financialEntries: [next, ...prev.financialEntries],
    }));
    showToast(
      input.type === 'receita' ? 'Receita registrada' : 'Despesa registrada',
      `${input.description} lançada no caixa.`
    );
  };

  const handleUpdateFinancialEntry = (id: string, input: Partial<FinancialEntry>) => {
    setData((prev) => ({
      ...prev,
      financialEntries: prev.financialEntries.map((item) =>
        item.id === id ? { ...item, ...input } : item
      ),
    }));
    showToast('Lançamento atualizado', 'Alterações salvas no controle financeiro.');
  };

  const handleDeleteFinancialEntry = (id: string) => {
    setData((prev) => ({
      ...prev,
      financialEntries: prev.financialEntries.filter((item) => item.id !== id),
    }));
    showToast('Lançamento excluído', 'Registro removido do caixa.');
  };

  const handleUpdateFinancialSettings = (next: FinancialSettings) => {
    setData((prev) => ({
      ...prev,
      financialSettings: next,
    }));
    showToast('Configurações financeiras salvas', 'Metas, taxas e recebimentos atualizados.');
  };

  const handleUpdateServicePricing = (next: ServicePricingConfig) => {
    setData((prev) => ({
      ...prev,
      servicePricing: next,
    }));
    showToast(
      'Tabela de preços atualizada',
      'Novos valores de carros, Uber e motos já estão ativos no app.'
    );
  };

  const openPriceEditor = (tab: PricingEditorTab) => {
    setPricingEditorTab(tab);
    setActiveSection('planos');
    window.setTimeout(() => {
      document
        .getElementById('tabela-precos-adm')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const handleCreateUberGroup = (
    draft: Omit<
      UberPartnerGroup,
      'id' | 'groupWashesCount' | 'leaderFreeWashesAvailable' | 'createdAt'
    >
  ) => {
    const newGroup: UberPartnerGroup = {
      ...draft,
      id: makeId('ug'),
      groupWashesCount: 0,
      leaderFreeWashesAvailable: 0,
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({
      ...prev,
      uberGroups: [newGroup, ...prev.uberGroups],
    }));
    showToast(
      'Grupo parceiro cadastrado',
      `${newGroup.groupName} (${newGroup.couponCode}) pronto para uso.`
    );
  };

  const handleUpdateUberGroup = (
    id: string,
    patch: Partial<UberPartnerGroup>
  ) => {
    setData((prev) => ({
      ...prev,
      uberGroups: prev.uberGroups.map((g) =>
        g.id === id ? { ...g, ...patch } : g
      ),
    }));
    showToast('Parceria atualizada', 'Dados do grupo parceiro salvos.');
  };

  const handleDeleteUberGroup = (id: string) => {
    setData((prev) => ({
      ...prev,
      uberGroups: prev.uberGroups.filter((g) => g.id !== id),
    }));
    showToast('Grupo removido', 'Parceria excluída da lista.');
  };

  const handleRecordUberGroupWash = (id: string) => {
    const current = data.uberGroups.find((g) => g.id === id);
    if (!current) return;
    const target = Math.max(1, current.washesTargetForLeaderFree || 10);
    const nextCount = (current.groupWashesCount || 0) + 1;
    const unlockedFree = nextCount % target === 0;
    setData((prev) => ({
      ...prev,
      uberGroups: prev.uberGroups.map((g) => {
        if (g.id !== id) return g;
        const gTarget = Math.max(1, g.washesTargetForLeaderFree || 10);
        const updatedCount = (g.groupWashesCount || 0) + 1;
        const earned = updatedCount % gTarget === 0 ? 1 : 0;
        return {
          ...g,
          groupWashesCount: updatedCount,
          leaderFreeWashesAvailable: (g.leaderFreeWashesAvailable || 0) + earned,
        };
      }),
    }));
    if (unlockedFree) {
      showToast(
        'Lavagem grátis desbloqueada!',
        `${current.leaderName} (${current.groupName}) ganhou 1 lavagem grátis!`
      );
    } else {
      showToast(
        'Lavagem do grupo registrada',
        `${current.groupName}: ${nextCount} lavagens no total.`
      );
    }
  };

  const handleRedeemUberLeaderFreeWash = (id: string) => {
    const current = data.uberGroups.find((g) => g.id === id);
    if (!current || (current.leaderFreeWashesAvailable || 0) <= 0) return;
    setData((prev) => ({
      ...prev,
      uberGroups: prev.uberGroups.map((g) =>
        g.id === id
          ? {
              ...g,
              leaderFreeWashesAvailable: Math.max(
                0,
                (g.leaderFreeWashesAvailable || 0) - 1
              ),
            }
          : g
      ),
    }));
    showToast(
      'Grátis do líder resgatada',
      `1 cortesia abatida para ${current.leaderName} (${current.groupName}).`
    );
  };

  const handleCreateInventoryItem = (input: Omit<InventoryItem, 'id' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    const newItem: InventoryItem = {
      ...input,
      id: makeId('inv'),
      updatedAt: now,
    };
    const initialMov: InventoryMovement | null =
      input.quantity > 0
        ? {
            id: makeId('mov'),
            itemId: newItem.id,
            itemName: newItem.name,
            type: 'entrada',
            quantity: input.quantity,
            previousQuantity: 0,
            newQuantity: input.quantity,
            unitCost: input.unitCost,
            reason: 'Cadastro inicial no estoque',
            createdAt: now,
          }
        : null;
    setData((prev) => ({
      ...prev,
      inventoryItems: [newItem, ...prev.inventoryItems],
      inventoryMovements: initialMov
        ? [initialMov, ...prev.inventoryMovements].slice(0, 300)
        : prev.inventoryMovements,
    }));
    showToast('Material cadastrado', `${newItem.name} adicionado ao estoque.`);
  };

  const handleUpdateInventoryItem = (id: string, patch: Partial<InventoryItem>) => {
    const now = new Date().toISOString();
    setData((prev) => ({
      ...prev,
      inventoryItems: prev.inventoryItems.map((it) =>
        it.id === id ? { ...it, ...patch, updatedAt: now } : it
      ),
    }));
    showToast('Material atualizado', 'Alterações salvas no estoque.');
  };

  const handleDeleteInventoryItem = (id: string) => {
    setData((prev) => ({
      ...prev,
      inventoryItems: prev.inventoryItems.filter((it) => it.id !== id),
    }));
    showToast('Material removido', 'Item excluído da lista de estoque.');
  };

  const handleRegisterInventoryMovement = (input: {
    itemId: string;
    type: InventoryMovementType;
    quantity: number;
    unitCost?: number;
    reason?: string;
    recordInFinance?: boolean;
  }) => {
    const target = data.inventoryItems.find((it) => it.id === input.itemId);
    if (!target) return;
    const now = new Date().toISOString();
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const previousQuantity = target.quantity;
    const newQuantity =
      input.type === 'entrada'
        ? round2(previousQuantity + input.quantity)
        : input.type === 'saida'
          ? round2(Math.max(0, previousQuantity - input.quantity))
          : round2(Math.max(0, input.quantity));
    const delta =
      input.type === 'ajuste'
        ? round2(newQuantity - previousQuantity)
        : round2(input.quantity);
    const effectiveCost =
      input.type === 'entrada' && input.unitCost !== undefined
        ? input.unitCost
        : target.unitCost;

    const movement: InventoryMovement = {
      id: makeId('mov'),
      itemId: target.id,
      itemName: target.name,
      type: input.type,
      quantity: delta,
      previousQuantity,
      newQuantity,
      unitCost: input.type === 'entrada' ? effectiveCost : undefined,
      reason: input.reason,
      createdAt: now,
    };

    const financeEntry: FinancialEntry | null =
      input.type === 'entrada' && input.recordInFinance && effectiveCost > 0
        ? {
            id: makeId('fin'),
            type: 'despesa',
            description: `Compra de ${target.name} (${String(input.quantity).replace('.', ',')} ${target.unit})`,
            category: 'Produto / Insumo',
            amount: Number((input.quantity * effectiveCost).toFixed(2)),
            date: formatTodayISO(),
            paymentMethod: 'PIX',
            status: 'Pago',
            notes: input.reason || 'Lançado automaticamente pela aba Estoque.',
            createdAt: now,
          }
        : null;

    setData((prev) => ({
      ...prev,
      inventoryItems: prev.inventoryItems.map((it) =>
        it.id === target.id
          ? {
              ...it,
              quantity: newQuantity,
              unitCost: input.type === 'entrada' ? effectiveCost : it.unitCost,
              updatedAt: now,
            }
          : it
      ),
      inventoryMovements: [movement, ...prev.inventoryMovements].slice(0, 300),
      financialEntries: financeEntry
        ? [financeEntry, ...prev.financialEntries]
        : prev.financialEntries,
    }));

    showToast(
      input.type === 'entrada'
        ? 'Entrada registrada'
        : input.type === 'saida'
          ? 'Saída registrada'
          : 'Saldo ajustado',
      financeEntry
        ? `${target.name} atualizado e despesa lançada no Caixa.`
        : `${target.name}: ${String(previousQuantity).replace('.', ',')} → ${String(newQuantity).replace('.', ',')} ${target.unit}.`
    );
  };

  const handleApplyInventoryBalance = (
    counts: Array<{ itemId: string; countedQuantity: number; reason?: string }>,
    generalReason?: string
  ) => {
    if (counts.length === 0) return;
    const now = new Date().toISOString();
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const countMap = new Map(counts.map((c) => [c.itemId, c]));

    setData((prev) => {
      const nextMovs: InventoryMovement[] = [];
      const nextItems = prev.inventoryItems.map((it) => {
        const match = countMap.get(it.id);
        if (!match) return it;
        const counted = round2(Math.max(0, match.countedQuantity));
        const diff = round2(counted - it.quantity);
        if (diff === 0) return it;
        nextMovs.push({
          id: makeId('mov'),
          itemId: it.id,
          itemName: it.name,
          type: 'ajuste',
          quantity: diff,
          previousQuantity: it.quantity,
          newQuantity: counted,
          reason: match.reason || generalReason || 'Balanço de materiais',
          createdAt: now,
        });
        return { ...it, quantity: counted, updatedAt: now };
      });
      return {
        ...prev,
        inventoryItems: nextItems,
        inventoryMovements: [...nextMovs, ...prev.inventoryMovements].slice(0, 300),
      };
    });

    showToast(
      'Balanço concluído',
      `${counts.length} material(is) conferido(s) e salvo(s) no histórico.`
    );
  };

  const handleImportReceiptToFinance = (receipt: ServiceReceipt) => {
    if (data.financialEntries.some((e) => e.referenceId === receipt.id)) {
      showToast('Recibo já lançado', `${receipt.receiptNumber} já consta no caixa.`);
      return;
    }
    const isUber = receipt.serviceName.toLowerCase().includes('uber');
    const entry: FinancialEntry = {
      id: makeId('fin'),
      type: 'receita',
      description: `${receipt.serviceName} — ${receipt.customerName}`,
      category: isUber ? 'Uber' : 'Avulso & Extras',
      amount: Number(receipt.totalPrice.toFixed(2)),
      date: receipt.issuedAt.slice(0, 10),
      paymentMethod: receipt.paymentMethod,
      status: 'Pago',
      referenceId: receipt.id,
      notes: `Importado do recibo ${receipt.receiptNumber}.`,
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({
      ...prev,
      financialEntries: [entry, ...prev.financialEntries],
    }));
    showToast('Recibo lançado no caixa', `${receipt.receiptNumber} adicionado às receitas.`);
  };

  const insideRadiusCount = data.customers.filter((c) => {
    const p = data.radarPositions[c.id];
    if (!p) return false;
    return vectorDistanceMeters(p.dxMeters, p.dyMeters) <= data.proximityConfig.radiusMeters;
  }).length;

  const currentNavLabel =
    appMode === 'cliente'
      ? 'Área do Cliente'
      : (NAV_ITEMS.find((i) => i.id === activeSection)?.label ?? 'Visão geral');

  const savedTimeLabel = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const handleAdminLogout = async () => {
    const token = adminTokenRef.current;
    setAdminToken(null);
    setBackupModalOpen(false);
    setShareAppModalOpen(false);
    await logoutAdminSession(token);
  };

  // Show loading screen briefly while checking auth mode
  if (!authLoaded) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center gap-3 text-white p-6">
        <AnimatedOwlLogo size={54} tone="light" />
        <p className="text-sm font-medium text-slate-300">Carregando Coruja Lava Jato...</p>
      </div>
    );
  }

  // Public /cliente link when NOT logged in as admin
  if (appMode === 'cliente' && !adminToken) {
    const fallbackSeed = createSeedData();
    const pubPlans = publicPortalMeta?.plans?.length ? publicPortalMeta.plans : fallbackSeed.plans;
    const pubExtra = publicPortalMeta?.extraServices?.length
      ? publicPortalMeta.extraServices
      : fallbackSeed.extraServices;
    const pubPartners = publicPortalMeta?.partners ?? fallbackSeed.partners;
    const pubProximity = publicPortalMeta?.proximityConfig ?? fallbackSeed.proximityConfig;
    const pubLoyalty = publicPortalMeta?.loyaltySettings ?? fallbackSeed.loyaltySettings;
    const pubFinancial = {
      ...fallbackSeed.financialSettings,
      ...(publicPortalMeta?.financialSettings ?? {}),
    };
    const pubServicePricing = mergeServicePricing(publicPortalMeta?.servicePricing);

    if (!publicSession) {
      return (
        <CustomerPortalAuthGate
          shopName={pubProximity.shopName}
          onVerified={(session) => setPublicSession(session)}
          onGoToAdmin={() => navigateMode('adm')}
        />
      );
    }

    const pubCustomer = publicSession.customer;
    const pubTheme = getScreenThemePalette(pubCustomer.planId ?? 'gestao', pubPlans);

    const submitPublicBooking = async (booking: {
      service: string;
      price: number;
      date: string;
      time: string;
      notes?: string;
      bookingSource: string;
      coveredByPlan?: boolean;
      depositRequired?: boolean;
      depositPercent?: number;
      depositAmount?: number;
      remainingAmount?: number;
      depositPaid?: boolean;
      depositPaymentMethod?: PaymentMethod;
    }) => {
      try {
        const useAutoPix =
          mercadoPagoConfigured &&
          !booking.coveredByPlan &&
          booking.price > 0 &&
          booking.depositPaymentMethod === 'PIX';

        if (useAutoPix) {
          const pixRes = await fetch('/api/public/payments/mercadopago/pix', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              customerId: pubCustomer.id,
              phone: publicSession.phone,
              plate: publicSession.plate,
              service: booking.service,
              price: booking.price,
              date: booking.date,
              time: booking.time,
              notes: booking.notes,
              bookingSource: booking.bookingSource,
            }),
          });
          const pixBody = (await pixRes.json().catch(() => ({}))) as Partial<ActiveMercadoPagoPix> & {
            error?: string;
          };
          if (!pixRes.ok || !pixBody.paymentId) {
            showToast(
              'Não foi possível gerar o PIX',
              pixBody.error ?? 'Tente novamente em instantes.'
            );
            return;
          }
          setActivePixPayment({
            paymentId: pixBody.paymentId,
            amount: pixBody.amount ?? Number((booking.price * 0.5).toFixed(2)),
            remainingAmount:
              pixBody.remainingAmount ?? Number((booking.price * 0.5).toFixed(2)),
            totalPrice: pixBody.totalPrice ?? booking.price,
            service: pixBody.service ?? booking.service,
            date: pixBody.date ?? booking.date,
            time: pixBody.time ?? booking.time,
            arrivalDeadlineTime: pixBody.arrivalDeadlineTime ?? booking.time,
            qrCode: pixBody.qrCode ?? '',
            qrCodeBase64: pixBody.qrCodeBase64 ?? '',
            ticketUrl: pixBody.ticketUrl,
            expiresAt: pixBody.expiresAt,
          });
          return;
        }

        const res = await fetch('/api/public/appointments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customerId: pubCustomer.id,
            phone: publicSession.phone,
            plate: publicSession.plate,
            ...booking,
          }),
        });
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
          appointment?: Appointment;
        };
        if (!res.ok || !body.appointment) {
          showToast('Não foi possível agendar', body.error ?? 'Tente novamente em instantes.');
          return;
        }
        setPublicSession((prev) =>
          prev
            ? { ...prev, appointments: [body.appointment!, ...prev.appointments] }
            : prev
        );
        showToast('Agendamento enviado!', `${booking.service} em ${formatDateBR(booking.date)} às ${booking.time}.`);
      } catch {
        showToast('Sem conexão', 'Verifique sua internet e tente novamente.');
      }
    };

    return (
      <div
        className="min-h-screen text-slate-900 flex flex-col"
        style={{ backgroundColor: pubTheme.canvasBg }}
      >
        <header
          className="sticky top-0 z-20 min-h-[60px] pt-[env(safe-area-inset-top)] backdrop-blur-sm border-b px-4 sm:px-6 flex items-center justify-between gap-2"
          style={{
            backgroundColor: pubTheme.headerBg,
            borderColor: pubTheme.headerBorder,
          }}
        >
          <span className="inline-flex items-center gap-2 font-display text-sm sm:text-base font-semibold text-slate-900">
            <AnimatedOwlLogo size={30} tone="dark" showSparkles={false} />
            <span className="truncate">{pubProximity.shopName}</span>
          </span>
          <div className="flex items-center gap-2">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={() => navigateMode('adm')}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Área do Dono
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 py-5 max-w-6xl w-full mx-auto pb-[calc(3rem+env(safe-area-inset-bottom))]">
          <CustomerPortalView
            isPublicCustomerMode
            publicAuth={{ phone: publicSession.phone, plate: publicSession.plate }}
            onPublicLogout={() => setPublicSession(null)}
            customers={[pubCustomer]}
            selectedCustomerId={pubCustomer.id}
            onSelectCustomer={() => undefined}
            appointments={publicSession.appointments}
            receipts={publicSession.receipts}
            extraServices={pubExtra}
            plans={pubPlans}
            partners={pubPartners}
            notifications={publicSession.notifications}
            proximityConfig={pubProximity}
            radarPositions={
              publicSession.radarPosition
                ? { [pubCustomer.id]: publicSession.radarPosition }
                : {}
            }
            loyaltySettings={pubLoyalty}
            financialSettings={pubFinancial}
            servicePricing={pubServicePricing}
            onBookClubAppointment={(input) =>
              void submitPublicBooking({
                service: input.service,
                price: input.price,
                date: input.date,
                time: input.time,
                notes: input.notes,
                bookingSource: 'clube',
                coveredByPlan: input.coveredByPlan,
                depositRequired: input.depositRequired,
                depositPercent: input.depositPercent,
                depositAmount: input.depositAmount,
                remainingAmount: input.remainingAmount,
                depositPaid: input.depositPaid,
                depositPaymentMethod: input.depositPaymentMethod,
              })
            }
            onBookMoto={(payload) =>
              void submitPublicBooking({
                service: payload.service.startsWith('Moto') ? payload.service : `Moto · ${payload.service}`,
                price: payload.price,
                date: payload.date,
                time: payload.time,
                notes: payload.notes,
                bookingSource: 'clube',
                coveredByPlan: payload.coveredByPlan,
                depositRequired: payload.depositRequired,
                depositPercent: payload.depositPercent,
                depositAmount: payload.depositAmount,
                remainingAmount: payload.remainingAmount,
                depositPaid: payload.depositPaid,
                depositPaymentMethod: payload.depositPaymentMethod,
              })
            }
            onCreateWalkInOrder={(payload) =>
              void submitPublicBooking({
                service: payload.serviceSummaryName || 'Serviço avulso',
                price: payload.totalPrice,
                date: formatTodayISO(),
                time: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
                notes: payload.notes,
                bookingSource: 'balcao',
                depositRequired: payload.depositRequired,
                depositPercent: payload.depositPercent,
                depositAmount: payload.depositAmount,
                remainingAmount: payload.remainingAmount,
                depositPaid: payload.depositPaid,
                depositPaymentMethod: payload.depositPaymentMethod,
              })
            }
            onOpenReceipt={(appointmentId) => {
              const found = publicSession.receipts.find((r) => r.appointmentId === appointmentId);
              if (found) setActiveReceiptModal(found);
            }}
            onOpenQrCard={() => setActiveQrCardCustomerId(pubCustomer.id)}
            onMarkNotificationRead={(notifId) => {
              setPublicSession((prev) =>
                prev
                  ? {
                      ...prev,
                      notifications: prev.notifications.map((n) =>
                        n.id === notifId ? { ...n, readByCustomer: true } : n
                      ),
                    }
                  : prev
              );
              void fetch('/api/public/notifications/read', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  customerId: pubCustomer.id,
                  phone: publicSession.phone,
                  plate: publicSession.plate,
                  notificationId: notifId,
                }),
              }).catch(() => undefined);
            }}
            onMarkAllNotificationsRead={() => {
              setPublicSession((prev) =>
                prev
                  ? {
                      ...prev,
                      notifications: prev.notifications.map((n) => ({
                        ...n,
                        readByCustomer: true,
                      })),
                    }
                  : prev
              );
              void fetch('/api/public/notifications/read', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  customerId: pubCustomer.id,
                  phone: publicSession.phone,
                  plate: publicSession.plate,
                }),
              }).catch(() => undefined);
            }}
            onMoveCustomerOnRadar={(_cid, dxMeters, dyMeters) => {
              void fetch('/api/public/customer-location', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  customerId: pubCustomer.id,
                  phone: publicSession.phone,
                  plate: publicSession.plate,
                  dxMeters,
                  dyMeters,
                }),
              })
                .then(async (r) => (r.ok ? r.json() : null))
                .then((resData: { radarPosition?: AppData['radarPositions'][string] } | null) => {
                  if (resData?.radarPosition) {
                    setPublicSession((prev) =>
                      prev ? { ...prev, radarPosition: resData.radarPosition! } : prev
                    );
                  }
                })
                .catch(() => undefined);
            }}
            onUpgradePlan={() => {
              showToast('Solicitação de plano', 'Fale com o lava jato pelo WhatsApp para ativar ou trocar seu plano.');
            }}
            onRedeemPartnerCoupon={() => {
              showToast('Cupom copiado', 'Apresente este cupom no parceiro junto com seu cartão fidelidade.');
            }}
          />
        </main>

        <OfflineIndicator />

        {toast && (
          <div
            className="fixed bottom-6 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm bg-slate-950 text-white rounded-xl border border-slate-800 shadow-xl p-4"
            role="status"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">{toast.title}</p>
                <p className="text-xs text-slate-300 mt-1">{toast.message}</p>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Fechar aviso"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {activeReceiptModal && (
          <ReceiptModal
            key={activeReceiptModal.id}
            receipt={activeReceiptModal}
            canEdit={false}
            onClose={() => setActiveReceiptModal(null)}
            onSave={() => undefined}
          />
        )}

        {activePixPayment && (
          <MercadoPagoPixModal
            pix={activePixPayment}
            auth={{
              customerId: pubCustomer.id,
              phone: publicSession.phone,
              plate: publicSession.plate,
            }}
            onApproved={(appointment) => {
              setPublicSession((prev) => {
                if (!prev) return prev;
                const exists = prev.appointments.some((a) => a.id === appointment.id);
                return exists
                  ? prev
                  : { ...prev, appointments: [appointment, ...prev.appointments] };
              });
              showToast(
                'Sinal de 50% confirmado!',
                `${appointment.service} em ${formatDateBR(appointment.date)} às ${appointment.time}.`
              );
            }}
            onClose={() => setActivePixPayment(null)}
          />
        )}

        {activeQrCardCustomerId && (
          <PrintableLoyaltyCardModal
            customer={pubCustomer}
            loyaltySettings={pubLoyalty}
            proximityConfig={pubProximity}
            canStamp={false}
            onClose={() => setActiveQrCardCustomerId(null)}
            onAddStamp={() => undefined}
            onRedeemReward={() => undefined}
          />
        )}
      </div>
    );
  }

  // Protected Admin Area login / first-run setup gate
  if (!adminToken) {
    return (
      <AdminAuthGate
        configured={authConfigured}
        mode={authMode}
        onAuthenticated={(token, mode) => {
          setAdminToken(token);
          setAuthConfigured(true);
          setAuthMode(mode);
          navigateMode('adm');
        }}
        onGoToCustomerPortal={() => navigateMode('cliente')}
      />
    );
  }

  return (
    <div
      className="min-h-screen text-slate-900 flex transition-colors duration-200"
      style={{ backgroundColor: themePalette.canvasBg }}
    >
      {/* Desktop Sidebar (shown in ADM mode) */}
      {appMode === 'adm' && (
        <aside
          className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 z-30 border-r transition-colors duration-200"
          style={{
            backgroundColor: themePalette.sidebarBg,
            borderColor: themePalette.sidebarBorder,
            color: themePalette.sidebarText,
          }}
        >
          <div
            className="h-16 px-6 flex items-center border-b"
            style={{ borderColor: themePalette.sidebarBorder }}
          >
            <button
              type="button"
              onClick={() => setActiveSection('dashboard')}
              className="flex items-center gap-2.5 font-display text-lg font-semibold text-white tracking-tight whitespace-nowrap shrink-0 cursor-pointer"
            >
              <AnimatedOwlLogo size={36} tone="light" showSparkles={false} />
              <span>Coruja Lava Jato</span>
            </button>
          </div>

          <nav className="flex-1 px-3 py-5 space-y-1" aria-label="Navegação principal">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  style={
                    active
                      ? {
                          backgroundColor: themePalette.sidebarActiveBg,
                          color: themePalette.sidebarActiveText,
                        }
                      : { color: themePalette.sidebarText }
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Database Status, Sync Queue & Backup/Security */}
          <div
            className="px-5 py-4 border-t text-xs space-y-2"
            style={{ borderColor: themePalette.sidebarBorder }}
          >
            <div className="flex items-center justify-between gap-2 text-white/90 font-medium">
              <span className="inline-flex items-center gap-2 min-w-0">
                <Database className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {pendingOpsCount > 0
                    ? `${pendingOpsCount} pendente(s)`
                    : dbState === 'saving'
                      ? 'Sincronizando...'
                      : dbState === 'connected'
                        ? `Sincronizado${savedTimeLabel ? ` (${savedTimeLabel})` : ''}`
                        : dbState === 'loading'
                          ? 'Conectando...'
                          : 'Modo offline'}
                </span>
              </span>
              <button
                type="button"
                onClick={() => void handleSyncNow().catch(() => undefined)}
                title="Atualizar agora"
                className="p-1 rounded-md text-white/75 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${dbState === 'saving' ? 'animate-spin' : ''}`} />
              </button>
            </div>
            <p className="opacity-75 tabular-nums">
              {data.customers.length} clientes · {data.appointments.length} agendamentos
            </p>
            <div className="flex flex-col gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => setShareAppModalOpen(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 min-h-[34px] px-2.5 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-semibold text-white cursor-pointer transition-colors"
              >
                <Smartphone className="w-3.5 h-3.5" />
                Enviar App p/ Celulares
              </button>
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setBackupModalOpen(true)}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-white/85 hover:text-white hover:underline cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Backup e Senha
                </button>
                <button
                  type="button"
                  onClick={() => void handleAdminLogout()}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-white/70 hover:text-rose-200 cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                  Sair
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* Main Content Shell */}
      <div className={`flex-1 flex flex-col min-w-0 ${appMode === 'adm' ? 'lg:pl-64' : ''}`}>
        {/* Compact Top Header Bar with clean ADM / Cliente switcher */}
        <header
          className="sticky top-0 z-20 min-h-[60px] pt-[env(safe-area-inset-top)] backdrop-blur-sm border-b px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4 transition-colors duration-200"
          style={{
            backgroundColor: themePalette.headerBg,
            borderColor: themePalette.headerBorder,
          }}
        >
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 sm:gap-2 font-display text-sm sm:text-base font-semibold text-slate-900 whitespace-nowrap shrink-0 ${
                appMode === 'adm' ? 'lg:hidden' : ''
              }`}
            >
              <AnimatedOwlLogo size={30} tone="dark" showSparkles={false} />
              <span className="truncate max-w-[125px] sm:max-w-none">Coruja Lava Jato</span>
            </span>
            <span
              className={`text-slate-300 hidden sm:inline ${appMode === 'adm' ? 'lg:hidden' : ''}`}
              aria-hidden="true"
            >
              /
            </span>
            <span className="text-sm font-medium text-slate-700 truncate hidden sm:inline">
              {currentNavLabel}
            </span>
          </div>

          {/* Center-Right: Clean ADM / Cliente Mode Tabs & PWA Install */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <PWAInstallButton variant="header" />

            <div
              className="flex items-center gap-1 p-1 bg-slate-200/80 rounded-lg"
              role="tablist"
              aria-label="Modo de visualização"
            >
              <button
                type="button"
                role="tab"
                aria-selected={appMode === 'adm'}
                onClick={() => navigateMode('adm')}
                className={`inline-flex items-center justify-center gap-1 min-h-[38px] sm:min-h-[34px] px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  appMode === 'adm'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                ADM
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={appMode === 'cliente'}
                onClick={() => navigateMode('cliente')}
                className={`inline-flex items-center justify-center gap-1 min-h-[38px] sm:min-h-[34px] px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  appMode === 'cliente'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <UserCircle2 className="w-3.5 h-3.5" />
                Cliente
                {unreadCustomerAlertsTotal > 0 ? ` (${unreadCustomerAlertsTotal})` : ''}
              </button>
            </div>

            {appMode === 'adm' && (
              <>
                <button
                  type="button"
                  onClick={() => setShareAppModalOpen(true)}
                  aria-label="Enviar App para celulares"
                  title="Enviar App para celulares (QR Code e WhatsApp)"
                  className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] px-2 rounded-lg border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 cursor-pointer lg:hidden"
                >
                  <Smartphone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setBackupModalOpen(true)}
                  aria-label="Backup e Segurança"
                  title={
                    pendingOpsCount > 0
                      ? `${pendingOpsCount} alteração(ões) pendente(s)`
                      : 'Backup, link do cliente e senha'
                  }
                  className="relative inline-flex items-center justify-center min-h-[38px] min-w-[38px] px-2 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer lg:hidden"
                >
                <ShieldCheck className="w-4 h-4" />
                {pendingOpsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center">
                    {pendingOpsCount}
                  </span>
                )}
              </button>
              </>
            )}

            {appMode === 'adm' && (
              <button
                type="button"
                onClick={() => {
                  setActiveSection('agendamentos');
                  setCreateApptModalOpen(true);
                }}
                className={`hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${themePalette.primaryBtn}`}
              >
                <CalendarPlus className="w-4 h-4" />
                <span>Agendar</span>
              </button>
            )}
          </div>
        </header>

        {/* Active View */}
        <main className={`flex-1 px-4 sm:px-6 lg:px-8 py-5 max-w-7xl w-full mx-auto space-y-6 ${appMode === 'adm' ? 'pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-10' : 'pb-[calc(3rem+env(safe-area-inset-bottom))]'}`}>
          {appMode === 'cliente' ? (
            <CustomerPortalView
              customers={data.customers}
              selectedCustomerId={portalCustomer?.id ?? ''}
              onSelectCustomer={setPortalCustomerId}
              appointments={data.appointments}
              receipts={data.receipts}
              extraServices={data.extraServices}
              plans={data.plans}
              partners={data.partners}
              notifications={data.notifications}
              proximityConfig={data.proximityConfig}
              radarPositions={data.radarPositions}
              loyaltySettings={data.loyaltySettings}
              financialSettings={data.financialSettings}
              servicePricing={data.servicePricing}
              onBookClubAppointment={handleBookClubAppointment}
              onBookMoto={handleBookMoto}
              onCreateWalkInOrder={handleCreateWalkInOrder}
              onOpenReceipt={handleOpenOrCreateReceipt}
              onOpenQrCard={(customerId) => setActiveQrCardCustomerId(customerId)}
              onMarkNotificationRead={handleMarkNotificationRead}
              onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
              onMoveCustomerOnRadar={handleMoveCustomerOnRadar}
              onUpgradePlan={handleAssignCustomerPlan}
              onRedeemPartnerCoupon={handleRedeemPartnerCoupon}
            />
          ) : (
            <>
              {/* Plan Screen Color Switcher Bar inside ADM */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-900/10">
                <p className="text-xs font-medium text-slate-600">
                  Cor da tela por plano:{' '}
                  <strong className="text-slate-900">{themePalette.label}</strong>
                </p>
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  <button
                    type="button"
                    onClick={() => handleSelectScreenTheme('gestao')}
                    className={`min-h-[44px] sm:min-h-[34px] px-4 sm:px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                      data.activeScreenTheme === 'gestao'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Padrão
                  </button>
                  {rankedPlans.map((plan, idx) => {
                    const active = data.activeScreenTheme === plan.id;
                    const activeStyle =
                      plan.colorKey === 'gold'
                        ? 'bg-amber-700 text-white border-amber-700'
                        : plan.colorKey === 'emerald'
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-sky-600 text-white border-sky-600';
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => handleSelectScreenTheme(plan.id)}
                        className={`min-h-[44px] sm:min-h-[34px] px-4 sm:px-3 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                          active
                            ? activeStyle
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {idx + 1}º {plan.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {activeSection === 'dashboard' && (
                <DashboardView
                  customers={data.customers}
                  appointments={data.appointments}
                  receipts={data.receipts}
                  plans={data.plans}
                  partners={data.partners}
                  notifications={data.notifications}
                  proximityConfig={data.proximityConfig}
                  loyaltySettings={data.loyaltySettings}
                  themePalette={themePalette}
                  onNavigate={setActiveSection}
                  onNewAppointment={() => {
                    setActiveSection('agendamentos');
                    setCreateApptModalOpen(true);
                  }}
                  onUpdateAppointmentStatus={handleUpdateAppointmentStatus}
                  onNotifyCarReady={handleNotifyCarReady}
                  onOpenReceipt={handleOpenOrCreateReceipt}
                  onSendBirthdayGift={handleSendBirthdayGift}
                  onLogWhatsApp={logWhatsApp}
                  insideRadiusCount={insideRadiusCount}
                  lowStockCount={
                    data.inventoryItems.filter((it) => it.quantity <= it.minQuantity).length
                  }
                  onOpenBackupSecurity={() => setBackupModalOpen(true)}
                />
              )}

              {activeSection === 'agendamentos' && (
                <AppointmentsView
                  appointments={data.appointments}
                  receipts={data.receipts}
                  customers={data.customers}
                  plans={data.plans}
                  proximityConfig={data.proximityConfig}
                  loyaltySettings={data.loyaltySettings}
                  financialSettings={data.financialSettings}
                  servicePricing={data.servicePricing}
                  themePalette={themePalette}
                  isCreateModalOpen={createApptModalOpen}
                  onOpenCreateModal={() => setCreateApptModalOpen(true)}
                  onCloseCreateModal={() => setCreateApptModalOpen(false)}
                  onCreateAppointment={handleCreateAppointment}
                  onUpdateAppointment={handleUpdateAppointment}
                  onUpdateStatus={handleUpdateAppointmentStatus}
                  onConfirmAppointment={handleConfirmAppointment}
                  onMarkNoShow={handleMarkAppointmentNoShow}
                  onNotifyCarReady={handleNotifyCarReady}
                  onOpenReceipt={handleOpenOrCreateReceipt}
                  onDeleteAppointment={handleDeleteAppointment}
                  onLogWhatsApp={logWhatsApp}
                />
              )}

              {activeSection === 'avulso' && (
                <WalkInServicesView
                  mode="adm"
                  customers={data.customers}
                  appointments={data.appointments}
                  extraServices={data.extraServices}
                  proximityConfig={data.proximityConfig}
                  financialSettings={data.financialSettings}
                  servicePricing={data.servicePricing}
                  themePalette={themePalette}
                  onCreateWalkInOrder={handleCreateWalkInOrder}
                  onCreateExtraService={handleCreateExtraService}
                  onUpdateExtraService={handleUpdateExtraService}
                  onDeleteExtraService={handleDeleteExtraService}
                  onOpenScanner={() => setScannerModalOpen(true)}
                  onOpenQrCard={(customerId) => setActiveQrCardCustomerId(customerId)}
                  onNavigateToPlans={() => setActiveSection('planos')}
                  onEditPrices={() => openPriceEditor('carros')}
                />
              )}

              {activeSection === 'categorias' && (
                <VehicleCategoriesView
                  mode="adm"
                  customers={data.customers}
                  extraServices={data.extraServices}
                  servicePricing={data.servicePricing}
                  themePalette={themePalette}
                  onOpenWalkIn={() => setActiveSection('avulso')}
                  onOpenUber={() => setActiveSection('uber')}
                />
              )}

              {activeSection === 'uber' && (
                <UberView
                  mode="adm"
                  customers={data.customers}
                  appointments={data.appointments}
                  extraServices={data.extraServices}
                  proximityConfig={data.proximityConfig}
                  financialSettings={data.financialSettings}
                  servicePricing={data.servicePricing}
                  themePalette={themePalette}
                  uberGroups={data.uberGroups}
                  onCreateWalkInOrder={handleCreateWalkInOrder}
                  onOpenReceipt={handleOpenOrCreateReceipt}
                  onOpenScanner={() => setScannerModalOpen(true)}
                  onOpenQrCard={(customerId) => setActiveQrCardCustomerId(customerId)}
                  onOpenCategories={() => setActiveSection('categorias')}
                  onEditPrices={() => openPriceEditor('uber')}
                  onCreateUberGroup={handleCreateUberGroup}
                  onUpdateUberGroup={handleUpdateUberGroup}
                  onDeleteUberGroup={handleDeleteUberGroup}
                  onRecordUberGroupWash={handleRecordUberGroupWash}
                  onRedeemUberLeaderFreeWash={handleRedeemUberLeaderFreeWash}
                />
              )}

              {activeSection === 'motos' && (
                <MotosView
                  mode="adm"
                  customers={data.customers}
                  appointments={data.appointments}
                  proximityConfig={data.proximityConfig}
                  financialSettings={data.financialSettings}
                  servicePricing={data.servicePricing}
                  themePalette={themePalette}
                  onBookMoto={handleBookMoto}
                  onOpenReceipt={handleOpenOrCreateReceipt}
                  onEditPrices={() => openPriceEditor('motos')}
                />
              )}

              {activeSection === 'clientes' && (
                <CustomersView
                  customers={data.customers}
                  appointments={data.appointments}
                  plans={data.plans}
                  loyaltySettings={data.loyaltySettings}
                  proximityConfig={data.proximityConfig}
                  servicePricing={data.servicePricing}
                  themePalette={themePalette}
                  onCreateCustomer={handleCreateCustomer}
                  onUpdateCustomer={handleUpdateCustomer}
                  onDeleteCustomer={handleDeleteCustomer}
                  onAddStamp={handleAddStamp}
                  onLogWhatsApp={logWhatsApp}
                />
              )}

              {activeSection === 'fidelidade' && (
                <LoyaltyPartnersView
                  customers={data.customers}
                  partners={data.partners}
                  plans={data.plans}
                  loyaltySettings={data.loyaltySettings}
                  proximityConfig={data.proximityConfig}
                  onAddStamp={handleAddStamp}
                  onRedeemReward={handleRedeemReward}
                  onUpdateLoyaltySettings={handleUpdateLoyaltySettings}
                  onCreatePartner={handleCreatePartner}
                  onUpdatePartner={handleUpdatePartner}
                  onDeletePartner={handleDeletePartner}
                  onRedeemPartnerCoupon={handleRedeemPartnerCoupon}
                  onOpenScanner={() => setScannerModalOpen(true)}
                  onOpenQrCard={(customerId) => setActiveQrCardCustomerId(customerId)}
                  onLogWhatsApp={logWhatsApp}
                />
              )}

              {activeSection === 'planos' && (
                <PlansView
                  plans={data.plans}
                  customers={data.customers}
                  proximityConfig={data.proximityConfig}
                  financialSettings={data.financialSettings}
                  servicePricing={data.servicePricing}
                  activeScreenTheme={data.activeScreenTheme}
                  themePalette={themePalette}
                  initialPricingTab={pricingEditorTab}
                  onSelectScreenTheme={handleSelectScreenTheme}
                  onUpdatePlan={handleUpdatePlan}
                  onUpdateServicePricing={handleUpdateServicePricing}
                  onAssignCustomerPlan={handleAssignCustomerPlan}
                  onLogWhatsApp={logWhatsApp}
                />
              )}

              {activeSection === 'financeiro' && (
                <FinanceView
                  entries={data.financialEntries}
                  settings={data.financialSettings}
                  customers={data.customers}
                  plans={data.plans}
                  receipts={data.receipts}
                  managementPhone={data.proximityConfig.managementPhone ?? ''}
                  themePalette={themePalette}
                  onCreateEntry={handleCreateFinancialEntry}
                  onUpdateEntry={handleUpdateFinancialEntry}
                  onDeleteEntry={handleDeleteFinancialEntry}
                  onUpdateSettings={handleUpdateFinancialSettings}
                  onUpdateManagementPhone={(phone) =>
                    handleUpdateProximityConfig({
                      ...data.proximityConfig,
                      managementPhone: phone,
                    })
                  }
                  onImportReceipt={handleImportReceiptToFinance}
                />
              )}

              {activeSection === 'estoque' && (
                <InventoryView
                  items={data.inventoryItems}
                  movements={data.inventoryMovements}
                  themePalette={themePalette}
                  onCreateItem={handleCreateInventoryItem}
                  onUpdateItem={handleUpdateInventoryItem}
                  onDeleteItem={handleDeleteInventoryItem}
                  onRegisterMovement={handleRegisterInventoryMovement}
                  onApplyBalance={handleApplyInventoryBalance}
                />
              )}

              {activeSection === 'proximidade' && (
                <ProximityWhatsAppView
                  customers={data.customers}
                  plans={data.plans}
                  partners={data.partners}
                  templates={data.templates}
                  notifications={data.notifications}
                  proximityConfig={data.proximityConfig}
                  radarPositions={data.radarPositions}
                  loyaltySettings={data.loyaltySettings}
                  onUpdateProximityConfig={handleUpdateProximityConfig}
                  onMoveCustomerOnRadar={handleMoveCustomerOnRadar}
                  onUpdateTemplate={handleUpdateTemplate}
                  onLogWhatsApp={logWhatsApp}
                  onMarkNotificationSent={handleMarkNotificationSent}
                  onResetCustomerCooldown={handleResetCustomerCooldown}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (ADM only): 4 fixed large buttons */}
      {appMode === 'adm' && (
        <nav
          className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 gap-1 px-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 shadow-[0_-4px_20px_rgba(15,23,42,0.08)]"
          aria-label="Navegação inferior do dono"
        >
          {MOBILE_BOTTOM_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`min-h-[64px] px-1 py-2 rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-bold leading-tight text-center transition-colors cursor-pointer ${
                  active
                    ? `${themePalette.accentText} bg-sky-50 ring-1 ring-sky-200/80`
                    : 'text-slate-700 hover:bg-slate-50 active:bg-slate-100'
                }`}
              >
                <Icon className="w-6 h-6 shrink-0" />
                <span className="leading-none">{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Offline Connectivity Indicator */}
      <OfflineIndicator />

      {/* Live Toast Feedback */}
      {toast && (
        <div
          className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-6 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm bg-slate-950 text-white rounded-xl border border-slate-800 shadow-xl p-4"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">{toast.title}</p>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                {toast.message}
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-2.5">
                {toast.receiptAppointmentId && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = toast.receiptAppointmentId!;
                      setToast(null);
                      handleOpenOrCreateReceipt(targetId);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Ver recibo
                  </button>
                )}
                {toast.qrCardCustomerId && (
                  <button
                    type="button"
                    onClick={() => {
                      const targetCustomerId = toast.qrCardCustomerId!;
                      setToast(null);
                      setActiveQrCardCustomerId(targetCustomerId);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    Cartão QR
                  </button>
                )}
                {toast.viewCustomerId && (
                  <button
                    type="button"
                    onClick={() => {
                      setPortalCustomerId(toast.viewCustomerId!);
                      setAppMode('cliente');
                      setToast(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-500 cursor-pointer"
                  >
                    <UserCircle2 className="w-3.5 h-3.5" />
                    Abrir aba Cliente
                  </button>
                )}
                {toast.whatsappUrl && (
                  <a
                    href={toast.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-1 text-slate-400 hover:text-white cursor-pointer shrink-0"
              aria-label="Fechar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Printable & Shareable Receipt Modal */}
      {activeReceiptModal && (
        <ReceiptModal
          key={activeReceiptModal.id}
          receipt={activeReceiptModal}
          canEdit={appMode === 'adm'}
          onClose={() => setActiveReceiptModal(null)}
          onSave={handleSaveReceipt}
        />
      )}

      {/* Printable Scannable 10-Wash Loyalty Card Modal */}
      {activeQrCardCustomerId && (() => {
        const cardCustomer = data.customers.find((c) => c.id === activeQrCardCustomerId);
        if (!cardCustomer) return null;
        return (
          <PrintableLoyaltyCardModal
            customer={cardCustomer}
            loyaltySettings={data.loyaltySettings}
            proximityConfig={data.proximityConfig}
            canStamp={appMode === 'adm'}
            onClose={() => setActiveQrCardCustomerId(null)}
            onAddStamp={handleAddStamp}
            onRedeemReward={handleRedeemReward}
          />
        );
      })()}

      {/* ADM Camera / USB / Code Scanner Modal */}
      {scannerModalOpen && (
        <LoyaltyScannerModal
          customers={data.customers}
          loyaltySettings={data.loyaltySettings}
          onClose={() => setScannerModalOpen(false)}
          onAddStamp={handleAddStamp}
          onRedeemReward={handleRedeemReward}
          onOpenCard={(customerId) => {
            setScannerModalOpen(false);
            setActiveQrCardCustomerId(customerId);
          }}
        />
      )}

      {/* Backup, Client Portal Link, Sync & Owner Password Modal */}
      <BackupSecurityModal
        open={backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
        adminToken={adminToken}
        authMode={authMode}
        customersCount={data.customers.length}
        appointmentsCount={data.appointments.length}
        receiptsCount={data.receipts.length}
        financialCount={data.financialEntries.length}
        pendingOpsCount={pendingOpsCount}
        lastSavedAt={lastSavedAt}
        onSyncNow={handleSyncNow}
        onRestored={(rawData, updatedAt, counts) => {
          const hydrated = hydrateAppData(rawData as Partial<AppData>);
          updatePendingQueue([]);
          lastSyncedDataRef.current = hydrated;
          skipNextSaveRef.current = true;
          setData(hydrated);
          setLastSavedAt(updatedAt);
          showToast(
            'Backup restaurado',
            `${counts.customers} clientes e ${counts.appointments} agendamentos recuperados.`
          );
        }}
        onLogout={() => void handleAdminLogout()}
        onOpenShareApp={() => setShareAppModalOpen(true)}
      />

      {/* Share App / Counter QR Code / WhatsApp Invite Modal */}
      <ShareAppModal
        open={shareAppModalOpen}
        onClose={() => setShareAppModalOpen(false)}
        proximityConfig={data.proximityConfig}
        customers={data.customers}
      />
    </div>
  );
}
