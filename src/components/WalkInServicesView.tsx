import { useEffect, useMemo, useState } from 'react';
import {
  Car,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  Pencil,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { DEFAULT_SERVICE_PRICING } from '../data/seed';
import type {
  Appointment,
  Customer,
  ExtraService,
  FinancialSettings,
  PaymentMethod,
  ProximityConfig,
  ServicePricingConfig,
  ServiceReceiptItem,
  VehicleCategory,
} from '../types/lavajato';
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
  VEHICLE_CATEGORIES,
  calcVehiclePrice,
  getVehicleCategoryMeta,
  identifyVehicleByPlateOrModel,
  resolveCustomerVehicleCategory,
} from '../utils/vehicles';

export interface WalkInOrderPayload {
  existingCustomerId?: string;
  newCustomer?: {
    name: string;
    phone: string;
    vehicleModel: string;
    vehicleColor: string;
    plate: string;
    vehicleCategory?: VehicleCategory;
  };
  vehicleCategory?: VehicleCategory;
  serviceSummaryName: string;
  items: ServiceReceiptItem[];
  totalPrice: number;
  paymentMethod: PaymentMethod;
  notes?: string;
  depositRequired?: boolean;
  depositPercent?: number;
  depositAmount?: number;
  remainingAmount?: number;
  depositPaid?: boolean;
  depositPaymentMethod?: PaymentMethod;
}

interface WalkInServicesViewProps {
  mode: 'adm' | 'cliente';
  customers: Customer[];
  appointments?: Appointment[];
  lockedCustomerId?: string;
  extraServices: ExtraService[];
  proximityConfig: ProximityConfig;
  financialSettings?: FinancialSettings;
  servicePricing?: ServicePricingConfig;
  themePalette: ScreenThemePalette;
  onCreateWalkInOrder: (payload: WalkInOrderPayload) => void;
  onCreateExtraService?: (input: Omit<ExtraService, 'id'>) => void;
  onUpdateExtraService?: (id: string, patch: Partial<ExtraService>) => void;
  onDeleteExtraService?: (id: string) => void;
  onOpenScanner?: () => void;
  onOpenQrCard?: (customerId: string) => void;
  onNavigateToPlans?: () => void;
  onEditPrices?: () => void;
}

const WALK_IN_PAYMENT_METHODS: PaymentMethod[] = [
  'PIX',
  'Cartão de Crédito',
  'Cartão de Débito',
  'Dinheiro',
];

