import { useMemo, useState } from 'react';
import {
  Bike,
  Check,
  CheckCircle2,
  Clock,
  FileText,
  MessageCircle,
  ShieldCheck,
} from 'lucide-react';
import { PaymentMethodSelector } from './ui/PaymentMethodSelector';
import {
  DEFAULT_SERVICE_PRICING,
  MOTO_SIZE_OPTIONS,
  TIME_SLOTS,
  type MotoSizeId,
} from '../data/seed';
import type {
  Appointment,
  Customer,
  FinancialSettings,
  PaymentMethod,
  ProximityConfig,
  ServicePricingConfig,
} from '../types/lavajato';
import {
  buildWhatsAppUrl,
  formatCurrencyBRL,
  formatDateBR,
  formatPlate,
  formatTodayISO,
} from '../utils/geo';
import {
  addMinutesToTimeSlot,
  BOOKING_ARRIVAL_TOLERANCE_MINUTES,
  buildManagementBookingWhatsAppMessage,
  calcBookingDeposit,
  type ScreenThemePalette,
} from '../utils/plans';

export interface MotoBookingPayload {
  customerId: string;
  service: string;
  vehicleLabel: string;
  plate: string;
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
  fromCustomerPortal?: boolean;
}

interface MotosViewProps {
  mode: 'adm' | 'cliente';
  customers: Customer[];
  lockedCustomerId?: string;
  appointments: Appointment[];
  proximityConfig: ProximityConfig;
  financialSettings: FinancialSettings;
  servicePricing?: ServicePricingConfig;
  themePalette: ScreenThemePalette;
  onBookMoto: (payload: MotoBookingPayload) => void;
  onOpenReceipt?: (appointmentId: string) => void;
  onEditPrices?: () => void;
}

function calcMotoPrice(
  basePrice: number,
  sizeId: MotoSizeId,
  multipliers: Record<MotoSizeId, number>
): number {
  const mult = multipliers[sizeId] ?? 1;
  return Math.round(basePrice * mult);
}

const DEPOSIT_METHODS: PaymentMethod[] = [
  'PIX',
  'Cartão de Crédito',
  'Cartão de Débito',
  'Dinheiro',
];

