import { useEffect, useMemo, useState } from 'react';
import {
  Car,
  Check,
  CheckCircle2,
  Clock,
  Crown,
  FileText,
  Handshake,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import type {
  Appointment,
  Customer,
  ExtraService,
  FinancialSettings,
  PaymentMethod,
  ProximityConfig,
  ServicePricingConfig,
  ServiceReceiptItem,
  UberPartnerGroup,
  UberServicePricing,
  UberTierId,
  VehicleCategory,
} from '../types/lavajato';
import { DEFAULT_SERVICE_PRICING } from '../data/seed';
import {
  UberPartnerGroupsPanel,
  type UberGroupDraft,
} from './UberPartnerGroupsPanel';
import { PaymentMethodSelector } from './ui/PaymentMethodSelector';
import { formatCurrencyBRL, formatPlate, formatTodayISO, makeId } from '../utils/geo';
import {
  BOOKING_ARRIVAL_TOLERANCE_MINUTES,
  calcBookingDeposit,
  calcPlanServiceDiscount,
  getClubSecondWashDiscountInfo,
  type ScreenThemePalette,
} from '../utils/plans';
import {
  POPULAR_MODEL_SUGGESTIONS,
  calcVehiclePrice,
  getVehicleCategoryMeta,
  identifyVehicleByPlateOrModel,
  resolveCustomerVehicleCategory,
} from '../utils/vehicles';
import type { WalkInOrderPayload } from './WalkInServicesView';

export type { UberTierId };
type UberServiceOption = UberServicePricing;

interface UberTierMeta {
  id: UberTierId;
  name: string;
  tabLabel: string;
  subtitle: string;
  monthlyPrice: number;
  priorityText: string;
  cardClass: string;
  accentClass: string;
  activeTabClass: string;
  tierSurcharge: number;
}

const UBER_TIERS: UberTierMeta[] = [
  {
    id: 'uberx',
    name: 'UberX',
    tabLabel: 'UberX',
    subtitle: 'Atendimento ágil para giro rápido de corridas',
    monthlyPrice: 119,
    priorityText: 'Box rápido para voltar logo às corridas',
    cardClass: 'from-slate-800 via-slate-900 to-slate-950 border-slate-700',
    accentClass: 'text-sky-300',
    activeTabClass: 'bg-slate-900 text-white border-slate-900',
    tierSurcharge: 0,
  },
  {
    id: 'comfort',
    name: 'Uber Comfort',
    tabLabel: 'Uber Comfort',
    subtitle: 'Acabamento 5 estrelas com atenção ao conforto interno',
    monthlyPrice: 169,
    priorityText: 'Acabamento 5 estrelas + aroma suave',
    cardClass: 'from-emerald-800 via-emerald-900 to-slate-950 border-emerald-600/70',
    accentClass: 'text-emerald-300',
    activeTabClass: 'bg-emerald-800 text-white border-emerald-800',
    tierSurcharge: 0,
  },
  {
    id: 'black',
    name: 'Uber Black',
    tabLabel: 'Uber Black',
    subtitle: 'Prioridade máxima Uber com acabamento executivo',
    monthlyPrice: 249,
    priorityText: 'Prioridade máxima Uber + brilho VIP',
    cardClass: 'from-zinc-950 via-neutral-900 to-amber-950 border-amber-500/60',
    accentClass: 'text-amber-300',
    activeTabClass: 'bg-amber-700 text-white border-amber-700',
    tierSurcharge: 0,
  },
];

const UBER_STANDARD_PRICES: Record<VehicleCategory, number> = {
  hatch: 25,
  seda: 25,
  suv: 40,
  picape: 60,
  grande: 60,
};

const UBER_QUICK_CATEGORIES: Array<{ id: VehicleCategory; label: string; price: number }> = [
  { id: 'hatch', label: 'Hatch', price: 25 },
  { id: 'suv', label: 'SUV', price: 40 },
  { id: 'picape', label: 'Picape', price: 60 },
];

const UBER_SERVICES: UberServiceOption[] = [
  {
    id: 'uber-express',
    name: 'Lavagem Padrão Uber',
    description: 'Tabela padrão Uber: Hatch R$ 25,00 · SUV R$ 40,00 · Picape R$ 60,00.',
    durationMinutes: 30,
    basePrice: 0,
  },
  {
    id: 'uber-completa',
    name: 'Completa 5 Estrelas',
    description: 'Lavagem padrão + aspiração interna, painel, vidros e odorizante suave.',
    durationMinutes: 45,
    basePrice: 20,
  },
  {
    id: 'uber-higienizacao',
    name: 'Completa + Oxi-sanitização (Anti-odor)',
    description: 'Ideal após longos turnos: remove cheiros de comida, cigarro e ar-condicionado.',
    durationMinutes: 60,
    basePrice: 45,
  },
  {
    id: 'uber-vip',
    name: 'Pacote Executivo (Cera + Plásticos)',
    description: 'Brilho de vitrine, revitalização de plásticos e limpeza interna impecável.',
    durationMinutes: 75,
    basePrice: 60,
  },
];

const UBER_PAYMENTS: PaymentMethod[] = [
  'PIX',
  'Cartão de Crédito',
  'Cartão de Débito',
  'Dinheiro',
];

interface UberViewProps {
  mode: 'adm' | 'cliente';
  customers: Customer[];
  lockedCustomerId?: string;
  appointments: Appointment[];
  extraServices: ExtraService[];
  proximityConfig: ProximityConfig;
  financialSettings?: FinancialSettings;
  servicePricing?: ServicePricingConfig;
  themePalette: ScreenThemePalette;
  uberGroups?: UberPartnerGroup[];
  onCreateWalkInOrder: (payload: WalkInOrderPayload) => void;
  onOpenReceipt?: (appointmentId: string) => void;
  onOpenScanner?: () => void;
  onOpenQrCard?: (customerId: string) => void;
  onOpenCategories?: () => void;
  onEditPrices?: () => void;
  onCreateUberGroup?: (draft: UberGroupDraft) => void;
  onUpdateUberGroup?: (id: string, patch: Partial<UberPartnerGroup>) => void;
  onDeleteUberGroup?: (id: string) => void;
  onRecordUberGroupWash?: (id: string) => void;
  onRedeemUberLeaderFreeWash?: (id: string) => void;
}

export function UberView({
  mode,
  customers,
  lockedCustomerId,
  appointments,
  extraServices,
  proximityConfig,
  financialSettings,
  servicePricing = DEFAULT_SERVICE_PRICING,
  themePalette,
  uberGroups = [],
  onCreateWalkInOrder,
  onOpenReceipt,
  onOpenScanner,
  onOpenQrCard,
  onOpenCategories,
  onEditPrices,
  onCreateUberGroup,
  onUpdateUberGroup,
  onDeleteUberGroup,
  onRecordUberGroupWash,
  onRedeemUberLeaderFreeWash,
}: UberViewProps) {
  const isAdm = mode === 'adm';
  const uberStandardPrices =
    servicePricing.uberStandardPrices ?? DEFAULT_SERVICE_PRICING.uberStandardPrices;
  const uberServices =
    servicePricing.uberServices.length > 0
      ? servicePricing.uberServices
      : DEFAULT_SERVICE_PRICING.uberServices;
  const uberTierPrices =
    servicePricing.uberTierPrices ?? DEFAULT_SERVICE_PRICING.uberTierPrices;
  const uberTiers = useMemo(
    () => UBER_TIERS.map((t) => ({ ...t, monthlyPrice: uberTierPrices[t.id] ?? t.monthlyPrice })),
    [uberTierPrices]
  );
  const uberQuickCategories = useMemo(
    () =>
      UBER_QUICK_CATEGORIES.map((c) => ({
        ...c,
        price: uberStandardPrices[c.id] ?? c.price,
      })),
    [uberStandardPrices]
  );
  const [uberTab, setUberTab] = useState<'atendimento' | 'grupos'>('atendimento');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [selectedTierId, setSelectedTierId] = useState<UberTierId>('uberx');
  const [selectedServiceId, setSelectedServiceId] = useState<string>(uberServices[0].id);
  const [selectedExtraIds, setSelectedExtraIds] = useState<string[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('PIX');
  const [notes, setNotes] = useState('');

  const [customerMode, setCustomerMode] = useState<'rapido' | 'cadastrado'>(
    lockedCustomerId ? 'cadastrado' : 'rapido'
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    lockedCustomerId ?? customers[0]?.id ?? ''
  );

  // Auto-resolved vehicle size category (managed in separate Categorias tab)
  const [detectedCategory, setDetectedCategory] = useState<VehicleCategory>(() => {
    const initial = customers.find((c) => c.id === (lockedCustomerId ?? customers[0]?.id));
    return resolveCustomerVehicleCategory(initial);
  });
  const selectedCategory = detectedCategory;
  const setSelectedCategory = setDetectedCategory;
  const setCategoryTouched = (_v: boolean) => undefined;

  // Quick driver registration fields
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [driverModel, setDriverModel] = useState('');
  const [driverColor, setDriverColor] = useState('');
  const [driverPlate, setDriverPlate] = useState('');
  const [depositConfirmed, setDepositConfirmed] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (lockedCustomerId) {
      const locked = customers.find((c) => c.id === lockedCustomerId);
      if (locked) {
        setSelectedCategory(resolveCustomerVehicleCategory(locked));
      }
    }
  }, [lockedCustomerId, customers]);

  const activeTier = uberTiers.find((t) => t.id === selectedTierId) ?? uberTiers[0];
  const activeService =
    uberServices.find((s) => s.id === selectedServiceId) ?? uberServices[0];
  const categoryMeta = getVehicleCategoryMeta(selectedCategory);

  // Automatic identification by plate or model
  const vehicleDetection = useMemo(
    () =>
      identifyVehicleByPlateOrModel({
        plate: driverPlate,
        model: driverModel,
        customers,
      }),
    [driverPlate, driverModel, customers]
  );

  const calcUberServicePrice = (svc: UberServiceOption) =>
    (uberStandardPrices[selectedCategory] ?? 25) + svc.basePrice + activeTier.tierSurcharge;

  const getExtraPrice = (basePrice: number) =>
    calcVehiclePrice(basePrice, selectedCategory);

  const activeExtras = extraServices.filter((e) => e.active);
  const chosenExtras = activeExtras.filter((e) => selectedExtraIds.includes(e.id));

  const resolvedDriverCustomer = useMemo(() => {
    if (lockedCustomerId) {
      return customers.find((c) => c.id === lockedCustomerId) ?? null;
    }
    if (customerMode === 'cadastrado') {
      return customers.find((c) => c.id === selectedCustomerId) ?? customers[0] ?? null;
    }
    return vehicleDetection.matchedCustomer ?? null;
  }, [lockedCustomerId, customerMode, selectedCustomerId, customers, vehicleDetection]);

  const baseServicePrice = calcUberServicePrice(activeService);
  const extrasTotal = chosenExtras.reduce(
    (sum, e) => sum + getExtraPrice(e.price),
    0
  );
  const secondWashDiscount = getClubSecondWashDiscountInfo({
    customer: resolvedDriverCustomer,
    dateISO: formatTodayISO(),
    appointments,
    basePrice: baseServicePrice,
  });
  const planWashDiscount = secondWashDiscount.eligible
    ? calcPlanServiceDiscount(0, null)
    : calcPlanServiceDiscount(baseServicePrice, resolvedDriverCustomer?.planId);
  const planExtrasDiscount = calcPlanServiceDiscount(
    extrasTotal,
    resolvedDriverCustomer?.planId
  );
  const totalPlanDiscount =
    planWashDiscount.discountAmount + planExtrasDiscount.discountAmount;

  const activeUberGroups = useMemo(
    () => uberGroups.filter((g) => g.active),
    [uberGroups]
  );
  const selectedUberGroup = useMemo(
    () =>
      isAdm
        ? activeUberGroups.find((g) => g.id === selectedGroupId) ?? null
        : null,
    [isAdm, activeUberGroups, selectedGroupId]
  );

  const subtotalAfterPlan =
    Math.max(
      0,
      baseServicePrice - secondWashDiscount.discountAmount - planWashDiscount.discountAmount
    ) +
    Math.max(0, extrasTotal - planExtrasDiscount.discountAmount);
  const safeGroupDiscountValue =
    selectedUberGroup && Number.isFinite(selectedUberGroup.discountValue)
      ? Math.max(0, selectedUberGroup.discountValue)
      : 0;
  const rawGroupDiscount = selectedUberGroup
    ? selectedUberGroup.discountType === 'percent'
      ? Number(((subtotalAfterPlan * Math.min(100, safeGroupDiscountValue)) / 100).toFixed(2))
      : safeGroupDiscountValue
    : 0;
  const groupDiscountAmount = selectedUberGroup
    ? Math.min(subtotalAfterPlan, Math.max(0, rawGroupDiscount))
    : 0;
  const totalPrice = Math.max(
    0,
    Number((subtotalAfterPlan - groupDiscountAmount).toFixed(2))
  );
  const clientDeposit = calcBookingDeposit(totalPrice, false);
  const requiresClientDeposit = !isAdm && clientDeposit.required;
  const totalMinutes =
    activeService.durationMinutes +
    chosenExtras.reduce((sum, e) => sum + e.durationMinutes, 0);

  const toggleExtra = (id: string) => {
    setSelectedExtraIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Filter recent Uber appointments strictly for the currently selected Uber tier tab
  const tierAppointments = appointments
    .filter((a) => {
      const lower = a.service.toLowerCase();
      if (selectedTierId === 'uberx') return lower.includes('uberx');
      if (selectedTierId === 'comfort') return lower.includes('uber comfort');
      return lower.includes('uber black');
    })
    .slice(0, 6);

  const handlePlateChange = (raw: string) => {
    const formatted = formatPlate(raw);
    setDriverPlate(formatted);
    const detected = identifyVehicleByPlateOrModel({
      plate: formatted,
      model: driverModel,
      customers,
    });
    if (detected.matchedBy === 'placa_existente' && detected.matchedCustomer) {
      setSelectedCategory(detected.category);
      setCategoryTouched(false);
      if (!driverModel.trim()) setDriverModel(detected.matchedCustomer.vehicleModel);
      if (!driverColor.trim()) setDriverColor(detected.matchedCustomer.vehicleColor);
      if (!driverName.trim()) setDriverName(detected.matchedCustomer.name);
      if (!driverPhone.trim()) setDriverPhone(detected.matchedCustomer.phone);
    }
  };

  const handleModelChange = (nextModel: string) => {
    setDriverModel(nextModel);
    if (nextModel.trim().length >= 2) {
      const detected = identifyVehicleByPlateOrModel({
        plate: driverPlate,
        model: nextModel,
        customers,
      });
      if (detected.matchedBy !== 'padrao') {
        setSelectedCategory(detected.category);
      }
    }
  };

  const handleUseExistingDetected = () => {
    if (!vehicleDetection.matchedCustomer) return;
    setCustomerMode('cadastrado');
    setSelectedCustomerId(vehicleDetection.matchedCustomer.id);
    setSelectedCategory(resolveCustomerVehicleCategory(vehicleDetection.matchedCustomer));
    setCategoryTouched(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (requiresClientDeposit && !depositConfirmed) {
      setFormError(
        `Para agendar, confirme o pagamento de 50% (${formatCurrencyBRL(clientDeposit.depositAmount)}) e a regra de tolerância de ${BOOKING_ARRIVAL_TOLERANCE_MINUTES} minutos.`
      );
      return;
    }

    const items: ServiceReceiptItem[] = [
      {
        id: makeId('item'),
        description: `${activeTier.name} — ${activeService.name} (${categoryMeta.shortLabel})`,
        price: baseServicePrice,
      },
      ...(secondWashDiscount.eligible && secondWashDiscount.discountAmount > 0
        ? [
            {
              id: makeId('item'),
              description: `Desconto Clube (${secondWashDiscount.washNumber}ª lavagem no dia — 50% OFF)`,
              price: -secondWashDiscount.discountAmount,
            },
          ]
        : []),
      ...chosenExtras.map((extra) => ({
        id: makeId('item'),
        description: `Extra (${categoryMeta.shortLabel}): ${extra.name}`,
        price: getExtraPrice(extra.price),
      })),
      ...(totalPlanDiscount > 0
        ? [
            {
              id: makeId('item'),
              description: planExtrasDiscount.label || planWashDiscount.label,
              price: -totalPlanDiscount,
            },
          ]
        : []),
      ...(selectedUberGroup && groupDiscountAmount > 0
        ? [
            {
              id: makeId('item'),
              description: `Cupom ${selectedUberGroup.couponCode} (${selectedUberGroup.groupName})`,
              price: -groupDiscountAmount,
            },
          ]
        : []),
    ];

    const serviceSummaryName =
      chosenExtras.length > 0
        ? `${activeTier.name} · ${activeService.name} (${categoryMeta.shortLabel}) + ${chosenExtras.length} extra${chosenExtras.length > 1 ? 's' : ''}`
        : `${activeTier.name} · ${activeService.name} (${categoryMeta.shortLabel})`;

    const depositFields = requiresClientDeposit
      ? {
          depositRequired: true,
          depositPercent: clientDeposit.percent,
          depositAmount: clientDeposit.depositAmount,
          remainingAmount: clientDeposit.remainingAmount,
          depositPaid: true,
          depositPaymentMethod: paymentMethod,
        }
      : {};
    const groupNote = selectedUberGroup
      ? ` · Grupo ${selectedUberGroup.groupName} (${selectedUberGroup.couponCode})`
      : '';
    const depositNote = requiresClientDeposit
      ? ` · Sinal 50% pago (${formatCurrencyBRL(clientDeposit.depositAmount)} via ${paymentMethod}) · Tolerância ${BOOKING_ARRIVAL_TOLERANCE_MINUTES} min`
      : '';
    const fullNotes = notes.trim()
      ? `Modalidade ${activeTier.name} · Porte ${categoryMeta.shortLabel}${groupNote}${depositNote} · ${notes.trim()}`
      : `Motorista ${activeTier.name} · Porte ${categoryMeta.shortLabel}${groupNote}${depositNote}`;

    if (!lockedCustomerId && customerMode === 'rapido') {
      if (
        !driverName.trim() ||
        !driverPhone.trim() ||
        !driverModel.trim() ||
        !driverPlate.trim()
      ) {
        setFormError(
          'Preencha nome, WhatsApp, veículo e placa do motorista para emitir o recibo.'
        );
        return;
      }

      // If plate already belongs to a customer, attach to existing record
      if (vehicleDetection.matchedBy === 'placa_existente' && vehicleDetection.matchedCustomer) {
        onCreateWalkInOrder({
          existingCustomerId: vehicleDetection.matchedCustomer.id,
          vehicleCategory: selectedCategory,
          serviceSummaryName,
          items,
          totalPrice,
          paymentMethod,
          notes: fullNotes,
          ...depositFields,
        });
      } else {
        onCreateWalkInOrder({
          newCustomer: {
            name: driverName.trim(),
            phone: driverPhone.trim(),
            vehicleModel: driverModel.trim(),
            vehicleColor: driverColor.trim() || 'Não informada',
            plate: formatPlate(driverPlate),
            vehicleCategory: selectedCategory,
          },
          vehicleCategory: selectedCategory,
          serviceSummaryName,
          items,
          totalPrice,
          paymentMethod,
          notes: fullNotes,
          ...depositFields,
        });
      }

      setDriverName('');
      setDriverPhone('');
      setDriverModel('');
      setDriverColor('');
      setDriverPlate('');
      setCategoryTouched(false);
    } else {
      const candidateId = lockedCustomerId ?? selectedCustomerId;
      const existingCustomer =
        customers.find((c) => c.id === candidateId) ??
        (lockedCustomerId ? null : customers[0] ?? null);
      if (!existingCustomer) {
        setFormError('Selecione um motorista cadastrado.');
        return;
      }
      onCreateWalkInOrder({
        existingCustomerId: existingCustomer.id,
        vehicleCategory: selectedCategory,
        serviceSummaryName,
        items,
        totalPrice,
        paymentMethod,
        notes: fullNotes,
        ...depositFields,
      });
    }

    if (selectedUberGroup && onRecordUberGroupWash) {
      onRecordUberGroupWash(selectedUberGroup.id);
    }

    setSelectedExtraIds([]);
    setSelectedGroupId('');
    setNotes('');
    setDepositConfirmed(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Car className="w-7 h-7 text-slate-900" />
            Atendimento Uber
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Escolha separadamente a <strong>modalidade Uber</strong> (UberX, Comfort ou Black) e o <strong>porte do carro</strong> (Hatch, Sedã, SUV, Picape ou Grande).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenCategories && (
            <button
              type="button"
              onClick={onOpenCategories}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ver Categorias de Carros
            </button>
          )}
          {isAdm && onOpenScanner && (
            <button
              type="button"
              onClick={onOpenScanner}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              Escanear cartão
            </button>
          )}
        </div>
      </div>

      {isAdm && (
        <div
          className="inline-flex w-full sm:w-auto p-1 rounded-xl bg-slate-100 border border-slate-200 gap-1"
          role="tablist"
          aria-label="Seções Uber"
        >
          <button
            type="button"
            role="tab"
            aria-selected={uberTab === 'atendimento'}
            onClick={() => setUberTab('atendimento')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 min-h-[40px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              uberTab === 'atendimento'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Car className="w-4 h-4" />
            Atendimento Uber
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={uberTab === 'grupos'}
            onClick={() => setUberTab('grupos')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 min-h-[40px] rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              uberTab === 'grupos'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Handshake className="w-4 h-4" />
            Grupos Parceiros ({uberGroups.length})
          </button>
        </div>
      )}

      {isAdm && uberTab === 'grupos' ? (
        <UberPartnerGroupsPanel
          groups={uberGroups}
          proximityConfig={proximityConfig}
          themePalette={themePalette}
          onCreateGroup={(draft) => onCreateUberGroup?.(draft)}
          onUpdateGroup={(id, patch) => onUpdateUberGroup?.(id, patch)}
          onDeleteGroup={(id) => onDeleteUberGroup?.(id)}
          onRecordGroupWash={(id) => onRecordUberGroupWash?.(id)}
          onRedeemLeaderFreeWash={(id) => onRedeemUberLeaderFreeWash?.(id)}
        />
      ) : (
        <>
          {/* Separated Uber Modalities Sub-Tabs (UberX | Uber Comfort | Uber Black) */}
          <section className="space-y-4">
            <div
              className="grid grid-cols-3 gap-2 sm:gap-3"
              role="tablist"
              aria-label="Modalidades Uber"
            >
          {uberTiers.map((tier) => {
            const active = selectedTierId === tier.id;
            return (
              <button
                key={tier.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedTierId(tier.id)}
                className={`py-3 px-4 rounded-xl border font-display text-sm sm:text-base font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                  active
                    ? tier.activeTabClass
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {tier.id === 'black' && <Crown className="w-4 h-4 shrink-0" />}
                <span>{tier.tabLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Dedicated Active Uber Tier Panel */}
        <article
          className={`rounded-2xl bg-gradient-to-br text-white p-6 border flex flex-col md:flex-row md:items-center justify-between gap-4 ${activeTier.cardClass}`}
        >
          <div>
            <p className={`text-xs font-semibold flex items-center gap-1.5 ${activeTier.accentClass}`}>
              {activeTier.id === 'black' && <Crown className="w-3.5 h-3.5" />}
              Aba separada · {activeTier.name}
            </p>
            <h2 className="font-display text-2xl font-semibold mt-1">
              {activeTier.subtitle}
            </h2>
            <p className="text-xs text-white/75 mt-1">
              {activeTier.priorityText} · Adicional modalidade:{' '}
              {activeTier.tierSurcharge === 0
                ? 'Sem adicional'
                : `+${formatCurrencyBRL(activeTier.tierSurcharge)}`}{' '}
              (porte do veículo calculado separadamente abaixo).
            </p>
          </div>
          <div className="md:text-right shrink-0 border-t md:border-t-0 md:border-l border-white/15 pt-3 md:pt-0 md:pl-6">
            <p className="text-[11px] text-white/70">Plano mensal (30 dias)</p>
            <p className="font-display text-2xl font-semibold tabular-nums">
              {formatCurrencyBRL(activeTier.monthlyPrice)}
            </p>
            <p className="text-[11px] text-white/65">Não acumula de um dia p/ o outro</p>
          </div>
        </article>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Strictly Uber Modalities Packages & Extras */}
        <div className="lg:col-span-7 space-y-6">
          {/* Step 1: Uber Wash Packages */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  1. Tabela Padrão {activeTier.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Valor padrão Uber:{' '}
                  <strong>Hatch {formatCurrencyBRL(uberStandardPrices.hatch)}</strong> ·{' '}
                  <strong>SUV {formatCurrencyBRL(uberStandardPrices.suv)}</strong> ·{' '}
                  <strong>Picape {formatCurrencyBRL(uberStandardPrices.picape)}</strong>. Porte atual:{' '}
                  <strong className="text-slate-700">{categoryMeta.shortLabel}</strong>.
                </p>
              </div>
              <div className="flex items-center gap-3">
                {isAdm && onEditPrices && (
                  <button
                    type="button"
                    onClick={onEditPrices}
                    className="text-xs font-semibold text-slate-900 underline hover:text-slate-700 cursor-pointer"
                  >
                    Editar preços
                  </button>
                )}
                {onOpenCategories && (
                  <button
                    type="button"
                    onClick={onOpenCategories}
                    className="text-xs font-semibold text-slate-700 underline hover:text-slate-900 cursor-pointer"
                  >
                    Ver tabela por carro
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {uberQuickCategories.map((cat) => {
                const active =
                  selectedCategory === cat.id ||
                  (cat.id === 'hatch' && selectedCategory === 'seda') ||
                  (cat.id === 'picape' && selectedCategory === 'grande');
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`py-2.5 px-3 rounded-xl border text-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <p className="text-xs font-semibold">{cat.label}</p>
                    <p className="font-mono text-sm font-semibold tabular-nums mt-0.5">
                      {formatCurrencyBRL(cat.price)}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {uberServices.map((opt) => {
                const selected = selectedServiceId === opt.id;
                const price = calcUberServicePrice(opt);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedServiceId(opt.id)}
                    className={`text-left p-4 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-2.5 ${
                      selected
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold leading-snug">{opt.name}</p>
                        {selected && (
                          <Check className="w-4 h-4 shrink-0 text-emerald-400" />
                        )}
                      </div>
                      <p
                        className={`text-xs mt-1 leading-relaxed ${
                          selected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        {opt.description}
                      </p>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span
                        className={`inline-flex items-center gap-1 text-xs ${
                          selected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {opt.durationMinutes} min
                      </span>
                      <span className="font-mono text-sm font-semibold tabular-nums">
                        {formatCurrencyBRL(price)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Optional Extra Services */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <Sparkles className={`w-4 h-4 ${themePalette.accentText}`} />
                  2. Extras opcionais
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Preços ajustados automaticamente pelo porte do carro ({categoryMeta.shortLabel}).
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                {chosenExtras.length} selecionado{chosenExtras.length === 1 ? '' : 's'}
              </span>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden max-h-[360px] overflow-y-auto">
              {activeExtras.map((extra) => {
                const checked = selectedExtraIds.includes(extra.id);
                const adjusted = getExtraPrice(extra.price);
                return (
                  <button
                    key={extra.id}
                    type="button"
                    onClick={() => toggleExtra(extra.id)}
                    className={`w-full p-3.5 text-left flex items-start justify-between gap-3 cursor-pointer transition-colors ${
                      checked ? 'bg-sky-50/60' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-300'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {extra.name}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-1">
                          {extra.description}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums shrink-0 pt-0.5">
                      +{formatCurrencyBRL(adjusted)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right: Order Summary & Auto Vehicle Lookup */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 space-y-5">
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
          >
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Resumo {activeTier.name} · {categoryMeta.shortLabel}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                CNPJ {proximityConfig.cnpj ?? '00.000.000/0001-00'} · Tempo estimado: {totalMinutes} min
              </p>
            </div>

            <div className="border-y border-slate-100 py-4 space-y-2 text-sm">
              <div className="flex items-start justify-between gap-3">
                <span className="font-medium text-slate-800">
                  {activeTier.name} — {activeService.name} ({categoryMeta.shortLabel})
                </span>
                <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums pt-0.5">
                  {formatCurrencyBRL(baseServicePrice)}
                </span>
              </div>
              {secondWashDiscount.eligible && (
                <div className="flex items-start justify-between gap-3 text-xs text-emerald-700 font-semibold">
                  <span>{secondWashDiscount.badgeText}</span>
                  <span className="font-mono tabular-nums">
                    -{formatCurrencyBRL(secondWashDiscount.discountAmount)}
                  </span>
                </div>
              )}
              {chosenExtras.map((extra) => (
                <div key={extra.id} className="flex items-start justify-between gap-3 text-xs">
                  <span className="text-slate-600">+ {extra.name}</span>
                  <span className="font-mono font-semibold text-slate-800 tabular-nums">
                    {formatCurrencyBRL(getExtraPrice(extra.price))}
                  </span>
                </div>
              ))}
              {totalPlanDiscount > 0 && (
                <div className="flex items-start justify-between gap-3 text-xs text-emerald-700 font-semibold">
                  <span>{planExtrasDiscount.label || planWashDiscount.label}</span>
                  <span className="font-mono tabular-nums">
                    -{formatCurrencyBRL(totalPlanDiscount)}
                  </span>
                </div>
              )}
              {selectedUberGroup && groupDiscountAmount > 0 && (
                <div className="flex items-start justify-between gap-3 text-xs text-emerald-700 font-semibold">
                  <span>
                    Cupom {selectedUberGroup.couponCode} ({selectedUberGroup.groupName})
                  </span>
                  <span className="font-mono tabular-nums">
                    -{formatCurrencyBRL(groupDiscountAmount)}
                  </span>
                </div>
              )}
              <div className="flex items-baseline justify-between pt-3 border-t border-slate-100">
                <span className="text-sm font-semibold text-slate-900">Total a pagar</span>
                <span className="font-display text-2xl font-semibold text-slate-900 tabular-nums">
                  {formatCurrencyBRL(totalPrice)}
                </span>
              </div>
            </div>

            {isAdm && activeUberGroups.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Grupo de Uber Parceiro / Cupom (opcional)
                </label>
                <select
                  value={selectedGroupId}
                  onChange={(e) => setSelectedGroupId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Sem cupom de grupo</option>
                  {activeUberGroups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.couponCode} — {group.groupName} (
                      {group.discountType === 'percent'
                        ? `${group.discountValue}% OFF`
                        : `${formatCurrencyBRL(group.discountValue)} OFF`}
                      )
                    </option>
                  ))}
                </select>
                {selectedUberGroup && (
                  <p className="text-[11px] text-emerald-700 mt-1">
                    Ao confirmar, soma +1 lavagem no ciclo do grupo ({selectedUberGroup.groupWashesCount + 1} no total).
                  </p>
                )}
              </div>
            )}

            {!lockedCustomerId && (
              <div className="space-y-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setCustomerMode('rapido')}
                    className={`flex-1 py-1.5 px-2.5 text-xs font-semibold rounded-md cursor-pointer ${
                      customerMode === 'rapido'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                    Novo motorista
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomerMode('cadastrado')}
                    className={`flex-1 py-1.5 px-2.5 text-xs font-semibold rounded-md cursor-pointer ${
                      customerMode === 'cadastrado'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Já cadastrado
                  </button>
                </div>

                {customerMode === 'rapido' ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        value={driverPlate}
                        onChange={(e) => handlePlateChange(e.target.value)}
                        placeholder="Placa (ABC-1D23)"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono uppercase"
                      />
                      <input
                        list="uber-vehicle-models"
                        value={driverModel}
                        onChange={(e) => handleModelChange(e.target.value)}
                        placeholder="Modelo (ex.: Corolla)"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                      <datalist id="uber-vehicle-models">
                        {POPULAR_MODEL_SUGGESTIONS.map((model) => (
                          <option key={model} value={model} />
                        ))}
                      </datalist>
                    </div>

                    {/* Automatic Identification Feedback */}
                    {(driverPlate.trim().length >= 3 || driverModel.trim().length >= 2) && (
                      <div
                        className={`rounded-lg px-3 py-2 text-xs border flex flex-col gap-1.5 ${
                          vehicleDetection.matchedBy === 'placa_existente'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : vehicleDetection.matchedBy === 'modelo'
                              ? 'bg-sky-50 border-sky-200 text-sky-900'
                              : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          {vehicleDetection.matchedBy === 'placa_existente' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-700" />
                          ) : (
                            <Search className="w-3.5 h-3.5 mt-0.5 shrink-0 opacity-70" />
                          )}
                          <span className="leading-snug">{vehicleDetection.summaryText}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {vehicleDetection.matchedBy === 'placa_existente' &&
                            vehicleDetection.matchedCustomer && (
                              <button
                                type="button"
                                onClick={handleUseExistingDetected}
                                className="text-[11px] font-semibold underline cursor-pointer"
                              >
                                Vincular a {vehicleDetection.matchedCustomer.name}
                              </button>
                            )}
                          {vehicleDetection.uberHint &&
                            vehicleDetection.uberHint !== selectedTierId && (
                              <button
                                type="button"
                                onClick={() => setSelectedTierId(vehicleDetection.uberHint!)}
                                className="text-[11px] font-semibold underline cursor-pointer"
                              >
                                Sugestão para este modelo:{' '}
                                {
                                  uberTiers.find((t) => t.id === vehicleDetection.uberHint)
                                    ?.name
                                }
                              </button>
                            )}
                        </div>
                      </div>
                    )}

                    <input
                      value={driverName}
                      onChange={(e) => setDriverName(e.target.value)}
                      placeholder="Nome do motorista"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        value={driverPhone}
                        onChange={(e) => setDriverPhone(e.target.value)}
                        placeholder="WhatsApp (DDD)"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                      />
                      <input
                        value={driverColor}
                        onChange={(e) => setDriverColor(e.target.value)}
                        placeholder="Cor"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                ) : (
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedCustomerId(nextId);
                      const cust = customers.find((c) => c.id === nextId);
                      if (cust) {
                        setSelectedCategory(resolveCustomerVehicleCategory(cust));
                        setCategoryTouched(false);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.plate} · {c.vehicleModel} ·{' '}
                        {getVehicleCategoryMeta(resolveCustomerVehicleCategory(c)).shortLabel})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <PaymentMethodSelector
              value={paymentMethod}
              onChange={setPaymentMethod}
              options={UBER_PAYMENTS}
              financialSettings={financialSettings}
            />

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Observações (opcional)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: motorista esperando na sala, tirar odor rápido..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-none"
              />
            </div>

            {requiresClientDeposit && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  Sinal obrigatório de 50%: {formatCurrencyBRL(clientDeposit.depositAmount)}
                </p>
                <p className="text-[11px] text-amber-950 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 leading-relaxed">
                  Sem o pagamento dos 50%, o agendamento não é realizado. Tolerância de{' '}
                  <strong>{BOOKING_ARRIVAL_TOLERANCE_MINUTES} min</strong> após o horário — se não comparecer, perde a vez e os 50%.
                </p>
                <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={depositConfirmed}
                    onChange={(e) => setDepositConfirmed(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-emerald-600 rounded shrink-0"
                  />
                  <span>
                    Confirmo o pagamento de 50% ({formatCurrencyBRL(clientDeposit.depositAmount)}) via{' '}
                    <strong>{paymentMethod}</strong> e a regra de {BOOKING_ARRIVAL_TOLERANCE_MINUTES} min.
                  </span>
                </label>
              </div>
            )}

            {formError && (
              <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={requiresClientDeposit && !depositConfirmed}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              {requiresClientDeposit
                ? `Pagar sinal (${formatCurrencyBRL(clientDeposit.depositAmount)}) e agendar`
                : `Confirmar ${activeTier.name} (${categoryMeta.shortLabel}) e emitir recibo`}
            </button>
          </form>

          {onOpenQrCard && (lockedCustomerId || selectedCustomerId) && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-slate-700" />
                  Cartão QR do motorista
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Cada lavagem Uber soma selo para a 10ª lavagem grátis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenQrCard(lockedCustomerId ?? selectedCustomerId)}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-900 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ver QR
              </button>
            </div>
          )}

          {tierAppointments.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Atendimentos {activeTier.name} recentes
              </h3>
              <ul className="divide-y divide-slate-100 text-xs">
                {tierAppointments.map((a) => (
                  <li key={a.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{a.customerName}</p>
                      <p className="text-slate-500 truncate mt-0.5">
                        {a.service} · <span className="font-mono">{a.plate}</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatCurrencyBRL(a.price)}
                      </span>
                      {onOpenReceipt && (
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(a.id)}
                          className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          title="Ver recibo"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
        </>
      )}
    </div>
  );
}
