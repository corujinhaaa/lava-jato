import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  Bell,
  Bike,
  Cake,
  CalendarPlus,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Crown,
  FileText,
  Gift,
  LayoutGrid,
  Lock,
  MapPin,
  MessageCircle,
  Package,
  Play,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { HERO_CAROUSEL_IMAGES } from '../data/seed';
import type {
  Appointment,
  AppointmentStatus,
  Customer,
  LoyaltySettings,
  NavSection,
  NotificationLog,
  PartnerOffer,
  ProximityConfig,
  ServiceReceipt,
  SubscriptionPlan,
} from '../types/lavajato';
import {
  buildBirthdayCouponCode,
  buildBirthdayMessage,
  buildWhatsAppUrl,
  formatCurrencyBRL,
  formatDateTimeBR,
  formatTodayISO,
  getBirthdayStatus,
} from '../utils/geo';
import {
  addMinutesToTimeSlot,
  BOOKING_ARRIVAL_TOLERANCE_MINUTES,
  getPlanPriceForCategory,
  getPlanRankInfo,
  sortAppointmentsByPriority,
  sortPlansByPriority,
  type ScreenThemePalette,
} from '../utils/plans';
import { resolveCustomerVehicleCategory } from '../utils/vehicles';
import {
  LiveRampLineupCard,
  buildLocalQueueSnapshot,
} from './LiveRampLineupCard';
import { AnimatedOwlLogo } from './ui/AnimatedOwlLogo';
import { PWAInstallButton } from './ui/PWAInstallButton';
import { ResilientImage } from './ui/ResilientImage';

interface DashboardViewProps {
  customers: Customer[];
  appointments: Appointment[];
  receipts: ServiceReceipt[];
  plans: SubscriptionPlan[];
  partners: PartnerOffer[];
  notifications: NotificationLog[];
  proximityConfig: ProximityConfig;
  loyaltySettings: LoyaltySettings;
  themePalette: ScreenThemePalette;
  onNavigate: (section: NavSection) => void;
  onNewAppointment: () => void;
  onUpdateAppointmentStatus: (id: string, status: AppointmentStatus) => void;
  onNotifyCarReady: (appointmentId: string) => void;
  onOpenReceipt: (appointmentId: string) => void;
  onSendBirthdayGift: (customerId: string) => void;
  onLogWhatsApp: (customer: Customer, message: string, type: NotificationLog['type']) => void;
  insideRadiusCount: number;
  lowStockCount?: number;
  onOpenBackupSecurity?: () => void;
}

