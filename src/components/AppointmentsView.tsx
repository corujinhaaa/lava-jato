import { useMemo, useState } from 'react';
import {
  ArrowUp,
  Bell,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  List,
  MessageCircle,
  Pencil,
  Search,
  ShieldCheck,
  Trash2,
  UserX,
  X,
} from 'lucide-react';
import { DEFAULT_SERVICE_PRICING, TIME_SLOTS } from '../data/seed';
import type {
  Appointment,
  AppointmentStatus,
  BookingSource,
  Customer,
  FinancialSettings,
  LoyaltySettings,
  NotificationLog,
  PaymentMethod,
  ProximityConfig,
  ServicePricingConfig,
  ServiceReceipt,
  SubscriptionPlan,
} from '../types/lavajato';
import { PaymentMethodSelector } from './ui/PaymentMethodSelector';
import {
  buildWhatsAppUrl,
  formatCurrencyBRL,
  formatDateBR,
  formatTodayISO,
} from '../utils/geo';
import {
  addMinutesToTimeSlot,
  BOOKING_ARRIVAL_TOLERANCE_MINUTES,
  buildCustomerConfirmedWhatsAppMessage,
  buildNoShowForfeitedWhatsAppMessage,
  calcBookingDeposit,
  calcPlanServiceDiscount,
  getClubSecondWashDiscountInfo,
  getPlanRankInfo,
  isAppointmentPastTolerance,
  sortAppointmentsByPriority,
  type ScreenThemePalette,
} from '../utils/plans';
import {
  calcVehiclePrice,
  getVehicleCategoryMeta,
  resolveCustomerVehicleCategory,
} from '../utils/vehicles';

interface AppointmentsViewProps {
  appointments: Appointment[];
  receipts: ServiceReceipt[];
  customers: Customer[];
  plans: SubscriptionPlan[];
  proximityConfig: ProximityConfig;
  loyaltySettings: LoyaltySettings;
  financialSettings?: FinancialSettings;
  servicePricing?: ServicePricingConfig;
  themePalette: ScreenThemePalette;
  isCreateModalOpen: boolean;
  onCloseCreateModal: () => void;
  onOpenCreateModal: () => void;
  onCreateAppointment: (input: Omit<Appointment, 'id' | 'createdAt' | 'stampAwarded'>) => void;
  onUpdateAppointment: (id: string, input: Partial<Appointment>) => void;
  onUpdateStatus: (id: string, status: AppointmentStatus) => void;
  onConfirmAppointment: (appointmentId: string) => void;
  onMarkNoShow: (appointmentId: string) => void;
  onNotifyCarReady: (appointmentId: string) => void;
  onOpenReceipt: (appointmentId: string) => void;
  onDeleteAppointment: (id: string) => void;
  onLogWhatsApp: (customer: Customer, message: string, type: NotificationLog['type']) => void;
}

const STATUS_FILTERS: Array<'Todos' | 'Hoje' | 'Clube' | AppointmentStatus> = [
  'Todos',
  'Hoje',
  'Clube',
  'Pendente',
  'Confirmado',
  'Em lavagem',
  'Concluído',
  'Cancelado',
];

const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toISODate(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function parseISOParts(iso: string): { year: number; monthIndex: number; day: number } {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) {
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth(), day: now.getDate() };
  }
  return { year: y, monthIndex: m - 1, day: d };
}

function getStatusDotClass(status: AppointmentStatus): string {
  switch (status) {
    case 'Concluído':
      return 'bg-emerald-500';
    case 'Em lavagem':
      return 'bg-sky-500';
    case 'Cancelado':
      return 'bg-rose-400';
    case 'Confirmado':
      return 'bg-amber-500';
    default:
      return 'bg-slate-400';
  }
}

function getStatusChipClass(status: AppointmentStatus): string {
  switch (status) {
    case 'Concluído':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'Em lavagem':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'Cancelado':
      return 'bg-rose-50 text-rose-700 border-rose-200 line-through opacity-75';
    case 'Confirmado':
      return 'bg-amber-50 text-amber-900 border-amber-200';
    default:
      return 'bg-slate-50 text-slate-700 border-slate-200';
  }
}

function getWeekdayNameBR(iso: string): string {
  const { year, monthIndex, day } = parseISOParts(iso);
  const dt = new Date(year, monthIndex, day);
  return ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'][dt.getDay()];
}

