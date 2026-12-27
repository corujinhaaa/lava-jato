import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { SERVICE_OPTIONS } from '../data/seed';
import type {
  Appointment,
  Customer,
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
import { getPlanRankInfo, sortPlansByPriority, type ScreenThemePalette } from '../utils/plans';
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
  themePalette: ScreenThemePalette;
  onCreateCustomer: (
    input: Omit<Customer, 'id' | 'createdAt' | 'totalWashes' | 'rewardsRedeemed'>
  ) => void;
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
  themePalette,
  onCreateCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
  onAddStamp,
  onLogWhatsApp,
}: CustomersViewProps) {
  const [search, setSearch] = useState('');
  const [planFilter, setPlanFilter] = useState<'todos' | PlanTierId | 'avulso' | 'resgate'>('todos');
  const [selectedId, setSelectedId] = useState<string | null>(customers[0]?.id ?? null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Form fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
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
        const ra = getPlanRankInfo(a.planId, plans).rankOrder;
        const rb = getPlanRankInfo(b.planId, plans).rankOrder;
        if (ra !== rb) return ra - rb;
        return b.stamps - a.stamps;
      });
  }, [customers, search, planFilter, loyaltySettings.stampsGoal, plans]);

  const selectedCustomer =
    customers.find((c) => c.id === selectedId) ?? filtered[0] ?? null;

  const selectedRank = getPlanRankInfo(selectedCustomer?.planId, plans);

  const customerAppointments = selectedCustomer
    ? appointments
        .filter((a) => a.customerId === selectedCustomer.id)
        .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
    : [];

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setPhone('');
    setEmail('');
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
    setName(c.name);
    setPhone(c.phone);
    setEmail(c.email);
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: name.trim(),
      phone: phone.replace(/\D/g, ''),
      email: email.trim(),
      vehicleModel: vehicleModel.trim(),
      vehicleColor: vehicleColor.trim() || 'Não informada',
      vehicleCategory,
      plate: formatPlate(plate),
      planId: planId ? (planId as PlanTierId) : null,
      stamps: Math.max(0, Math.min(loyaltySettings.stampsGoal, Number(stamps) || 0)),
      whatsappOptIn,
      proximityOptIn,
      notes: notes.trim() || undefined,
    };

    if (editingId) {
      onUpdateCustomer(editingId, payload);
    } else {
      onCreateCustomer(payload);
    }
    setModalOpen(false);
    setEditingId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
            Clientes & Patentes do Clube
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Ordenados por importância no clube (plano mais caro primeiro). Todos os dados ficam salvos no banco do servidor.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${themePalette.primaryBtn}`}
        >
          <UserPlus className="w-4 h-4" />
          Novo Cliente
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
          {rankedPlans.map((p, idx) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPlanFilter(p.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                planFilter === p.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Patente {idx + 1} · {p.name}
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
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar nome, telefone ou placa..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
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
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full text-left px-5 py-4 flex items-center justify-between gap-4 transition-colors cursor-pointer ${
                      isSelected ? themePalette.accentSoftBg : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {c.name}
                        </p>
                        <span className={`text-xs font-semibold ${rank.textClass}`}>
                          {rank.rankLabel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {c.vehicleModel} ({getVehicleCategoryMeta(resolveCustomerVehicleCategory(c)).shortLabel}) ·{' '}
                        <span className="font-mono">{c.plate}</span> · {rank.priorityLabel}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        WhatsApp {c.whatsappOptIn ? 'ativo' : 'pausado'} · Alerta{' '}
                        {proximityConfig.radiusMeters} m {c.proximityOptIn ? 'ativo' : 'inativo'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {c.stamps}/{loyaltySettings.stampsGoal}
                      </p>
                      <p
                        className={`text-[11px] mt-0.5 ${
                          c.stamps >= loyaltySettings.stampsGoal
                            ? 'text-emerald-700 font-semibold'
                            : 'text-slate-500'
                        }`}
                      >
                        {c.stamps >= loyaltySettings.stampsGoal ? 'Prêmio pronto' : 'selos'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Selected Customer Profile */}
        <aside className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          {selectedCustomer ? (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className={`text-xs font-semibold mb-1 ${selectedRank.textClass}`}>
                    {selectedRank.rankLabel} · {selectedRank.priorityLabel}
                  </p>
                  <h2 className="font-display text-xl font-semibold text-slate-900 truncate">
                    {selectedCustomer.name}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedCustomer.vehicleModel} · {selectedCustomer.vehicleColor} ·{' '}
                    <span className="font-medium text-slate-700">
                      {getVehicleCategoryMeta(resolveCustomerVehicleCategory(selectedCustomer)).label}
                    </span>{' '}
                    ·{' '}
                    <span className="font-mono font-medium text-slate-700">
                      {selectedCustomer.plate}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(selectedCustomer)}
                    className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                    title="Editar cliente"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  {confirmDeleteId === selectedCustomer.id ? (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteCustomer(selectedCustomer.id);
                        setConfirmDeleteId(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Remover
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedCustomer.id)}
                      className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-rose-700 hover:border-rose-200 cursor-pointer"
                      title="Excluir cliente"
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
                    {selectedCustomer.phone}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Plano atual</p>
                  <p className={`font-semibold mt-0.5 ${selectedRank.textClass}`}>
                    {selectedRank.planName}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Total de lavagens</p>
                  <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {selectedCustomer.totalWashes}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Recompensas resgatadas</p>
                  <p className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {selectedCustomer.rewardsRedeemed}
                  </p>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-semibold text-slate-900">
                    Cartão fidelidade digital
                  </span>
                  <span className="font-mono font-semibold text-slate-700 tabular-nums">
                    {selectedCustomer.stamps}/{loyaltySettings.stampsGoal} selos
                  </span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      selectedCustomer.stamps >= loyaltySettings.stampsGoal
                        ? 'bg-emerald-600'
                        : 'bg-sky-600'
                    }`}
                    style={{
                      width: `${Math.min(
                        100,
                        (selectedCustomer.stamps / loyaltySettings.stampsGoal) * 100
                      )}%`,
                    }}
                  />
                </div>
                {selectedCustomer.stamps >= loyaltySettings.stampsGoal && (
                  <p className="text-xs font-medium text-emerald-700 mt-2 inline-flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    Pronto para resgatar: {loyaltySettings.rewardLabel}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onAddStamp(selectedCustomer.id, 1)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  +1 Selo
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCustomer(selectedCustomer.id, {
                      proximityOptIn: !selectedCustomer.proximityOptIn,
                    })
                  }
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                    selectedCustomer.proximityOptIn
                      ? 'border-sky-200 bg-sky-50 text-sky-800'
                      : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Alerta 1000 m: {selectedCustomer.proximityOptIn ? 'Ativo' : 'Pausado'}
                </button>
                <a
                  href={buildWhatsAppUrl(
                    selectedCustomer.phone,
                    `Olá, ${selectedCustomer.name.split(' ')[0]}! Aqui é do ${proximityConfig.shopName}. Seu status ${selectedRank.rankLabel} está ativo e seu cartão fidelidade tem ${selectedCustomer.stamps}/${loyaltySettings.stampsGoal} selos.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    onLogWhatsApp(
                      selectedCustomer,
                      `Olá, ${selectedCustomer.name.split(' ')[0]}! Seu cartão fidelidade está com ${selectedCustomer.stamps}/${loyaltySettings.stampsGoal} selos.`,
                      'fidelidade'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
              </div>

              {selectedCustomer.notes && (
                <div className="pt-2 border-t border-slate-100">
                  <p className="text-xs font-medium text-slate-500">Observações</p>
                  <p className="text-sm text-slate-700 mt-1">{selectedCustomer.notes}</p>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100">
                <p className="text-xs font-semibold text-slate-900 mb-2">
                  Histórico recente ({customerAppointments.length})
                </p>
                {customerAppointments.length === 0 ? (
                  <p className="text-xs text-slate-500">Nenhum agendamento registrado ainda.</p>
                ) : (
                  <ul className="divide-y divide-slate-100 text-xs">
                    {customerAppointments.slice(0, 4).map((a) => (
                      <li key={a.id} className="py-2 flex items-center justify-between gap-2">
                        <span className="text-slate-700 truncate">{a.service}</span>
                        <span className="text-slate-500 font-mono tabular-nums shrink-0">
                          {formatDateBR(a.date)} · {a.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500 text-center py-8">
              Selecione um cliente na lista para visualizar detalhes e selos.
            </p>
          )}
        </aside>
      </div>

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

            <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Nome completo
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex.: João Silva"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    WhatsApp (DDD + número)
                  </label>
                  <input
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="11999998888"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  E-mail
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="cliente@email.com"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Placa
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
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Veículo / Modelo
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
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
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
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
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
                        {SERVICE_OPTIONS.slice(0, 3)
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
                    Plano mensal / Patente
                  </label>
                  <select
                    value={planId}
                    onChange={(e) => setPlanId(e.target.value as PlanTierId | '')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">Avulso (Sem patente)</option>
                    {rankedPlans.map((p, idx) => (
                      <option key={p.id} value={p.id}>
                        Patente {idx + 1} · {p.name} (R$ {p.priceMonthly}/mês)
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

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={`px-5 py-2 text-sm font-semibold rounded-lg cursor-pointer ${themePalette.primaryBtn}`}
                >
                  {editingId ? 'Salvar alterações' : 'Cadastrar cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
