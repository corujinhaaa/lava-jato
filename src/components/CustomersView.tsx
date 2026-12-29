import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Cake,
  Calendar,
  CheckCircle2,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { DEFAULT_SERVICE_PRICING } from '../data/seed';
import type {
  Appointment,
  Customer,
  ServicePricingConfig,
  LoyaltySettings,
  NotificationLog,
  PlanTierId,
  ProximityConfig,
  SubscriptionPlan,
  VehicleCategory,
} from '../types/lavajato';
import {
  buildWhatsAppUrl,
  formatCurrencyBRL,
  formatDateBR,
  formatPlate,
} from '../utils/geo';
import {
  getPlanPriceForCategory,
  getPlanRankInfo,
  sortPlansByPriority,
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

interface CustomersViewProps {
  customers: Customer[];
  appointments: Appointment[];
  plans: SubscriptionPlan[];
  loyaltySettings: LoyaltySettings;
  proximityConfig: ProximityConfig;
  servicePricing?: ServicePricingConfig;
  themePalette: ScreenThemePalette;
  onCreateCustomer: (
    input: Omit<Customer, 'id' | 'createdAt' | 'totalWashes' | 'rewardsRedeemed'>
  ) => string | void;
  onUpdateCustomer: (id: string, input: Partial<Customer>) => void;
  onDeleteCustomer: (id: string) => void;
  onAddStamp: (customerId: string, count?: number) => void;
  onLogWhatsApp: (customer: Customer, message: string, type: NotificationLog['type']) => void;
}

export function CustomersView({
  customers,
  appointments,
  plans,
  loyaltySettings,
  proximityConfig,
  servicePricing = DEFAULT_SERVICE_PRICING,
  themePalette,
  onCreateCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
  onAddStamp,
  onLogWhatsApp,
}: CustomersViewProps) {
  const serviceOptions =
    servicePricing.carWashes.length > 0
      ? servicePricing.carWashes
      : DEFAULT_SERVICE_PRICING.carWashes;
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<'todos' | PlanTierId | 'avulso' | 'resgate'>('todos');
  const [selectedId, setSelectedId] = useState<string | null>(customers[0]?.id ?? null);
  const [recentCreatedId, setRecentCreatedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Form fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleColor, setVehicleColor] = useState('');
  const [vehicleCategory, setVehicleCategory] = useState<VehicleCategory>('hatch');
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [plate, setPlate] = useState('');
  const [planId, setPlanId] = useState<PlanTierId | ''>('');
  const [stamps, setStamps] = useState(0);
  const [whatsappOptIn, setWhatsappOptIn] = useState(true);
  const [proximityOptIn, setProximityOptIn] = useState(true);
  const [notes, setNotes] = useState('');

  const rankedPlans = useMemo(() => sortPlansByPriority(plans), [plans]);

  // Automatic vehicle detection from plate (existing DB) or model catalog
  const formDetection = useMemo(
    () =>
      identifyVehicleByPlateOrModel({
        plate,
        model: vehicleModel,
        customers: editingId
          ? customers.filter((c) => c.id !== editingId)
          : customers,
      }),
    [plate, vehicleModel, customers, editingId]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers
      .filter((c) => {
        if (planFilter === 'avulso') return c.planId === null;
        if (planFilter === 'resgate') return c.stamps >= loyaltySettings.stampsGoal;
        if (planFilter !== 'todos') return c.planId === planFilter;
        return true;
      })
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.vehicleModel.toLowerCase().includes(q) ||
          c.plate.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (recentCreatedId) {
          if (a.id === recentCreatedId) return -1;
          if (b.id === recentCreatedId) return 1;
        }
        const ra = getPlanRankInfo(a.planId, plans).rankOrder;
        const rb = getPlanRankInfo(b.planId, plans).rankOrder;
        if (ra !== rb) return ra - rb;
        return b.stamps - a.stamps;
      });
  }, [customers, search, planFilter, loyaltySettings.stampsGoal, plans, recentCreatedId]);

  const selectedCustomer =
    customers.find((c) => c.id === selectedId) ?? filtered[0] ?? null;

  const openCreate = () => {
    setEditingId(null);
    setConfirmDeleteId(null);
    setFormError(null);
    setName('');
    setPhone('');
    setEmail('');
    setBirthDate('');
    setVehicleModel('');
    setVehicleColor('');
    setVehicleCategory('hatch');
    setCategoryTouched(false);
    setPlate('');
    setPlanId('');
    setStamps(0);
    setWhatsappOptIn(true);
    setProximityOptIn(true);
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditingId(c.id);
    setConfirmDeleteId(null);
    setFormError(null);
    setName(c.name);
    setPhone(c.phone);
    setEmail(c.email);
    setBirthDate(c.birthDate ?? '');
    setVehicleModel(c.vehicleModel);
    setVehicleColor(c.vehicleColor);
    setVehicleCategory(resolveCustomerVehicleCategory(c));
    setCategoryTouched(true);
    setPlate(c.plate);
    setPlanId(c.planId ?? '');
    setStamps(c.stamps);
    setWhatsappOptIn(c.whatsappOptIn);
    setProximityOptIn(c.proximityOptIn);
    setNotes(c.notes ?? '');
    setModalOpen(true);
  };

  const handleSelectCustomer = (customerId: string) => {
    setSelectedId(customerId);
    setConfirmDeleteId(null);
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileDetailOpen(true);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanName = name.trim();
    const cleanPhone = phone.replace(/\D/g, '');
    const cleanPlate = formatPlate(plate);
    const cleanModel = vehicleModel.trim();

    if (!cleanName) {
      setFormError('Informe o nome do cliente.');
      return;
    }
    if (cleanPhone.length < 8) {
      setFormError('Informe um telefone WhatsApp válido com DDD (mín. 8 dígitos).');
      return;
    }
    if (cleanPlate.length < 5) {
      setFormError('Informe uma placa válida.');
      return;
    }
    if (!cleanModel) {
      setFormError('Informe o modelo do carro.');
      return;
    }

    const payload = {
      name: cleanName,
      phone: cleanPhone,
      email: email.trim(),
      birthDate: birthDate.trim() || undefined,
      vehicleModel: cleanModel,
      vehicleColor: vehicleColor.trim() || 'Não informada',
      vehicleCategory,
      plate: cleanPlate,
      planId: planId ? (planId as PlanTierId) : null,
      stamps: Math.max(0, Math.min(loyaltySettings.stampsGoal, Number(stamps) || 0)),
      whatsappOptIn,
      proximityOptIn,
      notes: notes.trim() || undefined,
    };

    if (editingId) {
      onUpdateCustomer(editingId, payload);
      setSelectedId(editingId);
    } else {
      const createdId = onCreateCustomer(payload);
      setPlanFilter('todos');
      setSearch('');
      setMobileDetailOpen(false);
      if (createdId) {
        setSelectedId(createdId);
        setRecentCreatedId(createdId);
      }
    }
    setModalOpen(false);
    setEditingId(null);
  };

  const renderCustomerProfile = (customer: Customer, isMobileSheet = false) => {
    const profileRank = getPlanRankInfo(customer.planId, plans);
    const history = appointments
      .filter((a) => a.customerId === customer.id)
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));

    return (
      <div className="space-y-5">
        {isMobileSheet && (
          <button
            type="button"
            onClick={() => setMobileDetailOpen(false)}
            className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 text-slate-800 text-sm font-semibold hover:bg-slate-200 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Voltar para lista
          </button>
        )}

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className={`text-xs font-semibold mb-1 ${profileRank.textClass}`}>
              {profileRank.rankLabel} · {profileRank.priorityLabel}
            </p>
            <h2 className="font-display text-xl font-semibold text-slate-900 truncate">
              {customer.name}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {customer.vehicleModel} · {customer.vehicleColor} ·{' '}
              <span className="font-medium text-slate-700">
                {getVehicleCategoryMeta(resolveCustomerVehicleCategory(customer)).label}
              </span>{' '}
              ·{' '}
              <span className="font-mono font-medium text-slate-700">
                {customer.plate}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => openEdit(customer)}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
              title="Editar cliente"
              aria-label="Editar cliente"
            >
              <Pencil className="w-4 h-4" />
            </button>
            {confirmDeleteId === customer.id ? (
              <button
                type="button"
                onClick={() => {
                  onDeleteCustomer(customer.id);
                  setConfirmDeleteId(null);
                  setMobileDetailOpen(false);
                }}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
              >
                Remover
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(customer.id)}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:text-rose-700 hover:border-rose-200 cursor-pointer"
                title="Excluir cliente"
                aria-label="Excluir cliente"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 py-4 border-y border-slate-100 text-xs">
          <div>
            <p className="text-slate-500">WhatsApp</p>
            <p className="font-mono font-medium text-slate-900 mt-0.5 tabular-nums">
              {customer.phone}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Data de Nascimento</p>
            <p className="font-mono font-medium text-slate-900 mt-0.5 tabular-nums">
              {customer.birthDate ? formatDateBR(customer.birthDate) : 'Não informada'}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Plano atual</p>
            <p className={`font-semibold mt-0.5 ${profileRank.textClass}`}>
              {profileRank.planName}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Lavagens / Resgates</p>
            <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
              {customer.totalWashes} lav. · {customer.rewardsRedeemed} resg.
            </p>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-2">
            <span className="font-semibold text-slate-900">
              Cartão fidelidade digital
            </span>
            <span className="font-mono font-semibold text-slate-700 tabular-nums">
              {customer.stamps}/{loyaltySettings.stampsGoal} selos
            </span>
          </div>
          <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full ${
                customer.stamps >= loyaltySettings.stampsGoal
                  ? 'bg-emerald-600'
                  : 'bg-sky-600'
              }`}
              style={{
                width: `${Math.min(
                  100,
                  (customer.stamps / loyaltySettings.stampsGoal) * 100
                )}%`,
              }}
            />
          </div>
          {customer.stamps >= loyaltySettings.stampsGoal && (
            <p className="text-xs font-medium text-emerald-700 mt-2 inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              Pronto para resgatar: {loyaltySettings.rewardLabel}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onAddStamp(customer.id, 1)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            +1 Selo
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateCustomer(customer.id, {
                proximityOptIn: !customer.proximityOptIn,
              })
            }
            className={`inline-flex items-center justify-center gap-1.5 min-h-[46px] px-3.5 py-2.5 rounded-xl border text-xs font-medium cursor-pointer ${
              customer.proximityOptIn
                ? 'border-sky-200 bg-sky-50 text-sky-800'
                : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            <MapPin className="w-4 h-4" />
            Alerta 1000 m: {customer.proximityOptIn ? 'Ativo' : 'Pausado'}
          </button>
          <a
            href={buildWhatsAppUrl(
              customer.phone,
              `Olá, ${customer.name.split(' ')[0]}! Aqui é do ${proximityConfig.shopName}. Seu status ${profileRank.rankLabel} está ativo e seu cartão fidelidade tem ${customer.stamps}/${loyaltySettings.stampsGoal} selos.`
            )}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() =>
              onLogWhatsApp(
                customer,
                `Olá, ${customer.name.split(' ')[0]}! Seu cartão fidelidade está com ${customer.stamps}/${loyaltySettings.stampsGoal} selos.`,
                'fidelidade'
              )
            }
            className="inline-flex items-center justify-center gap-1.5 min-h-[46px] px-4 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100"
          >
            <MessageCircle className="w-4 h-4" />
            WhatsApp
          </a>
        </div>

        {customer.notes && (
          <div className="pt-2 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-500">Observações</p>
            <p className="text-sm text-slate-700 mt-1">{customer.notes}</p>
          </div>
        )}

        <div className="pt-3 border-t border-slate-100">
          <p className="text-sm font-semibold text-slate-900 mb-2 flex items-center gap-1.5">
            <Calendar className="w-4 h-4 text-slate-500" />
            Histórico completo ({history.length})
          </p>
          {history.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              Nenhuma lavagem ou agendamento registrado para este cliente ainda.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {history.map((a) => (
                <li key={a.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{a.service}</p>
                    <p className="text-slate-500 mt-0.5 tabular-nums">
                      {formatDateBR(a.date)} às {a.time} ·{' '}
                      {a.coveredByPlan ? 'Plano do Clube' : formatCurrencyBRL(a.price)}
                    </p>
                  </div>
                  <span className="text-[11px] font-semibold px-2 py-1 rounded-md bg-slate-100 text-slate-700 shrink-0">
                    {a.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
            Clientes
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Toque em um cliente para ver o histórico completo ou cadastre um novo abaixo.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className={`w-full sm:w-auto inline-flex items-center justify-center gap-2.5 min-h-[54px] px-6 py-3.5 rounded-xl text-base font-bold shadow-md transition-all active:scale-[0.99] whitespace-nowrap shrink-0 cursor-pointer ${themePalette.primaryBtn}`}
        >
          <UserPlus className="w-5 h-5" />
          + Novo Cliente
        </button>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => setPlanFilter('todos')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
              planFilter === 'todos' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Todos
          </button>
          {rankedPlans.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPlanFilter(p.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                planFilter === p.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {p.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPlanFilter('avulso')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
              planFilter === 'avulso' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Avulsos
          </button>
          <button
            type="button"
            onClick={() => setPlanFilter('resgate')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
              planFilter === 'resgate' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Resgate pronto
          </button>
        </div>

        <label className="relative block w-full lg:w-72 shrink-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar nome, telefone ou placa..."
            className="w-full min-h-[46px] pl-10 pr-3 py-2.5 text-base sm:text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:border-sky-600"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Directory List */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-semibold text-slate-900">
                Nenhum cliente encontrado
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Cadastre um novo cliente para gerar seu cartão fidelidade digital.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filtered.map((c) => {
                const isSelected = selectedCustomer?.id === c.id;
                const rank = getPlanRankInfo(c.planId, plans);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectCustomer(c.id)}
                    className={`w-full text-left px-4 sm:px-5 py-4 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected ? themePalette.accentSoftBg : 'hover:bg-slate-50 active:bg-slate-100'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <p className="text-base sm:text-sm font-bold text-slate-900 truncate">
                          {c.name}
                        </p>
                        <span className={`text-xs font-semibold ${rank.textClass}`}>
                          {rank.rankLabel}
                        </span>
                      </div>
                      <p className="text-xs sm:text-xs text-slate-700 font-medium flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-mono font-bold bg-slate-100 px-1.5 py-0.5 rounded text-slate-900">
                          {c.plate}
                        </span>
                        <span className="truncate">
                          {c.vehicleModel} ({getVehicleCategoryMeta(resolveCustomerVehicleCategory(c)).shortLabel})
                        </span>
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600 tabular-nums">
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Phone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          {c.phone}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Cake className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          {c.birthDate ? formatDateBR(c.birthDate) : 'Sem nascimento'}
                        </span>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                        {c.stamps}/{loyaltySettings.stampsGoal}
                      </p>
                      <p
                        className={`text-[11px] mt-0.5 font-medium ${
                          c.stamps >= loyaltySettings.stampsGoal
                            ? 'text-emerald-700 font-semibold'
                            : 'text-slate-500'
                        }`}
                      >
                        {c.stamps >= loyaltySettings.stampsGoal ? 'Prêmio' : 'selos'}
                      </p>
                      <p className="text-[11px] text-sky-700 font-semibold mt-1 lg:hidden">
                        Ver histórico →
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Desktop Inline Customer Profile & History */}
        <aside className="hidden lg:block lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 sticky top-20">
          {selectedCustomer ? (
            renderCustomerProfile(selectedCustomer, false)
          ) : (
            <p className="text-sm text-slate-500 text-center py-8">
              Selecione um cliente na lista para visualizar detalhes e histórico completo.
            </p>
          )}
        </aside>
      </div>

      {/* Mobile Full-Screen History Overlay */}
      {mobileDetailOpen && selectedCustomer && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-white overflow-y-auto p-4 pb-[max(2rem,env(safe-area-inset-bottom))]"
          role="dialog"
          aria-modal="true"
          aria-label={`Histórico de ${selectedCustomer.name}`}
        >
          {renderCustomerProfile(selectedCustomer, true)}
        </div>
      )}

      {/* Create / Edit Customer Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="customer-modal-title"
        >
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 id="customer-modal-title" className="font-display text-lg font-semibold text-slate-900">
                {editingId ? 'Editar cliente' : 'Cadastrar novo cliente'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Nome *
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: João Silva"
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Telefone WhatsApp *
                  </label>
                  <input
                    required
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="81999998888"
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Data de Nascimento
                  </label>
                  <input
                    type="date"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    E-mail (opcional)
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="cliente@email.com"
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Placa *
                  </label>
                  <input
                    required
                    value={plate}
                    onChange={(e) => {
                      const nextPlate = formatPlate(e.target.value);
                      setPlate(nextPlate);
                      const detected = identifyVehicleByPlateOrModel({
                        plate: nextPlate,
                        model: vehicleModel,
                        customers: editingId
                          ? customers.filter((c) => c.id !== editingId)
                          : customers,
                      });
                      if (
                        !editingId &&
                        detected.matchedBy === 'placa_existente' &&
                        detected.matchedCustomer
                      ) {
                        setVehicleCategory(detected.category);
                        setCategoryTouched(false);
                        if (!vehicleModel.trim()) {
                          setVehicleModel(detected.matchedCustomer.vehicleModel);
                        }
                        if (!vehicleColor.trim()) {
                          setVehicleColor(detected.matchedCustomer.vehicleColor);
                        }
                      }
                    }}
                    placeholder="ABC-1D23"
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1">
                    Modelo do Carro *
                  </label>
                  <input
                    required
                    list="customer-vehicle-models"
                    value={vehicleModel}
                    onChange={(e) => {
                      const val = e.target.value;
                      setVehicleModel(val);
                      if (!editingId && !categoryTouched && val.trim().length >= 2) {
                        const detected = identifyVehicleByPlateOrModel({
                          plate,
                          model: val,
                          customers,
                        });
                        if (detected.matchedBy !== 'padrao') {
                          setVehicleCategory(detected.category);
                        }
                      }
                    }}
                    placeholder="Honda Civic"
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-base sm:text-sm border border-slate-300 rounded-xl"
                  />
                  <datalist id="customer-vehicle-models">
                    {POPULAR_MODEL_SUGGESTIONS.map((model) => (
                      <option key={model} value={model} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Cor
                  </label>
                  <input
                    value={vehicleColor}
                    onChange={(e) => setVehicleColor(e.target.value)}
                    placeholder="Prata"
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-base sm:text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {/* Automatic Plate & Model Identification Banner + Instant Price Preview */}
              {(plate.trim().length >= 3 || vehicleModel.trim().length >= 2) && (
                <div
                  className={`rounded-xl px-3.5 py-3 text-xs border space-y-2 ${
                    formDetection.matchedBy === 'placa_existente'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : formDetection.matchedBy === 'modelo'
                        ? 'bg-sky-50 border-sky-200 text-sky-900'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {formDetection.matchedBy === 'placa_existente' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
                    ) : (
                      <Search className="w-4 h-4 shrink-0 mt-0.5 opacity-70" />
                    )}
                    <div className="min-w-0">
                      <p className="font-semibold leading-snug">
                        {formDetection.summaryText}
                      </p>
                      <p className="text-[11px] opacity-80 mt-0.5">
                        Tabela correta para{' '}
                        <strong>{getVehicleCategoryMeta(vehicleCategory).shortLabel}</strong>:{' '}
                        {serviceOptions.slice(0, 3)
                          .map(
                            (opt) =>
                              `${opt.name.replace('Lavagem ', '')}: ${formatCurrencyBRL(
                                calcVehiclePrice(opt.price, vehicleCategory)
                              )}`
                          )
                          .join(' · ')}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Qualificação / Porte do veículo
                </label>
                <select
                  value={vehicleCategory}
                  onChange={(e) => {
                    setVehicleCategory(e.target.value as VehicleCategory);
                    setCategoryTouched(true);
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {VEHICLE_CATEGORIES.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label} —{' '}
                      {cat.multiplier === 1
                        ? 'Preço base'
                        : `+${Math.round((cat.multiplier - 1) * 100)}%`}{' '}
                      ({cat.examples})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Plano mensal
                  </label>
                  <select
                    value={planId}
                    onChange={(e) => setPlanId(e.target.value as PlanTierId | '')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Avulso (Sem plano)</option>
                    {rankedPlans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({formatCurrencyBRL(getPlanPriceForCategory(p, vehicleCategory))}/mês)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Selos iniciais (0–{loyaltySettings.stampsGoal})
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={loyaltySettings.stampsGoal}
                    value={stamps}
                    onChange={(e) => setStamps(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={whatsappOptIn}
                    onChange={(e) => setWhatsappOptIn(e.target.checked)}
                    className="w-4 h-4 accent-sky-600"
                  />
                  Aceita receber notificações via WhatsApp
                </label>
                <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={proximityOptIn}
                    onChange={(e) => setProximityOptIn(e.target.checked)}
                    className="w-4 h-4 accent-sky-600"
                  />
                  Autoriza alerta quando passar a {proximityConfig.radiusMeters} m do lava jato
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Observações
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Preferências de atendimento, cuidados especiais..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-none"
                />
              </div>

              {formError && (
                <p
                  className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5"
                  role="alert"
                >
                  {formError}
                </p>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[48px] px-5 py-2.5 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={`min-h-[52px] px-6 py-3 text-base sm:text-sm font-bold rounded-xl shadow-sm cursor-pointer ${themePalette.primaryBtn}`}
                >
                  {editingId ? 'Salvar alterações' : 'Salvar Cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