export function WalkInServicesView({
  mode,
  customers,
  appointments = [],
  lockedCustomerId,
  extraServices,
  proximityConfig,
  financialSettings,
  servicePricing = DEFAULT_SERVICE_PRICING,
  themePalette,
  onCreateWalkInOrder,
  onCreateExtraService,
  onUpdateExtraService,
  onDeleteExtraService,
  onOpenScanner,
  onOpenQrCard,
  onNavigateToPlans,
  onEditPrices,
}: WalkInServicesViewProps) {
  const isAdm = mode === 'adm';
  const serviceOptions =
    servicePricing.carWashes.length > 0
      ? servicePricing.carWashes
      : DEFAULT_SERVICE_PRICING.carWashes;
  const [selectedWashId, setSelectedWashId] = useState<string>(
    serviceOptions[1]?.id ?? serviceOptions[0].id
  );
  const [selectedExtraIds, setSelectedExtraIds] = useState<string[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('PIX');
  const [notes, setNotes] = useState('');

  // Customer selection (for ADM walk-in counter)
  const nonClubCustomers = useMemo(
    () => customers.filter((c) => c.planId === null),
    [customers]
  );
  const [customerMode, setCustomerMode] = useState<'rapido' | 'cadastrado'>(
    lockedCustomerId ? 'cadastrado' : 'rapido'
  );
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    lockedCustomerId ?? nonClubCustomers[0]?.id ?? customers[0]?.id ?? ''
  );

  // Vehicle qualification / size tier (Hatch, Sedã, SUV, Picape, Grande)
  const [selectedCategory, setSelectedCategory] = useState<VehicleCategory>(() => {
    const initialId = lockedCustomerId ?? nonClubCustomers[0]?.id ?? customers[0]?.id;
    const initialCust = customers.find((c) => c.id === initialId);
    return resolveCustomerVehicleCategory(initialCust);
  });
  const [categoryTouched, setCategoryTouched] = useState(false);

  // Quick walk-in customer fields
  const [walkName, setWalkName] = useState('');
  const [walkPhone, setWalkPhone] = useState('');
  const [walkModel, setWalkModel] = useState('');
  const [walkColor, setWalkColor] = useState('');
  const [walkPlate, setWalkPlate] = useState('');
  const [depositConfirmed, setDepositConfirmed] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Keep vehicle qualification synced with locked customer or selected registered customer
  useEffect(() => {
    if (lockedCustomerId) {
      const locked = customers.find((c) => c.id === lockedCustomerId);
      if (locked) {
        setSelectedCategory(resolveCustomerVehicleCategory(locked));
      }
    }
  }, [lockedCustomerId, customers]);

  // ADM modal to create/edit extra service catalog
  const [extraModalOpen, setExtraModalOpen] = useState(false);
  const [editingExtra, setEditingExtra] = useState<ExtraService | null>(null);
  const [extraName, setExtraName] = useState('');
  const [extraDesc, setExtraDesc] = useState('');
  const [extraPrice, setExtraPrice] = useState('35');
  const [extraDuration, setExtraDuration] = useState('20');

  const categoryMeta = getVehicleCategoryMeta(selectedCategory);
  const getAdjustedPrice = (basePrice: number) =>
    calcVehiclePrice(basePrice, selectedCategory);

  const walkInDetection = useMemo(
    () =>
      identifyVehicleByPlateOrModel({
        plate: walkPlate,
        model: walkModel,
        customers,
      }),
    [walkPlate, walkModel, customers]
  );

  const visibleExtras = isAdm
    ? extraServices
    : extraServices.filter((e) => e.active);

  const selectedWash =
    selectedWashId === 'none'
      ? null
      : (serviceOptions.find((s) => s.id === selectedWashId) ?? serviceOptions[0] ?? null);

  const selectedExtras = extraServices.filter(
    (e) => selectedExtraIds.includes(e.id) && (isAdm || e.active)
  );

  const resolvedTargetCustomer = useMemo(() => {
    if (lockedCustomerId) {
      return customers.find((c) => c.id === lockedCustomerId) ?? null;
    }
    if (customerMode === 'cadastrado') {
      return customers.find((c) => c.id === selectedCustomerId) ?? null;
    }
    return walkInDetection.matchedCustomer ?? null;
  }, [lockedCustomerId, customerMode, selectedCustomerId, customers, walkInDetection]);

  const rawWashPrice = selectedWash ? getAdjustedPrice(selectedWash.price) : 0;
  const rawExtrasTotal = selectedExtras.reduce(
    (sum, e) => sum + getAdjustedPrice(e.price),
    0
  );

  const secondWashDiscount = getClubSecondWashDiscountInfo({
    customer: resolvedTargetCustomer,
    dateISO: formatTodayISO(),
    appointments,
    basePrice: rawWashPrice,
  });

  // Plan discount applies to extras always; to wash when NOT already getting 50% OFF 2nd wash today
  const planWashDiscount = secondWashDiscount.eligible
    ? calcPlanServiceDiscount(0, null)
    : calcPlanServiceDiscount(rawWashPrice, resolvedTargetCustomer?.planId);
  const planExtrasDiscount = calcPlanServiceDiscount(
    rawExtrasTotal,
    resolvedTargetCustomer?.planId
  );
  const totalPlanDiscount =
    planWashDiscount.discountAmount + planExtrasDiscount.discountAmount;

  const totalPrice =
    Math.max(
      0,
      rawWashPrice - secondWashDiscount.discountAmount - planWashDiscount.discountAmount
    ) +
    Math.max(0, rawExtrasTotal - planExtrasDiscount.discountAmount);
  const clientDeposit = calcBookingDeposit(totalPrice, false);
  const requiresClientDeposit = !isAdm && clientDeposit.required;

  const totalMinutes =
    (selectedWash?.durationMinutes ?? 0) +
    selectedExtras.reduce((sum, e) => sum + e.durationMinutes, 0);

  const toggleExtra = (id: string) => {
    setSelectedExtraIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const openCreateExtraModal = () => {
    setEditingExtra(null);
    setExtraName('');
    setExtraDesc('');
    setExtraPrice('35');
    setExtraDuration('20');
    setExtraModalOpen(true);
  };

  const openEditExtraModal = (item: ExtraService) => {
    setEditingExtra(item);
    setExtraName(item.name);
    setExtraDesc(item.description);
    setExtraPrice(String(item.price));
    setExtraDuration(String(item.durationMinutes));
    setExtraModalOpen(true);
  };

  const handleSaveExtra = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = extraName.trim();
    if (!trimmedName) return;
    const payload = {
      name: trimmedName,
      description:
        extraDesc.trim() || 'Serviço extra realizado sob medida em loja.',
      price: Math.max(0, Number(extraPrice) || 0),
      durationMinutes: Math.max(5, Number(extraDuration) || 15),
      active: editingExtra ? editingExtra.active : true,
    };
    if (editingExtra && onUpdateExtraService) {
      onUpdateExtraService(editingExtra.id, payload);
    } else if (onCreateExtraService) {
      onCreateExtraService(payload);
    }
    setExtraModalOpen(false);
  };

  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedWash && selectedExtras.length === 0) {
      setFormError('Escolha ao menos uma lavagem avulsa ou um serviço extra.');
      return;
    }
    if (requiresClientDeposit && !depositConfirmed) {
      setFormError(
        `Para agendar, confirme o pagamento de 50% (${formatCurrencyBRL(clientDeposit.depositAmount)}) e a regra de tolerância de ${BOOKING_ARRIVAL_TOLERANCE_MINUTES} minutos.`
      );
      return;
    }

    const items: ServiceReceiptItem[] = [];
    if (selectedWash) {
      items.push({
        id: makeId('item'),
        description: `${selectedWash.name} (${categoryMeta.shortLabel})`,
        price: getAdjustedPrice(selectedWash.price),
      });
      if (secondWashDiscount.eligible && secondWashDiscount.discountAmount > 0) {
        items.push({
          id: makeId('item'),
          description: `Desconto Clube (${secondWashDiscount.washNumber}ª lavagem no dia — 50% OFF)`,
          price: -secondWashDiscount.discountAmount,
        });
      }
    }
    for (const extra of selectedExtras) {
      items.push({
        id: makeId('item'),
        description: `Extra: ${extra.name} (${categoryMeta.shortLabel})`,
        price: getAdjustedPrice(extra.price),
      });
    }
    if (totalPlanDiscount > 0 && (planWashDiscount.eligible || planExtrasDiscount.eligible)) {
      const label = planExtrasDiscount.label || planWashDiscount.label;
      items.push({
        id: makeId('item'),
        description: label,
        price: -totalPlanDiscount,
      });
    }

    const baseSummary = selectedWash
      ? selectedExtras.length > 0
        ? `${selectedWash.name} + ${selectedExtras.length} extra${selectedExtras.length > 1 ? 's' : ''}`
        : selectedWash.name
      : `Serviços extras (${selectedExtras.length})`;
    const serviceSummaryName = `${baseSummary} · ${categoryMeta.shortLabel}`;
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
    const finalNotes = requiresClientDeposit
      ? [
          `Sinal 50% pago (${formatCurrencyBRL(clientDeposit.depositAmount)} via ${paymentMethod})`,
          `Tolerância ${BOOKING_ARRIVAL_TOLERANCE_MINUTES} min`,
          notes.trim(),
        ]
          .filter(Boolean)
          .join(' · ')
      : notes.trim() || undefined;

    const activeCustomerId = lockedCustomerId ?? selectedCustomerId;

    if (!lockedCustomerId && customerMode === 'rapido') {
      if (!walkName.trim() || !walkPhone.trim() || !walkModel.trim() || !walkPlate.trim()) {
        setFormError('Preencha nome, WhatsApp, veículo e placa para emitir o recibo.');
        return;
      }
      if (
        walkInDetection.matchedBy === 'placa_existente' &&
        walkInDetection.matchedCustomer
      ) {
        onCreateWalkInOrder({
          existingCustomerId: walkInDetection.matchedCustomer.id,
          vehicleCategory: selectedCategory,
          serviceSummaryName,
          items,
          totalPrice: Number(totalPrice.toFixed(2)),
          paymentMethod,
          notes: finalNotes,
          ...depositFields,
        });
      } else {
        onCreateWalkInOrder({
          newCustomer: {
            name: walkName.trim(),
            phone: walkPhone.trim(),
            vehicleModel: walkModel.trim(),
            vehicleColor: walkColor.trim() || 'Não informada',
            plate: formatPlate(walkPlate),
            vehicleCategory: selectedCategory,
          },
          vehicleCategory: selectedCategory,
          serviceSummaryName,
          items,
          totalPrice: Number(totalPrice.toFixed(2)),
          paymentMethod,
          notes: finalNotes,
          ...depositFields,
        });
      }
      setWalkName('');
      setWalkPhone('');
      setWalkModel('');
      setWalkColor('');
      setWalkPlate('');
      setCategoryTouched(false);
    } else {
      if (!activeCustomerId) {
        setFormError('Selecione um cliente cadastrado.');
        return;
      }
      onCreateWalkInOrder({
        existingCustomerId: activeCustomerId,
        vehicleCategory: selectedCategory,
        serviceSummaryName,
        items,
        totalPrice: Number(totalPrice.toFixed(2)),
        paymentMethod,
        notes: finalNotes,
        ...depositFields,
      });
    }

    setSelectedExtraIds([]);
    setNotes('');
    setDepositConfirmed(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
            Lavagens Avulsas & Serviços Extras
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            {isAdm
              ? 'Monte o pedido na hora para clientes em loja fora do clube e emita o recibo com CNPJ detalhado.'
              : `Escolha sua lavagem avulsa e os serviços extras desejados aqui no ${proximityConfig.shopName}. Seu recibo com CNPJ sai na hora.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdm && onOpenScanner && (
            <button
              type="button"
              onClick={onOpenScanner}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              Escanear cartão
            </button>
          )}
          {isAdm && onCreateExtraService && (
            <button
              type="button"
              onClick={openCreateExtraModal}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${themePalette.primaryBtn}`}
            >
              <Plus className="w-4 h-4" />
              Novo serviço extra
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Catalog */}
        <div className="lg:col-span-7 space-y-6">
          {/* Vehicle Qualification / Size Tier Selector */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <Car className={`w-4 h-4 ${themePalette.accentText}`} />
                  Qualificação / Porte do veículo
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Os valores das lavagens e de todos os serviços extras se ajustam automaticamente conforme o porte do carro.
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-md shrink-0 tabular-nums">
                {categoryMeta.multiplier === 1
                  ? 'Preço base'
                  : `+${Math.round((categoryMeta.multiplier - 1) * 100)}%`}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {VEHICLE_CATEGORIES.map((cat) => {
                const active = selectedCategory === cat.id;
                const pctLabel =
                  cat.multiplier === 1
                    ? 'Base'
                    : `+${Math.round((cat.multiplier - 1) * 100)}%`;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat.id);
                      setCategoryTouched(true);
                    }}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <p className="text-xs font-semibold truncate">{cat.shortLabel}</p>
                    <p
                      className={`font-mono text-[11px] mt-0.5 tabular-nums ${
                        active ? 'text-emerald-300' : 'text-slate-500'
                      }`}
                    >
                      {pctLabel}
                    </p>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500">
              <strong className="text-slate-700">{categoryMeta.label}:</strong> {categoryMeta.examples}
            </p>
          </section>

          {/* Step 1: Single / Walk-in Washes */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  1. Lavagem avulsa
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Atendimento único para <strong className="text-slate-700">{categoryMeta.shortLabel}</strong> sem assinatura mensal.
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
                <button
                  type="button"
                  onClick={() => setSelectedWashId('none')}
                  className={`text-xs font-semibold cursor-pointer ${
                    selectedWashId === 'none'
                      ? themePalette.accentText
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {selectedWashId === 'none' ? 'Somente extras ✓' : 'Só extras'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {serviceOptions.map((opt) => {
                const selected = selectedWashId === opt.id;
                const adjusted = getAdjustedPrice(opt.price);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedWashId(opt.id)}
                    className={`text-left p-4 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                      selected
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-900 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold leading-snug">{opt.name}</p>
                      {selected && (
                        <Check className="w-4 h-4 shrink-0 text-emerald-400" />
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span
                        className={`inline-flex items-center gap-1 text-xs ${
                          selected ? 'text-slate-300' : 'text-slate-500'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {opt.durationMinutes} min
                      </span>
                      <div className="text-right">
                        {categoryMeta.multiplier > 1 && (
                          <span
                            className={`font-mono text-[10px] line-through mr-1.5 tabular-nums ${
                              selected ? 'text-slate-400' : 'text-slate-400'
                            }`}
                          >
                            {formatCurrencyBRL(opt.price)}
                          </span>
                        )}
                        <span className="font-mono text-sm font-semibold tabular-nums">
                          {formatCurrencyBRL(adjusted)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Step 2: Extra Services */}
          <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <Sparkles className={`w-4 h-4 ${themePalette.accentText}`} />
                  2. Serviços extras opcionais
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Marque quantos adicionais desejar — todos entram detalhados no recibo.
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                {selectedExtras.length} selecionado{selectedExtras.length === 1 ? '' : 's'}
              </span>
            </div>

            {visibleExtras.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Nenhum serviço extra disponível no momento.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                {visibleExtras.map((extra) => {
                  const checked = selectedExtraIds.includes(extra.id);
                  return (
                    <div
                      key={extra.id}
                      className={`p-4 flex items-start justify-between gap-3 transition-colors ${
                        !extra.active
                          ? 'bg-slate-50 opacity-60'
                          : checked
                            ? 'bg-sky-50/60'
                            : 'bg-white hover:bg-slate-50/70'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={!extra.active && !isAdm}
                        onClick={() => extra.active && toggleExtra(extra.id)}
                        className="flex items-start gap-3 text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <span
                          className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            checked
                              ? 'bg-slate-900 border-slate-900 text-white'
                              : 'bg-white border-slate-300'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5" />}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">
                            {extra.name}
                            {!extra.active ? ' (inativo)' : ''}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                            {extra.description}
                          </p>
                          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                            +{extra.durationMinutes} min
                          </p>
                        </div>
                      </button>

                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <div className="text-right">
                          {categoryMeta.multiplier > 1 && (
                            <span className="font-mono text-[10px] text-slate-400 line-through mr-1.5 tabular-nums">
                              {formatCurrencyBRL(extra.price)}
                            </span>
                          )}
                          <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                            +{formatCurrencyBRL(getAdjustedPrice(extra.price))}
                          </span>
                        </div>
                        {isAdm && onUpdateExtraService && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditExtraModal(extra)}
                              className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:bg-white hover:text-slate-900 cursor-pointer"
                              title="Editar serviço extra"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateExtraService(extra.id, { active: !extra.active })
                              }
                              className="px-2 py-1 rounded-md border border-slate-200 text-[11px] font-medium text-slate-600 hover:bg-white cursor-pointer"
                            >
                              {extra.active ? 'Pausar' : 'Ativar'}
                            </button>
                            {onDeleteExtraService && (
                              <button
                                type="button"
                                onClick={() => onDeleteExtraService(extra.id)}
                                className="p-1.5 rounded-md border border-slate-200 text-slate-400 hover:text-rose-700 hover:border-rose-200 cursor-pointer"
                                title="Excluir serviço extra"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right: Order Summary & Immediate Receipt Issuance */}
        <aside className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
          <form
            onSubmit={handleSubmitOrder}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5"
          >
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Resumo do pedido avulso
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                CNPJ {proximityConfig.cnpj ?? '00.000.000/0001-00'} · Tempo estimado: {totalMinutes} min
              </p>
            </div>

            {/* Selected Items Breakdown */}
            <div className="border-y border-slate-100 py-4 space-y-2.5 text-sm">
              {!selectedWash && selectedExtras.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">
                  Selecione uma lavagem ou serviço extra ao lado para montar o pedido.
                </p>
              ) : (
                <>
                  {selectedWash && (
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-slate-800 font-medium">
                        {selectedWash.name}{' '}
                        <span className="text-xs font-normal text-slate-500">
                          ({categoryMeta.shortLabel})
                        </span>
                      </span>
                      <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums pt-0.5">
                        {formatCurrencyBRL(getAdjustedPrice(selectedWash.price))}
                      </span>
                    </div>
                  )}
                  {selectedWash && secondWashDiscount.eligible && (
                    <div className="flex items-start justify-between gap-3 text-xs text-emerald-700 font-semibold">
                      <span>{secondWashDiscount.badgeText}</span>
                      <span className="font-mono tabular-nums">
                        -{formatCurrencyBRL(secondWashDiscount.discountAmount)}
                      </span>
                    </div>
                  )}
                  {selectedExtras.map((extra) => (
                    <div key={extra.id} className="flex items-start justify-between gap-3 text-xs">
                      <span className="text-slate-600">+ {extra.name}</span>
                      <span className="font-mono font-semibold text-slate-800 tabular-nums">
                        {formatCurrencyBRL(getAdjustedPrice(extra.price))}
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
                </>
              )}
              <div className="flex items-baseline justify-between pt-3 border-t border-slate-100">
                <span className="text-sm font-semibold text-slate-900">Total a pagar</span>
                <span className="font-display text-2xl font-semibold text-slate-900 tabular-nums">
                  {formatCurrencyBRL(totalPrice)}
                </span>
              </div>
            </div>

            {/* Customer Identification (only selectable in ADM mode) */}
            {!lockedCustomerId && (
              <div className="space-y-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setCustomerMode('rapido')}
                    className={`flex-1 py-1.5 px-2.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      customerMode === 'rapido'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                    Novo avulso em loja
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomerMode('cadastrado')}
                    className={`flex-1 py-1.5 px-2.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      customerMode === 'cadastrado'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Cliente já cadastrado
                  </button>
                </div>

                {customerMode === 'rapido' ? (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        value={walkPlate}
                        onChange={(e) => {
                          const nextPlate = formatPlate(e.target.value);
                          setWalkPlate(nextPlate);
                          const detected = identifyVehicleByPlateOrModel({
                            plate: nextPlate,
                            model: walkModel,
                            customers,
                          });
                          if (
                            detected.matchedBy === 'placa_existente' &&
                            detected.matchedCustomer
                          ) {
                            setSelectedCategory(detected.category);
                            setCategoryTouched(false);
                            if (!walkModel.trim()) {
                              setWalkModel(detected.matchedCustomer.vehicleModel);
                            }
                            if (!walkColor.trim()) {
                              setWalkColor(detected.matchedCustomer.vehicleColor);
                            }
                            if (!walkName.trim()) {
                              setWalkName(detected.matchedCustomer.name);
                            }
                            if (!walkPhone.trim()) {
                              setWalkPhone(detected.matchedCustomer.phone);
                            }
                          }
                        }}
                        placeholder="Placa (ABC-1D23)"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono uppercase"
                      />
                      <input
                        list="walkin-vehicle-models"
                        value={walkModel}
                        onChange={(e) => {
                          const nextModel = e.target.value;
                          setWalkModel(nextModel);
                          if (!categoryTouched && nextModel.trim().length >= 2) {
                            const detected = identifyVehicleByPlateOrModel({
                              plate: walkPlate,
                              model: nextModel,
                              customers,
                            });
                            if (detected.matchedBy !== 'padrao') {
                              setSelectedCategory(detected.category);
                            }
                          }
                        }}
                        placeholder="Modelo (ex.: Compass)"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                      />
                      <datalist id="walkin-vehicle-models">
                        {POPULAR_MODEL_SUGGESTIONS.map((model) => (
                          <option key={model} value={model} />
                        ))}
                      </datalist>
                    </div>

                    {(walkPlate.trim().length >= 3 || walkModel.trim().length >= 2) && (
                      <div
                        className={`rounded-lg px-3 py-2 text-xs border flex flex-col gap-1 ${
                          walkInDetection.matchedBy === 'placa_existente'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : walkInDetection.matchedBy === 'modelo'
                              ? 'bg-sky-50 border-sky-200 text-sky-900'
                              : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          {walkInDetection.matchedBy === 'placa_existente' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-700" />
                          ) : (
                            <Search className="w-3.5 h-3.5 mt-0.5 shrink-0 opacity-70" />
                          )}
                          <span className="leading-snug">{walkInDetection.summaryText}</span>
                        </div>
                        {walkInDetection.matchedBy === 'placa_existente' &&
                          walkInDetection.matchedCustomer && (
                            <button
                              type="button"
                              onClick={() => {
                                setCustomerMode('cadastrado');
                                setSelectedCustomerId(walkInDetection.matchedCustomer!.id);
                                setSelectedCategory(
                                  resolveCustomerVehicleCategory(walkInDetection.matchedCustomer!)
                                );
                                setCategoryTouched(false);
                              }}
                              className="self-start text-[11px] font-semibold underline cursor-pointer"
                            >
                              Vincular a {walkInDetection.matchedCustomer.name}
                            </button>
                          )}
                      </div>
                    )}

                    <input
                      value={walkName}
                      onChange={(e) => setWalkName(e.target.value)}
                      placeholder="Nome completo do cliente"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        value={walkPhone}
                        onChange={(e) => setWalkPhone(e.target.value)}
                        placeholder="WhatsApp (DDD)"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                      />
                      <input
                        value={walkColor}
                        onChange={(e) => setWalkColor(e.target.value)}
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
                      const target = customers.find((c) => c.id === nextId);
                      if (target) {
                        setSelectedCategory(resolveCustomerVehicleCategory(target));
                        setCategoryTouched(false);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} — {c.planId ? 'Clube' : 'Avulso'} ({c.plate} ·{' '}
                        {getVehicleCategoryMeta(resolveCustomerVehicleCategory(c)).shortLabel})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* Payment Method */}
            <PaymentMethodSelector
              value={paymentMethod}
              onChange={setPaymentMethod}
              options={WALK_IN_PAYMENT_METHODS}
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
                placeholder="Ex.: sem silicone no painel, foco nos tapetes..."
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
              disabled={(!selectedWash && selectedExtras.length === 0) || (requiresClientDeposit && !depositConfirmed)}
              className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer ${themePalette.primaryBtn}`}
            >
              <FileText className="w-4 h-4" />
              {requiresClientDeposit
                ? `Pagar sinal (${formatCurrencyBRL(clientDeposit.depositAmount)}) e agendar`
                : 'Confirmar pedido e emitir recibo'}
            </button>
          </form>

          {onOpenQrCard && (lockedCustomerId || selectedCustomerId) && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                  <QrCode className="w-4 h-4 text-slate-700" />
                  Cartão Fidelidade Avulso (10ª grátis)
                </p>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  QR Code escaneável para carimbar cada lavagem e premiar o cliente avulso na 10ª visita.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenQrCard(lockedCustomerId ?? selectedCustomerId)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-900 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Ver / Imprimir QR
              </button>
            </div>
          )}

          {onNavigateToPlans && (
            <div className="bg-slate-900 text-white rounded-2xl p-5 space-y-2">
              <p className="text-xs font-semibold text-amber-300">
                Quer economizar todos os meses?
              </p>
              <p className="text-xs text-slate-300 leading-relaxed">
                Os 3 planos do clube têm ciclo de 30 dias, prioridade na fila e cupons em parceiros (lavagens não acumulam de um dia para o outro).
              </p>
              <button
                type="button"
                onClick={onNavigateToPlans}
                className="text-xs font-semibold text-white underline hover:text-amber-200 cursor-pointer pt-1"
              >
                Conhecer planos do clube
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* ADM Create / Edit Extra Service Modal */}
      {extraModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="extra-modal-title"
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 id="extra-modal-title" className="font-display text-base font-semibold text-slate-900">
                {editingExtra ? 'Editar serviço extra' : 'Novo serviço extra'}
              </h2>
              <button
                type="button"
                onClick={() => setExtraModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExtra} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome do serviço extra
                </label>
                <input
                  required
                  value={extraName}
                  onChange={(e) => setExtraName(e.target.value)}
                  placeholder="Ex.: Impermeabilização de bancos"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Descrição curta
                </label>
                <textarea
                  rows={2}
                  value={extraDesc}
                  onChange={(e) => setExtraDesc(e.target.value)}
                  placeholder="Explique o benefício do serviço..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Preço (R$)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={extraPrice}
                    onChange={(e) => setExtraPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Duração (min)
                  </label>
                  <input
                    type="number"
                    min={5}
                    step={5}
                    required
                    value={extraDuration}
                    onChange={(e) => setExtraDuration(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setExtraModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={`px-5 py-2 text-xs font-semibold rounded-lg cursor-pointer ${themePalette.primaryBtn}`}
                >
                  Salvar extra
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
