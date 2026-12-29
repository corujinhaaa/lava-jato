import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Car,
  CheckCircle2,
  Clock,
  Search,
  Sparkles,
  Users,
} from 'lucide-react';
import { DEFAULT_SERVICE_PRICING } from '../data/seed';
import type {
  Customer,
  ExtraService,
  ServicePricingConfig,
  VehicleCategory,
} from '../types/lavajato';
import { formatCurrencyBRL, formatPlate } from '../utils/geo';
import type { ScreenThemePalette } from '../utils/plans';
import {
  POPULAR_MODEL_SUGGESTIONS,
  VEHICLE_CATEGORIES,
  calcVehiclePrice,
  getVehicleCategoryMeta,
  identifyVehicleByPlateOrModel,
  resolveCustomerVehicleCategory,
} from '../utils/vehicles';

interface VehicleCategoriesViewProps {
  mode: 'adm' | 'cliente';
  customers: Customer[];
  extraServices: ExtraService[];
  servicePricing?: ServicePricingConfig;
  themePalette: ScreenThemePalette;
  onOpenWalkIn?: () => void;
  onOpenUber?: () => void;
}

const CATEGORY_ACCENT: Record<VehicleCategory, { bg: string; activeBtn: string; text: string }> = {
  hatch: {
    bg: 'from-sky-900 via-sky-950 to-slate-950 border-sky-700/60',
    activeBtn: 'bg-sky-700 text-white border-sky-700',
    text: 'text-sky-300',
  },
  seda: {
    bg: 'from-indigo-900 via-slate-900 to-slate-950 border-indigo-700/60',
    activeBtn: 'bg-indigo-700 text-white border-indigo-700',
    text: 'text-indigo-300',
  },
  suv: {
    bg: 'from-emerald-900 via-emerald-950 to-slate-950 border-emerald-700/60',
    activeBtn: 'bg-emerald-700 text-white border-emerald-700',
    text: 'text-emerald-300',
  },
  picape: {
    bg: 'from-amber-900 via-stone-900 to-zinc-950 border-amber-700/60',
    activeBtn: 'bg-amber-700 text-white border-amber-700',
    text: 'text-amber-300',
  },
  grande: {
    bg: 'from-zinc-950 via-neutral-900 to-slate-900 border-zinc-600/70',
    activeBtn: 'bg-slate-900 text-white border-slate-900',
    text: 'text-slate-300',
  },
};