export function DashboardView({
  customers,
  appointments,
  receipts,
  plans,
  partners,
  notifications,
  proximityConfig,
  loyaltySettings,
  themePalette,
  onNavigate,
  onNewAppointment,
  onUpdateAppointmentStatus,
  onNotifyCarReady,
  onOpenReceipt,
  onSendBirthdayGift,
  onLogWhatsApp,
  insideRadiusCount,
  lowStockCount = 0,
  onOpenBackupSecurity,
}: DashboardViewProps) {
  const today = formatTodayISO();
  const todayAppointments = sortAppointmentsByPriority(
    appointments.filter((a) => a.date === today),
    customers,
    plans
  );

  const rankedPlans = sortPlansByPriority(plans);
  const activeSubscribers = customers.filter((c) => c.planId !== null);
  const monthlyRecurringRevenue = activeSubscribers.reduce((sum, c) => {
    const plan = plans.find((p) => p.id === c.planId);
    if (!plan) return sum;
    return sum + getPlanPriceForCategory(plan, resolveCustomerVehicleCategory(c));
  }, 0);

  const readyToRedeem = customers.filter((c) => c.stamps >= loyaltySettings.stampsGoal);
  const proximityAlerts = notifications.filter((n) => n.type === 'proximidade').length;
  const currentYear = new Date().getFullYear();

  const birthdayCustomers = customers
    .map((c) => ({ customer: c, bday: getBirthdayStatus(c.birthDate) }))
    .filter((item) => item.bday.isThisMonth)
    .sort((a, b) => {
      if (a.bday.isToday !== b.bday.isToday) return a.bday.isToday ? -1 : 1;
      return (a.bday.daysUntil ?? 999) - (b.bday.daysUntil ?? 999);
    });

  const findCustomer = (id: string) => customers.find((c) => c.id === id);

  const [activeSlide, setActiveSlide] = useState(0);
  const [carouselPaused, setCarouselPaused] = useState(false);

  useEffect(() => {
    if (carouselPaused || HERO_CAROUSEL_IMAGES.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % HERO_CAROUSEL_IMAGES.length);
    }, 5200);
    return () => window.clearInterval(timer);
  }, [carouselPaused]);

  const goPrevSlide = () => {
    setActiveSlide(
      (prev) => (prev - 1 + HERO_CAROUSEL_IMAGES.length) % HERO_CAROUSEL_IMAGES.length
    );
  };

  const goNextSlide = () => {
    setActiveSlide((prev) => (prev + 1) % HERO_CAROUSEL_IMAGES.length);
  };

  const currentSlide = HERO_CAROUSEL_IMAGES[activeSlide] ?? HERO_CAROUSEL_IMAGES[0];

  return (
    <div className="space-y-8">
      {/* Editorial Hero Banner with Background Image Carousel */}
      <section
        className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-900 group"
        onMouseEnter={() => setCarouselPaused(true)}
        onMouseLeave={() => setCarouselPaused(false)}
        aria-roledescription="carrossel"
        aria-label="Galeria de serviços do Coruja Lava Jato"
      >
        <div className="relative min-h-[400px] sm:min-h-[340px] lg:min-h-[360px] w-full overflow-hidden flex flex-col justify-between">
          {HERO_CAROUSEL_IMAGES.map((slide, idx) => {
            const isActive = idx === activeSlide;
            return (
              <div
                key={slide.id}
                aria-hidden={!isActive}
                className={`absolute inset-0 transition-opacity duration-1000 ease-in-out ${
                  isActive ? 'opacity-100 z-0' : 'opacity-0 pointer-events-none'
                }`}
              >
                <ResilientImage
                  src={slide.src}
                  alt={slide.alt}
                  className={`w-full h-full object-cover object-center transition-transform duration-[5600ms] ease-out ${
                    isActive ? 'scale-105' : 'scale-100'
                  }`}
                  fallbackTitle="Coruja Lava Jato"
                  fallbackSubtitle="Lava Jato & Estética Automotiva"
                />
              </div>
            );
          })}

          <div
            className={`absolute inset-0 z-10 bg-gradient-to-t ${themePalette.bannerGradient}`}
          />

          {/* Top Controls: Current slide label + subtle arrow controls */}
          <div className="relative z-20 p-4 sm:p-6 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/55 backdrop-blur-sm border border-white/15 text-[11px] font-medium text-white/90 tracking-wide">
              {currentSlide.label}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={goPrevSlide}
                aria-label="Imagem anterior"
                className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-slate-950/55 backdrop-blur-sm border border-white/20 text-white/90 hover:bg-slate-950/80 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5 sm:w-4 sm:h-4" />
              </button>
              <button
                type="button"
                onClick={goNextSlide}
                aria-label="Próxima imagem"
                className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-slate-950/55 backdrop-blur-sm border border-white/20 text-white/90 hover:bg-slate-950/80 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-5 h-5 sm:w-4 sm:h-4" />
              </button>
            </div>
          </div>

          <div className="relative z-20 flex flex-col justify-end p-5 pt-8 sm:p-8 lg:p-10">
            <div className="flex items-center gap-3.5 mb-3">
              <div className="rounded-2xl bg-slate-950/60 backdrop-blur-sm p-1.5 border border-white/20 shadow-lg shrink-0">
                <AnimatedOwlLogo size={56} tone="light" />
              </div>
              <p className="text-xs sm:text-sm font-medium text-white/90 tracking-wide">
                {proximityConfig.shopName} · {themePalette.subtitle}
              </p>
            </div>
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="max-w-xl">
                <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-semibold text-white tracking-tight leading-tight">
                  Gestão completa e fila por plano do clube
                </h1>
                <p className="text-sm text-slate-200 mt-2 max-w-lg leading-relaxed">
                  O plano mais caro lidera a prioridade na lavagem e agendamentos do clube. Notifique clientes via WhatsApp ao entrarem no raio de {proximityConfig.radiusMeters} m.
                </p>
              </div>
              <div className="flex flex-col items-stretch sm:items-start md:items-end gap-3 shrink-0 w-full md:w-auto">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={onNewAppointment}
                    className={`inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${themePalette.primaryBtn}`}
                  >
                    <CalendarPlus className="w-5 h-5" />
                    Novo Agendamento
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('proximidade')}
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-4 py-3 rounded-xl bg-white/15 backdrop-blur-sm text-white text-sm font-semibold hover:bg-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <MapPin className="w-5 h-5" />
                    Radar 1000m
                  </button>
                </div>

                {/* Carousel slide indicators */}
                <div
                  className="flex items-center gap-2 self-center md:self-end"
                  role="tablist"
                  aria-label="Selecionar imagem de fundo"
                >
                  {HERO_CAROUSEL_IMAGES.map((slide, idx) => {
                    const active = idx === activeSlide;
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        aria-label={`Ver slide: ${slide.label}`}
                        onClick={() => setActiveSlide(idx)}
                        className={`h-2 sm:h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                          active
                            ? 'w-8 sm:w-7 bg-white'
                            : 'w-2.5 sm:w-2 bg-white/45 hover:bg-white/75'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Install App Banner on Home Screen (visible only when installable or on iOS Safari) */}
      <PWAInstallButton variant="banner" />

      {/* Mobile & Quick Owner Shortcuts (keeps Caixa & other tools 1 tap away alongside the 4-button bottom bar) */}
      <section aria-label="Acesso rápido do dono" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Acesso rápido
          </h2>
          <span className="text-xs text-slate-500">Toque para abrir</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-4 gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => onNavigate('clientes')}
            className="min-h-[56px] flex items-center gap-3 px-4 py-3 rounded-xl bg-white border border-slate-200 text-left hover:bg-slate-50 active:scale-[0.99] transition cursor-pointer"
          >
            <span className="w-10 h-10 rounded-lg bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
              <UserPlus className="w-5 h-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900 leading-tight truncate">
                Clientes
              </span>
              <span className="block text-[11px] text-slate-500 truncate">
                + Novo cadastro
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('financeiro')}
            className="min-h-[56px] flex items-center gap-3 px-4 py-3 rounded-xl bg-white border border-slate-200 text-left hover:bg-slate-50 active:scale-[0.99] transition cursor-pointer"
          >
            <span className="w-10 h-10 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5" />
            </span>
            <span className="min-w-0">
              <span className="inline-flex items-center gap-1 text-sm font-semibold text-slate-900 leading-tight truncate">
                Caixa
                <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              </span>
              <span className="block text-[11px] text-slate-500 truncate">
                Acesso com senha
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('planos')}
            className="min-h-[56px] flex items-center gap-3 px-4 py-3 rounded-xl bg-white border border-slate-200 text-left hover:bg-slate-50 active:scale-[0.99] transition cursor-pointer"
          >
            <span className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900 leading-tight truncate">
                Planos
              </span>
              <span className="block text-[11px] text-slate-500 truncate">
                Clube mensal
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('fidelidade')}
            className="min-h-[56px] flex items-center gap-3 px-4 py-3 rounded-xl bg-white border border-slate-200 text-left hover:bg-slate-50 active:scale-[0.99] transition cursor-pointer"
          >
            <span className="w-10 h-10 rounded-lg bg-purple-50 text-purple-700 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900 leading-tight truncate">
                Fidelidade
              </span>
              <span className="block text-[11px] text-slate-500 truncate">
                QR e parceiros
              </span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('uber')}
            className="lg:hidden min-h-[52px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-left hover:bg-slate-50 active:scale-[0.99] transition cursor-pointer"
          >
            <Car className="w-5 h-5 text-slate-700 shrink-0" />
            <span className="text-sm font-semibold text-slate-900 truncate">Uber</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('motos')}
            className="lg:hidden min-h-[52px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-left hover:bg-slate-50 active:scale-[0.99] transition cursor-pointer"
          >
            <Bike className="w-5 h-5 text-slate-700 shrink-0" />
            <span className="text-sm font-semibold text-slate-900 truncate">Motos</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('categorias')}
            className="lg:hidden min-h-[52px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-left hover:bg-slate-50 active:scale-[0.99] transition cursor-pointer"
          >
            <LayoutGrid className="w-5 h-5 text-slate-700 shrink-0" />
            <span className="text-sm font-semibold text-slate-900 truncate">Carros</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('proximidade')}
            className="lg:hidden min-h-[52px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-left hover:bg-slate-50 active:scale-[0.99] transition cursor-pointer"
          >
            <MapPin className="w-5 h-5 text-slate-700 shrink-0" />
            <span className="text-sm font-semibold text-slate-900 truncate">Radar 1000m</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('estoque')}
            className={`col-span-2 lg:col-span-2 min-h-[52px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-sm font-semibold active:scale-[0.99] transition cursor-pointer ${
              lowStockCount > 0
                ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                : 'bg-white border-slate-200 text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Package className="w-4 h-4 shrink-0" />
            <span>
              Estoque & Balanço
              {lowStockCount > 0 ? ` (${lowStockCount} baixo)` : ''}
            </span>
          </button>

          {onOpenBackupSecurity && (
            <button
              type="button"
              onClick={onOpenBackupSecurity}
              className="col-span-2 lg:col-span-2 min-h-[52px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 active:scale-[0.99] transition cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Backup, Link do Cliente e Senha</span>
            </button>
          )}
        </div>
      </section>

      {/* 4-Column Full-Width KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Agendamentos hoje</p>
          <p className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 mt-1.5 sm:mt-2 tabular-nums">
            {todayAppointments.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {todayAppointments.filter((a) => a.bookingSource === 'clube').length} pelo clube ·{' '}
            {todayAppointments.filter((a) => a.status === 'Em lavagem').length} em lavagem
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Clientes no banco</p>
          <p className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 mt-1.5 sm:mt-2 tabular-nums">
            {customers.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {readyToRedeem.length} com lavagem grátis pronta
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Receita mensal</p>
          <p className="font-display text-xl sm:text-3xl font-semibold text-slate-900 mt-1.5 sm:mt-2 tabular-nums break-words">
            {formatCurrencyBRL(monthlyRecurringRevenue)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {activeSubscribers.length} assinantes nos 3 planos
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Raio {proximityConfig.radiusMeters} m ativo</p>
          <p className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 mt-1.5 sm:mt-2 tabular-nums">
            {insideRadiusCount}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            no perímetro · {proximityAlerts} alertas no histórico
          </p>
        </div>
      </section>

      {/* Live Ramp Lineup Preview (exact view customers see on /cliente) */}
      <LiveRampLineupCard
        snapshot={buildLocalQueueSnapshot({
          date: today,
          appointments,
          customers,
          plans,
        })}
        variant="full"
        modeLabel="Visão dos clientes na rampa agora"
      />

      {/* Main Split: Priority Wash Queue + Club Rank Hierarchy & Summaries */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-8 bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200">
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Fila de lavagem por prioridade do clube
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ordenada automaticamente pelo plano mais alto e agendamentos pelo clube.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('agendamentos')}
              className={`inline-flex items-center gap-1 text-xs font-semibold hover:opacity-80 transition-opacity whitespace-nowrap shrink-0 cursor-pointer ${themePalette.accentText}`}
            >
              Ver agenda
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {todayAppointments.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-900">
                Nenhum agendamento para hoje
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Cadastre um horário para organizar os boxes e avisar o cliente pelo WhatsApp.
              </p>
              <button
                type="button"
                onClick={onNewAppointment}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
              >
                <CalendarPlus className="w-3.5 h-3.5" />
                Agendar agora
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {todayAppointments.map((appt, index) => {
                const customer = findCustomer(appt.customerId);
                const receipt = receipts.find((r) => r.appointmentId === appt.id);
                const rank = getPlanRankInfo(
                  appt.priorityPlanId !== undefined ? appt.priorityPlanId : customer?.planId,
                  plans
                );
                const readyMsg = customer
                  ? `Olá, ${customer.name.split(' ')[0]}! Seu ${customer.vehicleModel} (${customer.plate}) está pronto no ${proximityConfig.shopName}. Cartão fidelidade: ${customer.stamps}/${loyaltySettings.stampsGoal} selos.${receipt ? ` Recibo ${receipt.receiptNumber} (CNPJ: ${receipt.cnpj}) disponível no app.` : ''}`
                  : '';

                return (
                  <div
                    key={appt.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="min-w-0 flex items-start gap-4">
                      <div className="shrink-0 pt-0.5 text-center w-12">
                        <p className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
                          #{index + 1}
                        </p>
                        <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                          {appt.time}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {appt.customerName}
                          </p>
                          <span className={`text-xs font-semibold ${rank.textClass}`}>
                            {rank.rankLabel}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          {appt.service} · <span className="font-mono">{appt.plate}</span> ·{' '}
                          {appt.bookingSource === 'clube' ? 'Agendado pelo Clube' : 'Balcão'} ·{' '}
                          {appt.coveredByPlan ? 'Coberto pelo plano' : formatCurrencyBRL(appt.price)}
                        </p>
                        <p
                          className={`text-xs font-medium mt-1 ${
                            appt.status === 'Concluído'
                              ? 'text-emerald-700'
                              : appt.status === 'Em lavagem'
                                ? themePalette.accentText
                                : appt.status === 'Cancelado'
                                  ? 'text-rose-700'
                                  : 'text-amber-700'
                          }`}
                        >
                          {appt.noShowForfeited
                            ? `Perdeu a vez (+${appt.arrivalToleranceMinutes ?? BOOKING_ARRIVAL_TOLERANCE_MINUTES} min)${appt.depositForfeited ? ' · Sinal 50% retido' : ''}`
                            : appt.status}
                          {!appt.noShowForfeited &&
                          (appt.status === 'Pendente' || appt.status === 'Confirmado')
                            ? ` · Até ${appt.arrivalDeadlineTime ?? addMinutesToTimeSlot(appt.time, appt.arrivalToleranceMinutes ?? BOOKING_ARRIVAL_TOLERANCE_MINUTES)}`
                            : ''}
                          {appt.vipFastTrack ? ' · Passe rápido VIP' : ''}
                          {appt.stampAwarded ? ' · +1 selo concedido' : ''}
                          {receipt ? ` · ${receipt.receiptNumber}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 sm:pl-2">
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(appt.id)}
                        className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[34px] px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        title={receipt ? `Ver recibo ${receipt.receiptNumber}` : 'Emitir recibo com CNPJ'}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Recibo
                      </button>
                      {appt.status === 'Pendente' || appt.status === 'Confirmado' ? (
                        <button
                          type="button"
                          onClick={() => onUpdateAppointmentStatus(appt.id, 'Em lavagem')}
                          className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[34px] px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-lg border border-sky-200 bg-sky-50 text-xs font-semibold text-sky-800 hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          No Pátio (Iniciar)
                        </button>
                      ) : null}

                      {appt.status === 'Em lavagem' || appt.status === 'Confirmado' ? (
                        <button
                          type="button"
                          onClick={() => onUpdateAppointmentStatus(appt.id, 'Concluído')}
                          className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[34px] px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Pronto e avisar
                        </button>
                      ) : null}

                      {appt.status === 'Concluído' ? (
                        <button
                          type="button"
                          onClick={() => onNotifyCarReady(appt.id)}
                          className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[34px] px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-lg border border-sky-200 bg-sky-50 text-sky-800 text-xs font-medium hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          title="Notificar pelo aplicativo que o carro está pronto"
                        >
                          <Bell className="w-3.5 h-3.5" />
                          Avisar no App
                        </button>
                      ) : null}

                      {customer ? (
                        <a
                          href={buildWhatsAppUrl(customer.phone, readyMsg)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => onLogWhatsApp(customer, readyMsg, 'carro_pronto')}
                          className="inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[34px] px-3.5 sm:px-3 py-2 sm:py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
                          title="Enviar atualização via WhatsApp"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          WhatsApp
                        </a>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Side Summary */}
        <aside className="lg:col-span-4 space-y-6">
          {/* Birthday Free Wash Alerts */}
          {birthdayCustomers.length > 0 && (
            <section className="bg-amber-50/70 border border-amber-200 rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-amber-950 flex items-center gap-2">
                  <Cake className="w-4 h-4 text-amber-600" />
                  Aniversariantes ({birthdayCustomers.length})
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('clientes')}
                  className="text-xs font-semibold text-amber-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Ver todos
                </button>
              </div>
              <p className="text-xs text-amber-900/80">
                Envie 1 lavagem grátis de presente pelo aplicativo e WhatsApp.
              </p>

              <div className="divide-y divide-amber-200/70">
                {birthdayCustomers.map(({ customer, bday }) => {
                  const alreadySent = customer.birthdayGiftSentYear === currentYear;
                  const couponCode =
                    customer.birthdayGiftCouponCode ?? buildBirthdayCouponCode(customer);
                  const bdayMsg = buildBirthdayMessage(
                    customer,
                    proximityConfig.shopName,
                    couponCode
                  );
                  return (
                    <div key={customer.id} className="py-3 first:pt-1 last:pb-0 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {customer.name}
                          </p>
                          <p className="text-[11px] font-medium text-amber-800">
                            {bday.isToday
                              ? `Hoje! (${bday.dayMonthLabel})`
                              : `Dia ${bday.dayMonthLabel} · em ${bday.daysUntil} dia(s)`}
                            {alreadySent ? ' · Presente enviado' : ''}
                          </p>
                        </div>
                        <span className="font-mono text-[10px] font-semibold text-amber-900 bg-amber-100 border border-amber-200 px-1.5 py-0.5 rounded shrink-0">
                          {couponCode}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSendBirthdayGift(customer.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors cursor-pointer"
                        >
                          <Gift className="w-3.5 h-3.5" />
                          {alreadySent ? 'Reenviar lavagem grátis' : 'Enviar lavagem grátis'}
                        </button>
                        <a
                          href={buildWhatsAppUrl(customer.phone, bdayMsg)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => onLogWhatsApp(customer, bdayMsg, 'aniversario')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-white text-emerald-700 text-xs font-semibold hover:bg-emerald-50"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          WhatsApp
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Club Rank Hierarchy */}
          <section className="bg-white border border-slate-200/90 rounded-xl p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
                <Crown className="w-4 h-4 text-amber-600" />
                Planos do Clube
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('planos')}
                className={`text-xs font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer ${themePalette.accentText}`}
              >
                Gerenciar
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Ciclo de 30 dias · lavagens não acumulam de um dia para o outro. Maior valor tem prioridade máxima.
            </p>

            <div className="mt-4 divide-y divide-slate-100">
              {rankedPlans.map((plan, idx) => {
                const rank = getPlanRankInfo(plan.id, plans);
                const count = customers.filter((c) => c.planId === plan.id).length;
                return (
                  <div key={plan.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className={`text-sm font-semibold truncate ${rank.textClass}`}>
                        {idx + 1}º · {plan.name}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {rank.priorityLabel}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        a partir de {formatCurrencyBRL(getPlanPriceForCategory(plan, 'hatch'))}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {count} {count === 1 ? 'membro' : 'membros'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Loyalty highlights */}
          <section className="bg-white border border-slate-200/90 rounded-xl p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Fidelidade & Parceiros
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('fidelidade')}
                className={`text-xs font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer ${themePalette.accentText}`}
              >
                Abrir
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {loyaltySettings.stampsGoal} selos = {loyaltySettings.rewardLabel} · {partners.filter((p) => p.active).length} parceiros ativos
            </p>

            <div className="mt-4 divide-y divide-slate-100">
              {customers
                .slice()
                .sort((a, b) => b.stamps - a.stamps)
                .slice(0, 3)
                .map((c) => {
                  const pct = Math.min(100, Math.round((c.stamps / loyaltySettings.stampsGoal) * 100));
                  return (
                    <div key={c.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium text-slate-900 truncate">{c.name}</span>
                        <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums shrink-0 ml-2">
                          {c.stamps}/{loyaltySettings.stampsGoal}
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden mt-2">
                        <div
                          className={`h-full rounded-full ${c.stamps >= loyaltySettings.stampsGoal ? 'bg-emerald-600' : 'bg-sky-600'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      {c.stamps >= loyaltySettings.stampsGoal && (
                        <p className="text-[11px] font-medium text-emerald-700 mt-1 inline-flex items-center gap-1">
                          <Sparkles className="w-3 h-3" />
                          Lavagem grátis liberada
                        </p>
                      )}
                    </div>
                  );
                })}
            </div>
          </section>

          {/* Recent WhatsApp alerts */}
          <section className="bg-white border border-slate-200/90 rounded-xl p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Últimos alertas WhatsApp
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('proximidade')}
                className={`text-xs font-semibold hover:underline whitespace-nowrap shrink-0 cursor-pointer ${themePalette.accentText}`}
              >
                Central
              </button>
            </div>

            <div className="mt-4 divide-y divide-slate-100">
              {notifications.slice(0, 3).map((item) => (
                <div key={item.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 truncate">
                      {item.customerName}
                    </span>
                    <span className="text-slate-500 tabular-nums shrink-0">
                      {formatDateTimeBR(item.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {item.type === 'proximidade'
                      ? `Proximidade ${item.distanceMeters ?? proximityConfig.radiusMeters} m`
                      : item.type === 'carro_pronto'
                        ? 'Carro pronto'
                        : item.type === 'fidelidade'
                          ? 'Cartão fidelidade'
                          : item.type === 'aniversario'
                            ? 'Aniversário · Lavagem grátis'
                            : 'Aviso WhatsApp'}{' '}
                    · {item.status}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