export function MotosView({
  mode,
  customers,
  lockedCustomerId,
  appointments,
  proximityConfig,
  financialSettings,
  servicePricing = DEFAULT_SERVICE_PRICING,
  themePalette,
  onBookMoto,
  onOpenReceipt,
  onEditPrices,
}: MotosViewProps) {
  const today = formatTodayISO();
  const isClient = mode === 'cliente';
  const motoWashes = servicePricing.motoWashes.length
    ? servicePricing.motoWashes
    : DEFAULT_SERVICE_PRICING.motoWashes;
  const motoMultipliers = servicePricing.motoSizeMultipliers ?? DEFAULT_SERVICE_PRICING.motoSizeMultipliers;

  const [selectedWashId, setSelectedWashId] = useState<'simples' | 'detalhada' | 'premium'>('detalhada');
  const [sizeId, setSizeId] = useState<MotoSizeId>('baixa');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    lockedCustomerId ?? customers[0]?.id ?? ''
  );
  const [motoModel, setMotoModel] = useState('');
  const [motoColor, setMotoColor] = useState('Preta');
  const [motoPlate, setMotoPlate] = useState('');
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('10:00');
  const [notes, setNotes] = useState('');

  // Deposit payment state (mandatory for customer portal bookings)
  const availableDepositMethods = useMemo(() => {
    const list = DEPOSIT_METHODS.filter((m) => {
      if (m === 'PIX') return financialSettings.acceptedMethods.pix;
      if (m === 'Cartão de Crédito') return financialSettings.acceptedMethods.creditCard;
      if (m === 'Cartão de Débito') return financialSettings.acceptedMethods.debitCard;
      if (m === 'Dinheiro') return financialSettings.acceptedMethods.cash;
      return true;
    });
    return list.length > 0 ? list : DEPOSIT_METHODS;
  }, [financialSettings.acceptedMethods]);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    availableDepositMethods[0] ?? 'PIX'
  );
  const effectivePaymentMethod: PaymentMethod = isClient
    ? availableDepositMethods.includes(paymentMethod)
      ? paymentMethod
      : (availableDepositMethods[0] ?? 'PIX')
    : paymentMethod;
  const [depositChecked, setDepositChecked] = useState(false);
  const [lastBooking, setLastBooking] = useState<{
    service: string;
    vehicleLabel: string;
    plate: string;
    date: string;
    time: string;
    totalPrice: number;
    depositAmount: number;
    remainingAmount: number;
    paymentMethod: PaymentMethod;
    whatsappUrl: string;
  } | null>(null);

  const activeCustomer =
    customers.find((c) => c.id === (lockedCustomerId ?? selectedCustomerId)) ??
    customers[0] ??
    null;

  const selectedWash =
    motoWashes.find((w) => w.id === selectedWashId) ?? motoWashes[1] ?? motoWashes[0];
  const selectedSize =
    MOTO_SIZE_OPTIONS.find((s) => s.id === sizeId) ?? MOTO_SIZE_OPTIONS[0];
  const finalPrice = calcMotoPrice(selectedWash.basePrice, sizeId, motoMultipliers);
  const deposit = calcBookingDeposit(finalPrice, false);
  const managementPhone = proximityConfig.managementPhone?.replace(/\D/g, '') || '';

  const motoAppointments = useMemo(
    () =>
      appointments
        .filter((a) => a.service.toLowerCase().includes('moto'))
        .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`)),
    [appointments]
  );


  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCustomer) return;
    if (deposit.required && !depositChecked) return;

    const cleanModel = motoModel.trim() || `Moto ${selectedSize.shortLabel}`;
    const cleanColor = motoColor.trim() || 'Padrão';
    const cleanPlate = motoPlate.trim() ? formatPlate(motoPlate) : activeCustomer.plate;
    const serviceLabel = `Moto · ${selectedWash.name} (${selectedSize.shortLabel})`;
    const vehicleLabel = `${cleanModel} · ${cleanColor}`;
    const deadlineTime = addMinutesToTimeSlot(time, BOOKING_ARRIVAL_TOLERANCE_MINUTES);

    const fullNotes = [
      `Cilindrada: ${selectedSize.label}`,
      deposit.required
        ? `Sinal 50% pago (${formatCurrencyBRL(deposit.depositAmount)} via ${effectivePaymentMethod})`
        : `Pagamento via ${effectivePaymentMethod}`,
      `Tolerância ${BOOKING_ARRIVAL_TOLERANCE_MINUTES} min (até ${deadlineTime})`,
      notes.trim(),
    ]
      .filter(Boolean)
      .join(' · ');

    onBookMoto({
      customerId: activeCustomer.id,
      service: serviceLabel,
      vehicleLabel,
      plate: cleanPlate,
      price: finalPrice,
      date,
      time,
      notes: fullNotes,
      coveredByPlan: false,
      depositRequired: deposit.required,
      depositPercent: deposit.required ? deposit.percent : undefined,
      depositAmount: deposit.required ? deposit.depositAmount : undefined,
      remainingAmount: deposit.required ? deposit.remainingAmount : undefined,
      depositPaid: deposit.required,
      depositPaymentMethod: effectivePaymentMethod,
      fromCustomerPortal: isClient,
    });

    const msg = buildManagementBookingWhatsAppMessage({
      shopName: proximityConfig.shopName,
      customerName: activeCustomer.name,
      customerPhone: activeCustomer.phone,
      vehicleLabel,
      plate: cleanPlate,
      service: serviceLabel,
      dateBR: formatDateBR(date),
      time,
      totalFormatted: formatCurrencyBRL(finalPrice),
      depositFormatted: deposit.required ? formatCurrencyBRL(deposit.depositAmount) : undefined,
      remainingFormatted: deposit.required ? formatCurrencyBRL(deposit.remainingAmount) : undefined,
      depositPaymentMethod: effectivePaymentMethod,
    });

    setLastBooking({
      service: serviceLabel,
      vehicleLabel,
      plate: cleanPlate,
      date,
      time,
      totalPrice: finalPrice,
      depositAmount: deposit.required ? deposit.depositAmount : 0,
      remainingAmount: deposit.required ? deposit.remainingAmount : finalPrice,
      paymentMethod: effectivePaymentMethod,
      whatsappUrl: buildWhatsAppUrl(managementPhone || activeCustomer.phone, msg),
    });

    setNotes('');
    setDepositChecked(false);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Bike className={`w-7 h-7 ${themePalette.accentText}`} />
            Lavagem de Motos
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Escolha entre os 3 tipos de lavagem especializados para motocicletas e ajuste pela cilindrada. Agendamento somente com sinal de 50% pago e tolerância de {BOOKING_ARRIVAL_TOLERANCE_MINUTES} min.
            {!isClient && onEditPrices && (
              <>
                {' '}
                <button
                  type="button"
                  onClick={onEditPrices}
                  className="font-semibold text-slate-800 underline hover:text-slate-950 cursor-pointer"
                >
                  Editar preços
                </button>
              </>
            )}
          </p>
        </div>

        {/* Size / Cilindrada Segmented Selector */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto shrink-0">
          {MOTO_SIZE_OPTIONS.map((size) => (
            <button
              key={size.id}
              type="button"
              onClick={() => setSizeId(size.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sizeId === size.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {size.shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* 3 Wash Types Showcase */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
        {motoWashes.map((wash, idx) => {
          const washPrice = calcMotoPrice(wash.basePrice, sizeId, motoMultipliers);
          const washDeposit = calcBookingDeposit(washPrice, false);
          const selected = selectedWashId === wash.id;
          const isFeatured = wash.id === 'detalhada';

          return (
            <article
              key={wash.id}
              className={`rounded-2xl border p-6 flex flex-col justify-between gap-5 transition-colors ${
                selected
                  ? 'bg-slate-950 text-white border-slate-900'
                  : 'bg-white text-slate-900 border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className={selected ? 'text-slate-300 font-medium' : 'text-slate-500 font-medium'}>
                    Opção 0{idx + 1} · {wash.durationMinutes} min
                  </span>
                  {isFeatured && (
                    <span className={selected ? 'text-amber-300 font-semibold' : 'text-amber-700 font-semibold'}>
                      Mais escolhida
                    </span>
                  )}
                </div>

                <div>
                  <h2 className={`font-display text-xl font-semibold ${selected ? 'text-white' : 'text-slate-900'}`}>
                    {wash.name}
                  </h2>
                  <p className={`text-xs mt-1 leading-relaxed ${selected ? 'text-slate-300' : 'text-slate-500'}`}>
                    {wash.tagline}
                  </p>
                </div>

                <div className="pt-1">
                  <p className={`font-mono text-3xl font-semibold tabular-nums ${selected ? 'text-white' : 'text-slate-900'}`}>
                    {formatCurrencyBRL(washPrice)}
                  </p>
                  <p className={`text-xs mt-1 tabular-nums ${selected ? 'text-slate-300' : 'text-slate-500'}`}>
                    {selectedSize.label} · Sinal 50%: {formatCurrencyBRL(washDeposit.depositAmount)}
                  </p>
                </div>

                <ul className="space-y-2 pt-2 border-t border-current/10">
                  {wash.highlights.map((item) => (
                    <li
                      key={item}
                      className={`flex items-start gap-2 text-xs leading-relaxed ${
                        selected ? 'text-slate-200' : 'text-slate-600'
                      }`}
                    >
                      <Check
                        className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                          selected ? 'text-emerald-400' : 'text-emerald-600'
                        }`}
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => setSelectedWashId(wash.id)}
                className={`w-full py-2.5 px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  selected
                    ? 'bg-white text-slate-950 hover:bg-slate-100'
                    : 'bg-slate-900 text-white hover:bg-slate-800'
                }`}
              >
                {selected ? 'Tipo selecionado' : `Selecionar ${wash.name}`}
              </button>
            </article>
          );
        })}
      </div>

      {/* Confirmation Banner after booking */}
      {lastBooking && (
        <section
          className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          role="status"
        >
          <div className="space-y-1">
            <p className="text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" />
              {isClient
                ? 'Agendamento concluído — aguardando confirmação da gestão'
                : 'Lavagem de moto registrada com sucesso'}
            </p>
            <h3 className="font-display text-lg font-semibold text-slate-900">
              {lastBooking.service} · {lastBooking.vehicleLabel} ({lastBooking.plate})
            </h3>
            <p className="text-xs text-slate-700 tabular-nums">
              {formatDateBR(lastBooking.date)} às {lastBooking.time} · Total{' '}
              <strong>{formatCurrencyBRL(lastBooking.totalPrice)}</strong>
              {lastBooking.depositAmount > 0
                ? ` · Sinal 50% pago: ${formatCurrencyBRL(lastBooking.depositAmount)} (${lastBooking.paymentMethod}) · Restante: ${formatCurrencyBRL(lastBooking.remainingAmount)}`
                : ''}{' '}
              · <strong className="text-amber-900">Chegar até {addMinutesToTimeSlot(lastBooking.time, BOOKING_ARRIVAL_TOLERANCE_MINUTES)} ({BOOKING_ARRIVAL_TOLERANCE_MINUTES} min)</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={lastBooking.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              {isClient ? 'Avisar gestão no WhatsApp' : 'Enviar aviso no WhatsApp'}
            </a>
            <button
              type="button"
              onClick={() => setLastBooking(null)}
              className="px-3 py-2.5 rounded-lg border border-emerald-300 text-emerald-900 text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </section>
      )}

      {/* Booking / Registration Form */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {isClient ? 'Agendar minha moto' : 'Registrar atendimento de moto'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Serviço selecionado:{' '}
              <strong className="text-slate-900">
                {selectedWash.name} ({selectedSize.shortLabel}) — {formatCurrencyBRL(finalPrice)}
              </strong>
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {!isClient && (
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">Cliente</span>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
                  required
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.phone}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block sm:col-span-1">
                <span className="block text-xs font-medium text-slate-700 mb-1">Modelo da moto</span>
                <input
                  type="text"
                  value={motoModel}
                  onChange={(e) => setMotoModel(e.target.value)}
                  placeholder="Ex.: CB 500F, MT-03"
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">Cor</span>
                <input
                  type="text"
                  value={motoColor}
                  onChange={(e) => setMotoColor(e.target.value)}
                  placeholder="Ex.: Preta"
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">Placa</span>
                <input
                  type="text"
                  value={motoPlate}
                  onChange={(e) => setMotoPlate(formatPlate(e.target.value))}
                  placeholder="ABC-1D23"
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg font-mono uppercase"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">Data</span>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg tabular-nums"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">Horário</span>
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
              </label>
            </div>

            {/* Mandatory 50% Deposit & 15-minute tolerance step */}
            {deposit.required && (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      Agendamento somente mediante pagamento de 50%
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Sem efetuar o pagamento dos 50%, o agendamento não será efetuado.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-1 text-center tabular-nums">
                  <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                    <p className="text-[11px] text-slate-500">Total</p>
                    <p className="font-mono text-sm font-semibold text-slate-900">
                      {formatCurrencyBRL(finalPrice)}
                    </p>
                  </div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
                    <p className="text-[11px] text-emerald-800">Sinal agora (50%)</p>
                    <p className="font-mono text-sm font-semibold text-emerald-900">
                      {formatCurrencyBRL(deposit.depositAmount)}
                    </p>
                  </div>
                  <div className="bg-white border border-slate-200 rounded-lg p-2.5">
                    <p className="text-[11px] text-slate-500">Na retirada (50%)</p>
                    <p className="font-mono text-sm font-semibold text-slate-900">
                      {formatCurrencyBRL(deposit.remainingAmount)}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-amber-950 leading-relaxed tabular-nums">
                  <strong>Regra de tolerância ({BOOKING_ARRIVAL_TOLERANCE_MINUTES} minutos):</strong>{' '}
                  após o horário agendado (<strong>{time}</strong>), o cliente tem até{' '}
                  <strong>{addMinutesToTimeSlot(time, BOOKING_ARRIVAL_TOLERANCE_MINUTES)}</strong>{' '}
                  para chegar. Caso não compareça, <strong>perderá a vez e o dinheiro dos 50%</strong>.
                </div>

                <PaymentMethodSelector
                  value={effectivePaymentMethod}
                  onChange={setPaymentMethod}
                  options={availableDepositMethods}
                  label="Escolha como pagar o sinal (50%)"
                  financialSettings={financialSettings}
                />

                <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={depositChecked}
                    onChange={(e) => setDepositChecked(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-emerald-600 rounded shrink-0"
                  />
                  <span>
                    Confirmo o pagamento do sinal de{' '}
                    <strong className="font-mono">{formatCurrencyBRL(deposit.depositAmount)}</strong>{' '}
                    (50%) via <strong>{effectivePaymentMethod}</strong> e ciência da tolerância de{' '}
                    <strong>{BOOKING_ARRIVAL_TOLERANCE_MINUTES} min</strong> (após{' '}
                    <strong className="font-mono">{addMinutesToTimeSlot(time, BOOKING_ARRIVAL_TOLERANCE_MINUTES)}</strong>
                    , perde a vez e os 50%).
                  </span>
                </label>
              </div>
            )}

            <label className="block">
              <span className="block text-xs font-medium text-slate-700 mb-1">
                Observações (opcional)
              </span>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: cuidado com escapamento quente, não molhar painel digital..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-none"
              />
            </label>

            <button
              type="submit"
              disabled={!activeCustomer || (deposit.required && !depositChecked)}
              className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold disabled:opacity-50 transition-colors cursor-pointer ${themePalette.primaryBtn}`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {deposit.required
                ? `Pagar sinal (${formatCurrencyBRL(deposit.depositAmount)}) e agendar`
                : `Confirmar lavagem de moto (${formatCurrencyBRL(finalPrice)})`}
            </button>
          </form>
        </section>

        {/* Recent Moto Appointments */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Agenda de motos
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {motoAppointments.length} registro(s)
            </span>
          </div>

          {motoAppointments.length === 0 ? (
            <div className="p-8 text-center space-y-1">
              <p className="text-sm font-semibold text-slate-900">
                Nenhuma lavagem de moto registrada
              </p>
              <p className="text-xs text-slate-500">
                Selecione um dos 3 tipos de lavagem ao lado para criar o primeiro agendamento.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {motoAppointments.slice(0, 8).map((appt) => (
                <li key={appt.id} className="px-5 py-3.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {appt.service}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {appt.customerName} · {appt.vehicleLabel} ({appt.plate})
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums shrink-0">
                      {formatCurrencyBRL(appt.price)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="w-3 h-3" />
                      {formatDateBR(appt.date)} às {appt.time} · {appt.status}
                      {appt.depositPaid && appt.depositAmount
                        ? ` · Sinal ${formatCurrencyBRL(appt.depositAmount)} pago`
                        : ''}
                    </span>
                    {appt.noShowForfeited ? (
                      <span className="text-[11px] font-semibold text-rose-700">
                        Perdeu a vez (+{appt.arrivalToleranceMinutes ?? BOOKING_ARRIVAL_TOLERANCE_MINUTES} min)
                        {appt.depositForfeited ? ' · 50% retido' : ''}
                      </span>
                    ) : null}
                    {onOpenReceipt && (
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(appt.id)}
                        className="inline-flex items-center gap-1 text-slate-700 font-semibold hover:text-slate-900 cursor-pointer"
                      >
                        <FileText className="w-3 h-3" />
                        Recibo
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