export function VehicleCategoriesView({
  mode,
  customers,
  extraServices,
  servicePricing = DEFAULT_SERVICE_PRICING,
  themePalette,
  onOpenWalkIn,
  onOpenUber,
}: VehicleCategoriesViewProps) {
  const serviceOptions =
    servicePricing.carWashes.length > 0
      ? servicePricing.carWashes
      : DEFAULT_SERVICE_PRICING.carWashes;
  const isAdm = mode === 'adm';
  const [selectedCategory, setSelectedCategory] = useState<VehicleCategory>('hatch');
  const [plateQuery, setPlateQuery] = useState('');
  const [modelQuery, setModelQuery] = useState('');

  const detection = useMemo(
    () =>
      identifyVehicleByPlateOrModel({
        plate: plateQuery,
        model: modelQuery,
        customers,
      }),
    [plateQuery, modelQuery, customers]
  );

  const activeMeta = getVehicleCategoryMeta(selectedCategory);
  const accent = CATEGORY_ACCENT[selectedCategory];
  const activeExtras = extraServices.filter((e) => e.active);

  const customersByCategory = useMemo(() => {
    const map: Record<VehicleCategory, Customer[]> = {
      hatch: [],
      seda: [],
      suv: [],
      picape: [],
      grande: [],
    };
    for (const c of customers) {
      map[resolveCustomerVehicleCategory(c)].push(c);
    }
    return map;
  }, [customers]);

  const categoryCustomers = customersByCategory[selectedCategory];

  const handlePlateChange = (raw: string) => {
    const formatted = formatPlate(raw);
    setPlateQuery(formatted);
    const res = identifyVehicleByPlateOrModel({
      plate: formatted,
      model: modelQuery,
      customers,
    });
    if (res.matchedBy !== 'padrao') {
      setSelectedCategory(res.category);
    }
  };

  const handleModelChange = (raw: string) => {
    setModelQuery(raw);
    if (raw.trim().length >= 2) {
      const res = identifyVehicleByPlateOrModel({
        plate: plateQuery,
        model: raw,
        customers,
      });
      if (res.matchedBy !== 'padrao') {
        setSelectedCategory(res.category);
      }
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Car className="w-7 h-7 text-slate-900" />
            Categorias de Carros
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Tabela separada por porte do veículo (<strong>Hatch</strong>, <strong>Sedã</strong>, <strong>SUV</strong>, <strong>Picape</strong> e <strong>Van / Grande</strong>). Independente das modalidades Uber.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenUber && (
            <button
              type="button"
              onClick={onOpenUber}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              Ir para aba Uber
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {onOpenWalkIn && (
            <button
              type="button"
              onClick={onOpenWalkIn}
              className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer ${themePalette.primaryBtn}`}
            >
              Fazer pedido avulso
            </button>
          )}
        </div>
      </div>

      {/* Quick Plate / Model Auto-Identifier */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-3">
        <div>
          <h2 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
            <Search className={`w-4 h-4 ${themePalette.accentText}`} />
            Consultar porte e preço pela placa ou modelo
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Digite a placa cadastrada ou o modelo do carro para abrir automaticamente a tabela correta.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            value={plateQuery}
            onChange={(e) => handlePlateChange(e.target.value)}
            placeholder="Placa (ex.: ABC-1D23)"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg font-mono uppercase"
          />
          <input
            list="categories-model-suggestions"
            value={modelQuery}
            onChange={(e) => handleModelChange(e.target.value)}
            placeholder="Modelo (ex.: Toyota Hilux, Jeep Compass)"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg"
          />
          <datalist id="categories-model-suggestions">
            {POPULAR_MODEL_SUGGESTIONS.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        </div>

        {(plateQuery.trim().length >= 3 || modelQuery.trim().length >= 2) && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs border flex items-center gap-2 ${
              detection.matchedBy === 'placa_existente'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : detection.matchedBy === 'modelo'
                  ? 'bg-sky-50 border-sky-200 text-sky-900'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            {detection.matchedBy === 'placa_existente' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            ) : (
              <Search className="w-4 h-4 shrink-0 opacity-70" />
            )}
            <span>{detection.summaryText}</span>
          </div>
        )}
      </section>

      {/* 5 Separated Car Category Tabs */}
      <section
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5"
        role="tablist"
        aria-label="Categorias de carros"
      >
        {VEHICLE_CATEGORIES.map((cat) => {
          const active = selectedCategory === cat.id;
          const styles = CATEGORY_ACCENT[cat.id];
          const count = customersByCategory[cat.id].length;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedCategory(cat.id)}
              className={`p-4 rounded-xl border text-left transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                active
                  ? styles.activeBtn
                  : 'bg-white border-slate-200 text-slate-900 hover:bg-slate-50'
              }`}
            >
              <div>
                <p className="font-display text-base font-semibold truncate">
                  {cat.shortLabel}
                </p>
                <p
                  className={`font-mono text-xs mt-0.5 tabular-nums ${
                    active ? 'text-white/85' : 'text-slate-500'
                  }`}
                >
                  {cat.surchargeLabel}
                </p>
              </div>
              <p
                className={`text-[11px] tabular-nums ${
                  active ? 'text-white/75' : 'text-slate-400'
                }`}
              >
                {count} {count === 1 ? 'veículo' : 'veículos'}
              </p>
            </button>
          );
        })}
      </section>

      {/* Active Category Showcase Card */}
      <article
        className={`rounded-2xl bg-gradient-to-br text-white p-6 border flex flex-col md:flex-row md:items-center justify-between gap-4 ${accent.bg}`}
      >
        <div>
          <p className={`text-xs font-semibold ${accent.text}`}>
            Categoria selecionada · {activeMeta.surchargeLabel}
          </p>
          <h2 className="font-display text-2xl font-semibold mt-1">
            {activeMeta.label}
          </h2>
          <p className="text-xs text-white/75 mt-1">
            Exemplos de modelos: {activeMeta.examples}
          </p>
        </div>
        <div className="md:text-right shrink-0 border-t md:border-t-0 md:border-l border-white/15 pt-3 md:pt-0 md:pl-6">
          <p className="text-[11px] text-white/70">Lavagem Completa nesta categoria</p>
          <p className="font-display text-3xl font-semibold tabular-nums">
            {formatCurrencyBRL(
              calcVehiclePrice(
                (serviceOptions[1] ?? serviceOptions[0]).price,
                selectedCategory
              )
            )}
          </p>
        </div>
      </article>

      {/* Detailed Price Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Washes Table */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="font-display text-lg font-semibold text-slate-900">
              Lavagens — {activeMeta.shortLabel}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Comparação com o preço base (Hatch) e valor final para {activeMeta.shortLabel}.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {serviceOptions.map((opt) => {
              const adjusted = calcVehiclePrice(opt.price, selectedCategory);
              return (
                <div
                  key={opt.id}
                  className="px-6 py-4 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{opt.name}</p>
                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                      <Clock className="w-3 h-3" />
                      {opt.durationMinutes} min
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    {activeMeta.multiplier > 1 && (
                      <p className="font-mono text-[11px] text-slate-400 line-through tabular-nums">
                        {formatCurrencyBRL(opt.price)}
                      </p>
                    )}
                    <p className="font-mono text-base font-semibold text-slate-900 tabular-nums">
                      {formatCurrencyBRL(adjusted)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Extras Table */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h3 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Sparkles className={`w-4 h-4 ${themePalette.accentText}`} />
              Serviços extras — {activeMeta.shortLabel}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeExtras.length} adicionais ativos com ajuste de {activeMeta.surchargeLabel.toLowerCase()}.
            </p>
          </div>
          <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
            {activeExtras.map((extra) => {
              const adjusted = calcVehiclePrice(extra.price, selectedCategory);
              return (
                <div
                  key={extra.id}
                  className="px-6 py-3.5 flex items-start justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900">{extra.name}</p>
                    <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                      {extra.description}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    {activeMeta.multiplier > 1 && (
                      <p className="font-mono text-[10px] text-slate-400 line-through tabular-nums">
                        {formatCurrencyBRL(extra.price)}
                      </p>
                    )}
                    <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                      {formatCurrencyBRL(adjusted)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Registered Customers inside this Category (ADM view) */}
      {isAdm && (
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
          <h3 className="font-display text-base font-semibold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-700" />
            Veículos cadastrados em {activeMeta.shortLabel} ({categoryCustomers.length})
          </h3>
          {categoryCustomers.length === 0 ? (
            <p className="text-xs text-slate-500">
              Nenhum cliente cadastrado nesta categoria ainda.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {categoryCustomers.map((c) => (
                <div
                  key={c.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70"
                >
                  <p className="text-sm font-semibold text-slate-900 truncate">{c.name}</p>
                  <p className="text-xs text-slate-600 mt-0.5 truncate">
                    {c.vehicleModel} · {c.vehicleColor}
                  </p>
                  <p className="font-mono text-xs font-medium text-slate-500 mt-1">
                    {c.plate}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