export function AppointmentsView({
  appointments,
  receipts,
  customers,
  plans,
  proximityConfig,
  loyaltySettings,
  financialSettings,
  servicePricing = DEFAULT_SERVICE_PRICING,
  themePalette,
  isCreateModalOpen,
  onCloseCreateModal,
  onOpenCreateModal,
  onCreateAppointment,
  onUpdateAppointment,
  onUpdateStatus,
  onConfirmAppointment,
  onMarkNoShow,
  onNotifyCarReady,
  onOpenReceipt,
  onDeleteAppointment,
  onLogWhatsApp,
}: AppointmentsViewProps) {
  const serviceOptions =
    servicePricing.carWashes.length > 0
      ? servicePricing.carWashes
      : DEFAULT_SERVICE_PRICING.carWashes;
  const defaultServiceOpt = serviceOptions[1] ?? serviceOptions[0];
  const today = formatTodayISO();
  const todayParts = parseISOParts(today);
  const [viewMode, setViewMode] = useState<'calendario' | 'lista'>('calendario');
  const [calYear, setCalYear] = useState(todayParts.year);
  const [calMonth, setCalMonth] = useState(todayParts.monthIndex);
  const [selectedDay, setSelectedDay] = useState(today);
  const [calendarPanelScope, setCalendarPanelScope] = useState<'dia' | 'mes'>('dia');
  const [filter, setFilter] = useState<'Todos' | 'Hoje' | 'Clube' | AppointmentStatus>('Todos');
  const [sortMode, setSortMode] = useState<'prioridade' | 'horario'>('prioridade');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmNoShowId, setConfirmNoShowId] = useState<string | null>(null);

  // Form state
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? '');
  const [service, setService] = useState(defaultServiceOpt.name);
  const [price, setPrice] = useState(defaultServiceOpt.price);
  const [date, setDate] = useState(today);
  const [time, setTime] = useState('10:00');
  const [status, setStatus] = useState<AppointmentStatus>('Confirmado');
  const [bookingSource, setBookingSource] = useState<BookingSource>('clube');
  const [coveredByPlan, setCoveredByPlan] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('PIX');
  const [depositConfirmed, setDepositConfirmed] = useState(false);
  const [vipFastTrack, setVipFastTrack] = useState(false);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = appointments
      .filter((a) => {
        if (filter === 'Hoje') return a.date === today;
        if (filter === 'Clube') return a.bookingSource === 'clube';
        if (filter !== 'Todos') return a.status === filter;
        return true;
      })
      .filter((a) => {
        if (!q) return true;
        return (
          a.customerName.toLowerCase().includes(q) ||
          a.plate.toLowerCase().includes(q) ||
          a.service.toLowerCase().includes(q) ||
          a.vehicleLabel.toLowerCase().includes(q)
        );
      });

    if (sortMode === 'prioridade') {
      return sortAppointmentsByPriority(list, customers, plans);
    }
    return [...list].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  }, [appointments, filter, search, today, sortMode, customers, plans]);

  const monthPrefix = `${calYear}-${pad2(calMonth + 1)}`;

  const filteredByDate = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const appt of filtered) {
      const current = map.get(appt.date);
      if (current) current.push(appt);
      else map.set(appt.date, [appt]);
    }
    for (const [, list] of map) {
      list.sort((a, b) => a.time.localeCompare(b.time));
    }
    return map;
  }, [filtered]);

  const calendarCells = useMemo(() => {
    const firstDayOfWeek = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const prevMonthLastDate = new Date(calYear, calMonth, 0).getDate();
    const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];

    for (let i = firstDayOfWeek - 1; i >= 0; i -= 1) {
      const prevYear = calMonth === 0 ? calYear - 1 : calYear;
      const prevMonth = calMonth === 0 ? 11 : calMonth - 1;
      const day = prevMonthLastDate - i;
      cells.push({ iso: toISODate(prevYear, prevMonth, day), day, inMonth: false });
    }

    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push({ iso: toISODate(calYear, calMonth, d), day: d, inMonth: true });
    }

    const trailing = cells.length % 7 === 0 ? 0 : 7 - (cells.length % 7);
    for (let d = 1; d <= trailing; d += 1) {
      const nextYear = calMonth === 11 ? calYear + 1 : calYear;
      const nextMonth = calMonth === 11 ? 0 : calMonth + 1;
      cells.push({ iso: toISODate(nextYear, nextMonth, d), day: d, inMonth: false });
    }

    return cells;
  }, [calYear, calMonth]);

  const monthAppointments = useMemo(() => {
    const list = filtered.filter((a) => a.date.startsWith(monthPrefix));
    if (sortMode === 'prioridade') {
      return sortAppointmentsByPriority(list, customers, plans);
    }
    return [...list].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  }, [filtered, monthPrefix, sortMode, customers, plans]);

  const monthStats = useMemo(() => {
    const active = monthAppointments.filter((a) => a.status !== 'Cancelado');
    const revenue = active.reduce((sum, a) => sum + (a.coveredByPlan ? 0 : a.price), 0);
    return { total: monthAppointments.length, active: active.length, revenue };
  }, [monthAppointments]);

  const selectedDayAppointments = useMemo(() => {
    const list = filteredByDate.get(selectedDay) ?? [];
    if (sortMode === 'prioridade') {
      return sortAppointmentsByPriority(list, customers, plans);
    }
    return list;
  }, [filteredByDate, selectedDay, sortMode, customers, plans]);

  const calendarPanelList =
    calendarPanelScope === 'mes' ? monthAppointments : selectedDayAppointments;

  const goToPrevMonth = () => {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const goToNextMonth = () => {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const goToToday = () => {
    setCalYear(todayParts.year);
    setCalMonth(todayParts.monthIndex);
    setSelectedDay(today);
    setCalendarPanelScope('dia');
  };

  const handleSelectCalendarDay = (iso: string, inMonth: boolean) => {
    setSelectedDay(iso);
    setCalendarPanelScope('dia');
    if (!inMonth) {
      const parts = parseISOParts(iso);
      setCalYear(parts.year);
      setCalMonth(parts.monthIndex);
    }
  };

  const selectedFormCustomer = customers.find((c) => c.id === customerId);
  const selectedFormRank = getPlanRankInfo(selectedFormCustomer?.planId, plans);
  const selectedFormCategory = resolveCustomerVehicleCategory(selectedFormCustomer);
  const selectedFormCategoryMeta = getVehicleCategoryMeta(selectedFormCategory);
  const selectedFormServiceOpt =
    serviceOptions.find((s) => s.name === service) ?? defaultServiceOpt;
  const formBaseVehiclePrice = calcVehiclePrice(
    selectedFormServiceOpt.price,
    selectedFormCategory
  );
  const secondWashInfo = getClubSecondWashDiscountInfo({
    customer: selectedFormCustomer,
    dateISO: date,
    appointments,
    basePrice: formBaseVehiclePrice,
    excludeAppointmentId: editingId,
  });
  const planServiceDiscount = secondWashInfo.eligible
    ? calcPlanServiceDiscount(0, null)
    : calcPlanServiceDiscount(formBaseVehiclePrice, selectedFormCustomer?.planId);

  const openForCreate = (prefillDate?: string) => {
    const targetDate = prefillDate ?? (viewMode === 'calendario' ? selectedDay : today);
    const first = customers[0];
    const firstCat = resolveCustomerVehicleCategory(first);
    const baseVehiclePrice = calcVehiclePrice(defaultServiceOpt.price, firstCat);
    const discount = getClubSecondWashDiscountInfo({
      customer: first,
      dateISO: targetDate,
      appointments,
      basePrice: baseVehiclePrice,
    });
    setEditingId(null);
    setCustomerId(first?.id ?? '');
    setService(defaultServiceOpt.name);
    setPrice(discount.eligible ? discount.finalPrice : baseVehiclePrice);
    setDate(targetDate);
    setTime('10:00');
    setStatus('Confirmado');
    setBookingSource(first?.planId ? 'clube' : 'balcao');
    setCoveredByPlan(Boolean(first?.planId) && !discount.eligible);
    setPaymentMethod('PIX');
    setDepositConfirmed(false);
    setFormError(null);
    setVipFastTrack(first?.planId === 'black');
    setNotes('');
    onOpenCreateModal();
  };

  const openForEdit = (appt: Appointment) => {
    setEditingId(appt.id);
    setCustomerId(appt.customerId);
    setService(appt.service);
    setPrice(appt.price);
    setDate(appt.date);
    setTime(appt.time);
    setStatus(appt.status);
    setBookingSource(appt.bookingSource ?? 'balcao');
    setCoveredByPlan(appt.coveredByPlan);
    setPaymentMethod(appt.depositPaymentMethod ?? 'PIX');
    setDepositConfirmed(Boolean(appt.depositPaid));
    setFormError(null);
    setVipFastTrack(Boolean(appt.vipFastTrack));
    setNotes(appt.notes ?? '');
    onOpenCreateModal();
  };

  const handleSelectCustomer = (nextId: string) => {
    setCustomerId(nextId);
    const c = customers.find((item) => item.id === nextId);
    if (c && !editingId) {
      const cat = resolveCustomerVehicleCategory(c);
      const opt = serviceOptions.find((s) => s.name === service);
      const baseVehiclePrice = opt ? calcVehiclePrice(opt.price, cat) : price;
      const discount = getClubSecondWashDiscountInfo({
        customer: c,
        dateISO: date,
        appointments,
        basePrice: baseVehiclePrice,
      });
      setPrice(discount.eligible ? discount.finalPrice : baseVehiclePrice);
      setCoveredByPlan(Boolean(c.planId) && !discount.eligible);
      setBookingSource(c.planId ? 'clube' : 'balcao');
      setVipFastTrack(getPlanRankInfo(c.planId, plans).rankOrder === 1);
    }
  };

  const handleSelectDate = (nextDate: string) => {
    setDate(nextDate);
    if (!editingId && selectedFormCustomer) {
      const discount = getClubSecondWashDiscountInfo({
        customer: selectedFormCustomer,
        dateISO: nextDate,
        appointments,
        basePrice: formBaseVehiclePrice,
      });
      setPrice(discount.eligible ? discount.finalPrice : formBaseVehiclePrice);
      setCoveredByPlan(Boolean(selectedFormCustomer.planId) && !discount.eligible);
    }
  };

  const handleSelectService = (serviceName: string) => {
    setService(serviceName);
    const opt = serviceOptions.find((s) => s.name === serviceName);
    if (opt) {
      const baseVehiclePrice = calcVehiclePrice(opt.price, selectedFormCategory);
      const discount = getClubSecondWashDiscountInfo({
        customer: selectedFormCustomer,
        dateISO: date,
        appointments,
        basePrice: baseVehiclePrice,
        excludeAppointmentId: editingId,
      });
      setPrice(discount.eligible ? discount.finalPrice : baseVehiclePrice);
    }
  };

  const formDeposit = calcBookingDeposit(Number(price) || 0, coveredByPlan);
  const requiresDepositForNew = !editingId && formDeposit.required;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const c = customers.find((item) => item.id === customerId);
    if (!c) return;

    if (requiresDepositForNew && !depositConfirmed) {
      setFormError(
        `O agendamento só pode ser efetuado mediante pagamento de 50% (${formatCurrencyBRL(formDeposit.depositAmount)}).`
      );
      return;
    }

    const deadlineTime = addMinutesToTimeSlot(time, BOOKING_ARRIVAL_TOLERANCE_MINUTES);
    const hasSecondWashBadge = notes.includes(secondWashInfo.badgeText);
    const finalNotes =
      secondWashInfo.eligible && !coveredByPlan && !hasSecondWashBadge
        ? notes.trim()
          ? `${secondWashInfo.badgeText} · ${notes.trim()}`
          : secondWashInfo.badgeText
        : notes.trim() || undefined;

    const depositFields = editingId
      ? {}
      : {
          depositRequired: formDeposit.required,
          depositPercent: formDeposit.required ? formDeposit.percent : 0,
          depositAmount: formDeposit.required ? formDeposit.depositAmount : 0,
          remainingAmount: formDeposit.required ? formDeposit.remainingAmount : 0,
          depositPaid: formDeposit.required ? true : false,
          depositPaidAt: formDeposit.required ? new Date().toISOString() : undefined,
        };

    const payload = {
      customerId: c.id,
      customerName: c.name,
      vehicleLabel: `${c.vehicleModel} · ${c.vehicleColor}`,
      vehicleCategory: selectedFormCategory,
      plate: c.plate,
      service,
      price: Number(price) || 0,
      date,
      time,
      status,
      bookingSource,
      priorityPlanId: c.planId,
      coveredByPlan,
      depositPaymentMethod: coveredByPlan ? 'Plano do Clube' : paymentMethod,
      arrivalToleranceMinutes: BOOKING_ARRIVAL_TOLERANCE_MINUTES,
      arrivalDeadlineTime: deadlineTime,
      vipFastTrack,
      notes: finalNotes,
      ...depositFields,
    };

    if (editingId) {
      onUpdateAppointment(editingId, payload);
    } else {
      onCreateAppointment(payload);
    }
    setEditingId(null);
    setDepositConfirmed(false);
    setFormError(null);
    onCloseCreateModal();
  };

  const buildAppointmentMsg = (appt: Appointment, customer: Customer) => {
    const first = customer.name.split(' ')[0];
    const rank = getPlanRankInfo(customer.planId, plans);
    if (appt.noShowForfeited) {
      return buildNoShowForfeitedWhatsAppMessage({
        shopName: proximityConfig.shopName,
        customerFirstName: first,
        vehicleLabel: appt.vehicleLabel,
        plate: appt.plate,
        service: appt.service,
        dateBR: formatDateBR(appt.date),
        time: appt.time,
        depositForfeitedFormatted:
          appt.depositForfeited && appt.depositAmount
            ? formatCurrencyBRL(appt.depositAmount)
            : undefined,
      });
    }
    if (appt.status === 'Concluído' || appt.status === 'Em lavagem') {
      return `Olá, ${first}! Seu ${customer.vehicleModel} (${customer.plate}) está sendo finalizado com atendimento ${rank.priorityLabel.toLowerCase()} no ${proximityConfig.shopName}. Selos atuais: ${customer.stamps}/${loyaltySettings.stampsGoal}.`;
    }
    return buildCustomerConfirmedWhatsAppMessage({
      shopName: proximityConfig.shopName,
      customerFirstName: first,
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
  };

  const showModal = isCreateModalOpen || editingId !== null;

  const slotConflict = useMemo(() => {
    if (!showModal) return null;
    const sameSlot = appointments.filter(
      (a) =>
        a.id !== editingId &&
        a.date === date &&
        a.time === time &&
        a.status !== 'Cancelado'
    );
    if (sameSlot.length === 0) return null;
    const lowerRankBooked = sameSlot.find((a) => {
      const c = customers.find((item) => item.id === a.customerId);
      const otherRank = getPlanRankInfo(a.priorityPlanId ?? c?.planId, plans).rankOrder;
      return selectedFormRank.rankOrder < otherRank;
    });
    if (lowerRankBooked) {
      return `Há uma reserva de plano com prioridade inferior (${lowerRankBooked.customerName}) nesse horário. Como ${selectedFormRank.rankLabel} tem prioridade maior, este agendamento ficará à frente na fila.`;
    }
    return `Já existe ${sameSlot.length} reserva(s) nesse horário (${sameSlot.map((s) => s.customerName).join(', ')}). A ordem será definida pelo plano do clube.`;
  }, [appointments, customers, date, editingId, plans, selectedFormRank, time, showModal]);

  const renderAppointmentsTable = (list: Appointment[], emptyTitle: string, emptyDesc: string, emptyActionDate?: string) => (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {list.length === 0 ? (
        <div className="p-10 text-center space-y-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">{emptyTitle}</p>
            <p className="text-xs text-slate-500 mt-1">{emptyDesc}</p>
          </div>
          {emptyActionDate && customers.length > 0 && (
            <button
              type="button"
              onClick={() => openForCreate(emptyActionDate)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${themePalette.primaryBtn}`}
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              Agendar em {formatDateBR(emptyActionDate)}
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="px-5 py-3">Ordem / Data</th>
                <th className="px-5 py-3">Cliente / Plano</th>
                <th className="px-5 py-3">Serviço / Origem</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Valor</th>
                <th className="px-5 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {list.map((appt, index) => {
                const customer = customers.find((c) => c.id === appt.customerId);
                const receipt = receipts.find((r) => r.appointmentId === appt.id);
                const rank = getPlanRankInfo(
                  appt.priorityPlanId !== undefined ? appt.priorityPlanId : customer?.planId,
                  plans
                );
                const msg = customer ? buildAppointmentMsg(appt, customer) : '';
                const isDeleting = confirmDeleteId === appt.id;
                const isConfirmingNoShow = confirmNoShowId === appt.id;
                const toleranceMin =
                  appt.arrivalToleranceMinutes ?? BOOKING_ARRIVAL_TOLERANCE_MINUTES;
                const tolerance = isAppointmentPastTolerance(
                  appt.date,
                  appt.time,
                  toleranceMin
                );
                const canMarkNoShow =
                  !appt.noShowForfeited &&
                  (appt.status === 'Pendente' || appt.status === 'Confirmado');

                return (
                  <tr key={appt.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        #{index + 1} · {formatDateBR(appt.date)}
                      </p>
                      <p className="font-mono text-xs text-slate-500 tabular-nums">
                        {appt.time}
                      </p>
                      {canMarkNoShow && (
                        <p
                          className={`text-[10px] font-semibold mt-0.5 tabular-nums flex items-center gap-1 ${
                            tolerance.isPast ? 'text-rose-700' : 'text-amber-700'
                          }`}
                        >
                          <Clock className="w-2.5 h-2.5" />
                          {tolerance.isPast
                            ? `Atrasado (+${tolerance.minutesLate} min)`
                            : `Até ${tolerance.deadlineTime} (${toleranceMin}m)`}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{appt.customerName}</p>
                      <p className={`text-xs font-semibold mt-0.5 ${rank.textClass}`}>
                        {rank.rankLabel}
                        {appt.vipFastTrack ? ' · Prioridade VIP' : ''}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {appt.vehicleLabel} ·{' '}
                        <span className="font-medium text-slate-700">
                          {getVehicleCategoryMeta(
                            appt.vehicleCategory ?? resolveCustomerVehicleCategory(customer)
                          ).shortLabel}
                        </span>{' '}
                        · <span className="font-mono">{appt.plate}</span>
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="text-slate-900">{appt.service}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {appt.bookingSource === 'clube' ? 'Agendado pelo Clube' : 'Balcão'} ·{' '}
                        {appt.coveredByPlan ? 'Coberto pelo plano' : 'Avulso'}
                        {appt.depositPaid && appt.depositAmount
                          ? ` · Sinal 50% pago (${formatCurrencyBRL(appt.depositAmount)})`
                          : ''}
                        {!appt.noShowForfeited &&
                        appt.depositPaid &&
                        appt.remainingAmount !== undefined &&
                        appt.remainingAmount > 0
                          ? ` · Resta ${formatCurrencyBRL(appt.remainingAmount)}`
                          : ''}
                      </p>
                      {appt.noShowForfeited ? (
                        <p className="text-[11px] font-semibold text-rose-700 mt-0.5">
                          Perdeu a vez (+{toleranceMin} min)
                          {appt.depositForfeited && appt.depositAmount
                            ? ` · Sinal 50% (${formatCurrencyBRL(appt.depositAmount)}) retido`
                            : ''}
                        </p>
                      ) : appt.managementConfirmed ? (
                        <p className="text-[11px] font-medium text-emerald-700 mt-0.5">
                          Confirmado pela gestão · tolerância {toleranceMin} min (até {tolerance.deadlineTime})
                        </p>
                      ) : appt.status === 'Pendente' ? (
                        <p className="text-[11px] font-medium text-amber-700 mt-0.5">
                          Aguardando confirmação · tolerância até {tolerance.deadlineTime}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      <select
                        aria-label={`Status do agendamento de ${appt.customerName}`}
                        value={appt.status}
                        onChange={(e) =>
                          onUpdateStatus(appt.id, e.target.value as AppointmentStatus)
                        }
                        className={`text-xs font-semibold rounded-md border px-2.5 py-1.5 bg-white cursor-pointer ${
                          appt.status === 'Concluído'
                            ? 'border-emerald-200 text-emerald-700'
                            : appt.status === 'Em lavagem'
                              ? 'border-sky-200 text-sky-700'
                              : appt.status === 'Cancelado'
                                ? 'border-rose-200 text-rose-700'
                                : 'border-amber-200 text-amber-800'
                        }`}
                      >
                        <option value="Pendente">Pendente</option>
                        <option value="Confirmado">Confirmado</option>
                        <option value="Em lavagem">Em lavagem</option>
                        <option value="Concluído">Concluído</option>
                        <option value="Cancelado">Cancelado</option>
                      </select>
                      {appt.stampAwarded && (
                        <p className="text-[11px] text-emerald-700 mt-1 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Selo lançado
                        </p>
                      )}
                      {receipt && (
                        <p className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                          {receipt.receiptNumber}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap font-mono text-xs font-semibold text-slate-900 tabular-nums">
                      {appt.coveredByPlan ? 'Plano' : formatCurrencyBRL(appt.price)}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {(appt.status === 'Pendente' || !appt.managementConfirmed) &&
                          appt.status !== 'Cancelado' &&
                          appt.status !== 'Concluído' && (
                            <button
                              type="button"
                              onClick={() => onConfirmAppointment(appt.id)}
                              className="inline-flex items-center gap-1 px-2.5 h-[36px] rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-xs font-semibold transition-colors cursor-pointer"
                              title="Confirmar agendamento pela gestão e liberar aviso no WhatsApp do cliente"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Confirmar
                            </button>
                          )}
                        {canMarkNoShow &&
                          (isConfirmingNoShow ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onMarkNoShow(appt.id);
                                  setConfirmNoShowId(null);
                                }}
                                className="px-2.5 h-[36px] rounded-lg bg-rose-600 text-white text-[11px] font-semibold hover:bg-rose-700 cursor-pointer"
                                title="Confirmar não comparecimento após 15 min e reter 50%"
                              >
                                Confirmar perda + 50%
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmNoShowId(null)}
                                className="px-2 h-[36px] rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 cursor-pointer"
                              >
                                Não
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmNoShowId(appt.id)}
                              className={`inline-flex items-center gap-1 px-2.5 h-[36px] rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                                tolerance.isPast
                                  ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                              }`}
                              title={`Marcar que o cliente não chegou em ${toleranceMin} min (perde a vez e o sinal de 50%)`}
                            >
                              <UserX className="w-3.5 h-3.5" />
                              {tolerance.isPast ? 'Perdeu a vez' : 'Faltou'}
                            </button>
                          ))}
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(appt.id)}
                          className={`inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg border transition-colors cursor-pointer ${
                            receipt
                              ? 'border-slate-300 bg-slate-100 text-slate-900 hover:bg-slate-200'
                              : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                          }`}
                          title={
                            receipt
                              ? `Ver recibo ${receipt.receiptNumber} (CNPJ: ${receipt.cnpj})`
                              : 'Emitir recibo com CNPJ'
                          }
                        >
                          <FileText className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateAppointment(appt.id, {
                              vipFastTrack: !appt.vipFastTrack,
                            })
                          }
                          className={`inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg border transition-colors cursor-pointer ${
                            appt.vipFastTrack
                              ? 'border-amber-300 bg-amber-50 text-amber-700'
                              : 'border-slate-200 text-slate-500 hover:bg-slate-100'
                          }`}
                          title={
                            appt.vipFastTrack
                              ? 'Remover passe rápido VIP'
                              : 'Priorizar na frente da fila'
                          }
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onNotifyCarReady(appt.id)}
                          className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 transition-colors cursor-pointer"
                          title="Notificar cliente no aplicativo que o carro está pronto"
                        >
                          <Bell className="w-4 h-4" />
                        </button>
                        {customer && (
                          <a
                            href={buildWhatsAppUrl(customer.phone, msg)}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() =>
                              onLogWhatsApp(
                                customer,
                                msg,
                                appt.status === 'Concluído' ? 'carro_pronto' : 'agendamento'
                              )
                            }
                            className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors"
                            title="Notificar cliente no WhatsApp"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => openForEdit(appt)}
                          className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                          title="Editar agendamento"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {isDeleting ? (
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteAppointment(appt.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer"
                          >
                            Confirmar
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(appt.id)}
                            className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg border border-slate-200 text-slate-500 hover:text-rose-700 hover:border-rose-200 transition-colors cursor-pointer"
                            title="Excluir agendamento"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
            Agendamentos & Prioridade
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Visualize os dias do mês e os serviços agendados. Membros de planos superiores têm prioridade na fila.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('calendario')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                viewMode === 'calendario'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Mês
            </button>
            <button
              type="button"
              onClick={() => setViewMode('lista')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                viewMode === 'lista'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Lista
            </button>
          </div>
          <button
            type="button"
            onClick={() => openForCreate()}
            disabled={customers.length === 0}
            className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${themePalette.primaryBtn}`}
          >
            <CalendarPlus className="w-4 h-4" />
            Novo Agendamento
          </button>
        </div>
      </div>

      {/* Filters, Sort Toggle & Search */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          {STATUS_FILTERS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setFilter(item);
                if (item === 'Hoje') {
                  goToToday();
                }
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === item
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setSortMode('prioridade')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                sortMode === 'prioridade'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ordenar: Plano
            </button>
            <button
              type="button"
              onClick={() => setSortMode('horario')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
                sortMode === 'horario'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ordenar: Horário
            </button>
          </div>

          <label className="relative block w-full sm:w-64 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar cliente, placa..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
            />
          </label>
        </div>
      </div>

      {viewMode === 'calendario' ? (
        <div className="space-y-5">
          {/* Monthly Calendar Grid */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            {/* Month Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-slate-50/70">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={goToPrevMonth}
                  aria-label="Mês anterior"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <h2 className="font-display text-lg font-semibold text-slate-900 min-w-[175px] text-center">
                  {MONTH_NAMES[calMonth]} de {calYear}
                </h2>
                <button
                  type="button"
                  onClick={goToNextMonth}
                  aria-label="Próximo mês"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={goToToday}
                  className="ml-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Hoje
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 tabular-nums">
                <span>
                  <strong className="text-slate-900">{monthStats.active}</strong> serviço(s) ativo(s) no mês
                </span>
                <span className="hidden sm:inline text-slate-300">·</span>
                <span>
                  Avulsos: <strong className="font-mono text-slate-900">{formatCurrencyBRL(monthStats.revenue)}</strong>
                </span>
              </div>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50/40">
              {WEEKDAY_LABELS.map((label) => (
                <div
                  key={label}
                  className="px-2 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                >
                  {label}
                </div>
              ))}
            </div>

            {/* Day Cells */}
            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
              {calendarCells.map((cell) => {
                const dayAppts = filteredByDate.get(cell.iso) ?? [];
                const isToday = cell.iso === today;
                const isSelected = cell.iso === selectedDay && calendarPanelScope === 'dia';
                const maxVisible = 3;
                const overflow = dayAppts.length - maxVisible;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => handleSelectCalendarDay(cell.iso, cell.inMonth)}
                    className={`min-h-[82px] sm:min-h-[112px] p-1.5 sm:p-2 text-left flex flex-col gap-1 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-inset focus:ring-sky-500 ${
                      !cell.inMonth
                        ? 'bg-slate-50/70 text-slate-400 hover:bg-slate-100/70'
                        : isSelected
                          ? 'bg-sky-50/70'
                          : 'bg-white hover:bg-slate-50/80'
                    } ${isSelected ? 'ring-2 ring-inset ring-sky-500' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span
                        className={`inline-flex items-center justify-center w-6 h-6 text-xs font-semibold rounded-full tabular-nums ${
                          isToday
                            ? 'bg-slate-900 text-white'
                            : cell.inMonth
                              ? 'text-slate-900'
                              : 'text-slate-400'
                        }`}
                      >
                        {cell.day}
                      </span>
                      {dayAppts.length > 0 && (
                        <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-bold rounded-full bg-slate-900/10 text-slate-800 tabular-nums">
                          {dayAppts.length}
                        </span>
                      )}
                    </div>

                    {/* Desktop/tablet: compact service chips inside day cell */}
                    <div className="hidden sm:flex flex-col gap-1 w-full overflow-hidden">
                      {dayAppts.slice(0, maxVisible).map((appt) => (
                        <div
                          key={appt.id}
                          className={`px-1.5 py-0.5 rounded border text-[10px] leading-tight truncate ${getStatusChipClass(appt.status)}`}
                          title={`${appt.time} · ${appt.service} — ${appt.customerName} (${appt.status})`}
                        >
                          <span className="font-mono font-semibold tabular-nums">{appt.time}</span>{' '}
                          <span className="font-medium">{appt.service}</span>
                        </div>
                      ))}
                      {overflow > 0 && (
                        <span className="text-[10px] font-semibold text-slate-500 px-1">
                          +{overflow} mais
                        </span>
                      )}
                    </div>

                    {/* Mobile: status dots preview */}
                    {dayAppts.length > 0 && (
                      <div className="flex sm:hidden flex-wrap gap-1 mt-auto pt-1">
                        {dayAppts.slice(0, 4).map((appt) => (
                          <span
                            key={appt.id}
                            className={`w-1.5 h-1.5 rounded-full ${getStatusDotClass(appt.status)}`}
                          />
                        ))}
                        {dayAppts.length > 4 && (
                          <span className="text-[9px] font-semibold text-slate-500 leading-none">
                            +{dayAppts.length - 4}
                          </span>
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Status Legend */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-5 py-2.5 border-t border-slate-100 bg-slate-50/50 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" /> Confirmado
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-sky-500" /> Em lavagem
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" /> Concluído
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-slate-400" /> Pendente
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-400" /> Cancelado
              </span>
            </div>
          </div>

          {/* Selected Day / Full Month Detail Panel */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-slate-900">
                  {calendarPanelScope === 'mes'
                    ? `Todos os agendamentos de ${MONTH_NAMES[calMonth]} (${monthAppointments.length})`
                    : `Serviços em ${formatDateBR(selectedDay)}`}
                  {calendarPanelScope === 'dia' && selectedDay === today && (
                    <span className="ml-2 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full align-middle">
                      Hoje
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {calendarPanelScope === 'mes'
                    ? 'Lista completa dos serviços agendados neste mês.'
                    : `${getWeekdayNameBR(selectedDay)} · ${selectedDayAppointments.length} serviço(s) agendado(s)`}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setCalendarPanelScope('dia')}
                    className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      calendarPanelScope === 'dia'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Dia selecionado
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalendarPanelScope('mes')}
                    className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                      calendarPanelScope === 'mes'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Todo o mês
                  </button>
                </div>

                {calendarPanelScope === 'dia' && customers.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openForCreate(selectedDay)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${themePalette.primaryBtn}`}
                  >
                    <CalendarPlus className="w-3.5 h-3.5" />
                    Agendar neste dia
                  </button>
                )}
              </div>
            </div>

            {renderAppointmentsTable(
              calendarPanelList,
              calendarPanelScope === 'mes'
                ? `Nenhum serviço agendado em ${MONTH_NAMES[calMonth]}`
                : `Nenhum serviço agendado para ${formatDateBR(selectedDay)}`,
              calendarPanelScope === 'mes'
                ? 'Ajuste os filtros ou clique em um dia do calendário para criar um agendamento.'
                : 'Clique abaixo para reservar um horário diretamente nesta data.',
              calendarPanelScope === 'dia' ? selectedDay : undefined
            )}
          </div>
        </div>
      ) : (
        renderAppointmentsTable(
          filtered,
          'Nenhum agendamento encontrado',
          'Ajuste os filtros ou registre um novo horário na agenda.'
        )
      )}

      {/* Create / Edit Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="appt-modal-title"
        >
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 id="appt-modal-title" className="font-display text-lg font-semibold text-slate-900">
                {editingId ? 'Editar agendamento' : 'Novo agendamento'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  onCloseCreateModal();
                }}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[85vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Cliente
                </label>
                <select
                  required
                  value={customerId}
                  onChange={(e) => handleSelectCustomer(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {customers.map((c) => {
                    const r = getPlanRankInfo(c.planId, plans);
                    return (
                      <option key={c.id} value={c.id}>
                        {c.name} — {r.rankLabel} ({c.plate})
                      </option>
                    );
                  })}
                </select>
                <p className={`text-xs font-medium mt-1.5 ${selectedFormRank.textClass}`}>
                  {selectedFormRank.rankLabel} · {selectedFormRank.priorityLabel} ·{' '}
                  <span className="text-slate-600">
                    Porte: {selectedFormCategoryMeta.shortLabel} (
                    {selectedFormCategoryMeta.multiplier === 1
                      ? 'base'
                      : `+${Math.round((selectedFormCategoryMeta.multiplier - 1) * 100)}%`}
                    )
                  </span>
                </p>
              </div>

              {secondWashInfo.eligible ? (
                <div className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2.5 leading-relaxed">
                  <strong>{secondWashInfo.badgeText}:</strong> este cliente do Clube já possui{' '}
                  {secondWashInfo.sameDayCount} lavagem(ns) nesta data. Valor reduzido de{' '}
                  <span className="line-through">{formatCurrencyBRL(secondWashInfo.originalPrice)}</span>{' '}
                  para <strong>{formatCurrencyBRL(secondWashInfo.finalPrice)}</strong> (economia de{' '}
                  {formatCurrencyBRL(secondWashInfo.discountAmount)}).
                </div>
              ) : (
                planServiceDiscount.eligible && (
                  <div className="text-xs text-sky-900 bg-sky-50 border border-sky-200 rounded-lg px-3 py-2 leading-relaxed">
                    <strong>{planServiceDiscount.label}:</strong> serviços extras ou fora da cota do plano têm{' '}
                    <strong>{planServiceDiscount.percent}% de desconto</strong> ({formatCurrencyBRL(planServiceDiscount.finalPrice)} em vez de{' '}
                    <span className="line-through">{formatCurrencyBRL(planServiceDiscount.originalPrice)}</span>).
                  </div>
                )
              )}

              {slotConflict && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">
                  {slotConflict}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Serviço
                  </label>
                  <select
                    value={service}
                    onChange={(e) => handleSelectService(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {serviceOptions.map((opt) => (
                      <option key={opt.id} value={opt.name}>
                        {opt.name} ({formatCurrencyBRL(calcVehiclePrice(opt.price, selectedFormCategory))})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Valor (R$)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Data
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => handleSelectDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Horário
                  </label>
                  <select
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono tabular-nums"
                  >
                    {TIME_SLOTS.map((slot) => (
                      <option key={slot} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Origem
                  </label>
                  <select
                    value={bookingSource}
                    onChange={(e) => setBookingSource(e.target.value as BookingSource)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="clube">Pelo Clube (prioridade)</option>
                    <option value="balcao">Balcão / Avulso</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={coveredByPlan}
                    onChange={(e) => setCoveredByPlan(e.target.checked)}
                    className="w-4 h-4 accent-sky-600 rounded"
                  />
                  Serviço coberto pelo plano mensal do cliente
                </label>
                <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={vipFastTrack}
                    onChange={(e) => setVipFastTrack(e.target.checked)}
                    className="w-4 h-4 accent-amber-600 rounded"
                  />
                  Passe rápido VIP (sobe à frente no mesmo plano)
                </label>
              </div>

              {!coveredByPlan && (
                <PaymentMethodSelector
                  value={paymentMethod}
                  onChange={setPaymentMethod}
                  options={['PIX', 'Cartão de Crédito', 'Cartão de Débito', 'Dinheiro'] as PaymentMethod[]}
                  label={requiresDepositForNew ? 'Forma de pagamento do sinal (50%)' : 'Forma de pagamento'}
                  financialSettings={financialSettings}
                  compact
                />
              )}

              {requiresDepositForNew ? (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    Agendamento somente mediante 50% pago
                  </p>
                  <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                    <div className="bg-white border border-slate-200 rounded-lg p-2">
                      <p className="text-[10px] text-slate-500">Total</p>
                      <p className="font-mono text-xs font-semibold text-slate-900">
                        {formatCurrencyBRL(formDeposit.totalPrice)}
                      </p>
                    </div>
                    <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2">
                      <p className="text-[10px] text-emerald-800">Sinal 50%</p>
                      <p className="font-mono text-xs font-semibold text-emerald-900">
                        {formatCurrencyBRL(formDeposit.depositAmount)}
                      </p>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-lg p-2">
                      <p className="text-[10px] text-slate-500">Retirada</p>
                      <p className="font-mono text-xs font-semibold text-slate-900">
                        {formatCurrencyBRL(formDeposit.remainingAmount)}
                      </p>
                    </div>
                  </div>
                  <p className="text-[11px] text-amber-950 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 leading-relaxed tabular-nums">
                    <strong>Tolerância de {BOOKING_ARRIVAL_TOLERANCE_MINUTES} minutos:</strong>{' '}
                    chegar até <strong>{addMinutesToTimeSlot(time, BOOKING_ARRIVAL_TOLERANCE_MINUTES)}</strong>.{' '}
                    Se não comparecer, perde a vez e o valor dos 50%.
                  </p>
                  <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={depositConfirmed}
                      onChange={(e) => setDepositConfirmed(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-emerald-600 rounded shrink-0"
                    />
                    <span>
                      Confirmo que o cliente pagou 50% (
                      <strong className="font-mono">
                        {formatCurrencyBRL(formDeposit.depositAmount)}
                      </strong>
                      ) via <strong>{paymentMethod}</strong> (sem pagamento não agenda).
                    </span>
                  </label>
                </div>
              ) : (
                <p className="text-[11px] text-amber-950 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed tabular-nums">
                  <strong>Tolerância de {BOOKING_ARRIVAL_TOLERANCE_MINUTES} min:</strong>{' '}
                  o cliente tem até <strong>{addMinutesToTimeSlot(time, BOOKING_ARRIVAL_TOLERANCE_MINUTES)}</strong>{' '}
                  para chegar; após esse prazo, perde a vez.
                </p>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Observações
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex.: atenção às rodas, sem perfume no interior..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-none"
                />
              </div>

              {formError && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setFormError(null);
                    onCloseCreateModal();
                  }}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={requiresDepositForNew && !depositConfirmed}
                  className={`px-5 py-2 text-sm font-semibold rounded-lg disabled:opacity-50 cursor-pointer ${themePalette.primaryBtn}`}
                >
                  {editingId
                    ? 'Salvar alterações'
                    : requiresDepositForNew
                      ? `Confirmar 50% (${formatCurrencyBRL(formDeposit.depositAmount)}) e agendar`
                      : 'Confirmar agendamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
