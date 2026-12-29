import { useState } from 'react';
import { Check, Crown, MessageCircle, Minus, Palette, Pencil, X } from 'lucide-react';
import type {
  Customer,
  FinancialSettings,
  NotificationLog,
  PaymentMethod,
  PlanTierId,
  ProximityConfig,
  ScreenThemeId,
  ServicePricingConfig,
  SubscriptionPlan,
} from '../types/lavajato';
import { buildWhatsAppUrl, formatCurrencyBRL } from '../utils/geo';
import {
  getPlanPriceForCategory,
  getPlanPricesByCategory,
  getPlanRankInfo,
  getPlanServiceDiscountPercent,
  mapVehicleToPlanCategory,
  PLAN_CATEGORY_OPTIONS,
  sortPlansByPriority,
  type PlanPriceCategoryKey,
  type ScreenThemePalette,
} from '../utils/plans';
import { resolveCustomerVehicleCategory } from '../utils/vehicles';
import { PaymentMethodSelector } from './ui/PaymentMethodSelector';
import { ServicePricingEditor, type PricingEditorTab } from './ServicePricingEditor';

interface PlansViewProps {
  plans: SubscriptionPlan[];
  customers: Customer[];
  proximityConfig: ProximityConfig;
  financialSettings?: FinancialSettings;
  servicePricing: ServicePricingConfig;
  activeScreenTheme: ScreenThemeId;
  themePalette: ScreenThemePalette;
  initialPricingTab?: PricingEditorTab;
  onSelectScreenTheme: (themeId: ScreenThemeId) => void;
  onUpdatePlan: (id: PlanTierId, next: Partial<SubscriptionPlan>) => void;
  onUpdateServicePricing: (next: ServicePricingConfig) => void;
  onAssignCustomerPlan: (
    customerId: string,
    planId: PlanTierId | null,
    paymentMethod?: PaymentMethod
  ) => void;
  onLogWhatsApp: (customer: Customer, message: string, type: NotificationLog['type']) => void;
}

const PLAN_PAYMENT_METHODS: PaymentMethod[] = [
  'PIX',
  'Cartão de Crédito',
  'Cartão de Débito',
  'Dinheiro',
];

export function PlansView({
  plans,
  customers,
  proximityConfig,
  financialSettings,
  servicePricing,
  activeScreenTheme,
  themePalette,
  initialPricingTab,
  onSelectScreenTheme,
  onUpdatePlan,
  onUpdateServicePricing,
  onAssignCustomerPlan,
  onLogWhatsApp,
}: PlansViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<PlanPriceCategoryKey>('hatch');
  const [editingPlanId, setEditingPlanId] = useState<PlanTierId | null>(null);
  const [editPriceHatch, setEditPriceHatch] = useState(109.9);
  const [editPriceSuv, setEditPriceSuv] = useState(209.9);
  const [editPricePicape, setEditPricePicape] = useState(289.9);
  const [editName, setEditName] = useState('');
  const [editTagline, setEditTagline] = useState('');
  const [editRankTitle, setEditRankTitle] = useState('');
  const [assignCustomerId, setAssignCustomerId] = useState(customers[0]?.id ?? '');
  const [assignPlanId, setAssignPlanId] = useState<PlanTierId>('black');
  const [assignPaymentMethod, setAssignPaymentMethod] = useState<PaymentMethod>('PIX');

  const rankedPlans = sortPlansByPriority(plans);
  const totalSubscribers = customers.filter((c) => c.planId !== null).length;
  const mrr = customers.reduce((sum, c) => {
    const p = plans.find((plan) => plan.id === c.planId);
    if (!p) return sum;
    return sum + getPlanPriceForCategory(p, resolveCustomerVehicleCategory(c));
  }, 0);

  const openEditPlan = (plan: SubscriptionPlan) => {
    const prices = getPlanPricesByCategory(plan);
    setEditingPlanId(plan.id);
    setEditPriceHatch(prices.hatch);
    setEditPriceSuv(prices.suv);
    setEditPricePicape(prices.picape);
    setEditName(plan.name);
    setEditTagline(plan.tagline);
    setEditRankTitle(plan.rankTitle);
  };

  const handleSavePlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlanId) return;
    const hatch = Math.max(1, Number(editPriceHatch) || 109.9);
    const suv = Math.max(1, Number(editPriceSuv) || hatch);
    const picape = Math.max(1, Number(editPricePicape) || suv);
    onUpdatePlan(editingPlanId, {
      name: editName.trim() || editingPlanId,
      tagline: editTagline.trim(),
      rankTitle: editRankTitle.trim() || editName.trim(),
      priceMonthly: hatch,
      pricesByCategory: { hatch, suv, picape },
    });
    setEditingPlanId(null);
  };

  const assignTarget = customers.find((c) => c.id === assignCustomerId) ?? customers[0] ?? null;
  const assignCategoryKey = assignTarget
    ? mapVehicleToPlanCategory(resolveCustomerVehicleCategory(assignTarget))
    : selectedCategory;
  const assignCategoryLabel =
    PLAN_CATEGORY_OPTIONS.find((opt) => opt.key === assignCategoryKey)?.shortLabel ?? 'Hatch';
  const selectedPlanObj = plans.find((p) => p.id === assignPlanId) ?? rankedPlans[0];
  const selectedPlanPrice = getPlanPriceForCategory(selectedPlanObj, assignCategoryKey);
  const selectedAssignRank = getPlanRankInfo(selectedPlanObj.id, plans);

  const welcomeMsg = assignTarget
    ? `Bem-vindo(a) ao plano ${selectedPlanObj.name} (${assignCategoryLabel} — ${formatCurrencyBRL(selectedPlanPrice)} / 30 dias) do ${proximityConfig.shopName}, ${assignTarget.name.split(' ')[0]}! Seu ${assignTarget.vehicleModel} agora conta com ${selectedAssignRank.priorityLabel.toLowerCase()}, ${getPlanServiceDiscountPercent(selectedPlanObj.id)}% de desconto em serviços e extras e Clube de Parceiros. Vigência de 30 dias, lavagens não acumulam de um dia para o outro e a 2ª lavagem no mesmo dia tem 50% de desconto!`
    : '';

  const getCardSurface = (colorKey: SubscriptionPlan['colorKey']) => {
    if (colorKey === 'gold') {
      return {
        wrapper: 'bg-gradient-to-br from-neutral-950 via-stone-900 to-amber-950 text-white border border-amber-700/60',
        kicker: 'text-amber-300',
        muted: 'text-stone-300',
        divider: 'border-white/15',
        check: 'text-amber-400',
        btn: 'bg-amber-600 text-white hover:bg-amber-500',
        secondaryBtn: 'border-white/25 text-white hover:bg-white/10',
        editBtn: 'text-stone-300 hover:bg-white/10',
        themeName: 'Preto & Dourado VIP',
      };
    }
    if (colorKey === 'emerald') {
      return {
        wrapper: 'bg-gradient-to-br from-emerald-950 via-teal-950 to-slate-950 text-white border border-emerald-700/60',
        kicker: 'text-emerald-300',
        muted: 'text-emerald-100/80',
        divider: 'border-white/15',
        check: 'text-emerald-400',
        btn: 'bg-emerald-600 text-white hover:bg-emerald-500',
        secondaryBtn: 'border-white/25 text-white hover:bg-white/10',
        editBtn: 'text-emerald-100 hover:bg-white/10',
        themeName: 'Verde Esmeralda',
      };
    }
    return {
      wrapper: 'bg-gradient-to-br from-slate-950 via-sky-950 to-blue-950 text-white border border-sky-700/60',
      kicker: 'text-sky-300',
      muted: 'text-sky-100/80',
      divider: 'border-white/15',
      check: 'text-sky-400',
      btn: 'bg-sky-600 text-white hover:bg-sky-500',
      secondaryBtn: 'border-white/25 text-white hover:bg-white/10',
      editBtn: 'text-sky-100 hover:bg-white/10',
      themeName: 'Azul Oceano',
    };
  };

  return (
    <div className="space-y-8">
      {/* Header + Summary */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
            Planos & Cores de Tela
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Valores separados por categoria (<strong>Hatch</strong>, <strong>SUV</strong> e <strong>Picape</strong>). Duração de 30 dias, lavagens não acumulam de um dia para o outro, <strong>50% OFF</strong> na 2ª lavagem no mesmo dia e desconto em serviços (<strong>Black 20%</strong> · <strong>Esmeralda 15%</strong> · <strong>Essencial 5%</strong>).
          </p>
        </div>
        <div className="flex items-center gap-6 shrink-0">
          <div>
            <p className="text-xs text-slate-500">Assinantes ativos</p>
            <p className="font-display text-2xl font-semibold text-slate-900 tabular-nums">
              {totalSubscribers}
            </p>
          </div>
          <div className="h-9 w-px bg-slate-200" aria-hidden="true" />
          <div>
            <p className="text-xs text-slate-500">Receita mensal (MRR)</p>
            <p className="font-display text-2xl font-semibold text-slate-900 tabular-nums">
              {formatCurrencyBRL(mrr)}
            </p>
          </div>
        </div>
      </div>

      {/* Category Switcher (Hatch / SUV / Picape) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl w-full sm:w-auto">
          {PLAN_CATEGORY_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setSelectedCategory(opt.key)}
              className={`flex-1 sm:flex-none px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                selectedCategory === opt.key
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          Exibindo valores mensais para{' '}
          <strong className="text-slate-900">
            {PLAN_CATEGORY_OPTIONS.find((o) => o.key === selectedCategory)?.label}
          </strong>
        </p>
      </div>

      {/* 3 Plan Cards ordered by priority */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {rankedPlans.map((plan, idx) => {
          const rank = getPlanRankInfo(plan.id, plans);
          const subscribers = customers.filter((c) => c.planId === plan.id);
          const style = getCardSurface(plan.colorKey);
          const isCurrentScreenTheme = activeScreenTheme === plan.id;
          const catPrices = getPlanPricesByCategory(plan);
          const activePrice = catPrices[selectedCategory];
          const planMrr = subscribers.reduce(
            (sum, c) => sum + getPlanPriceForCategory(plan, resolveCustomerVehicleCategory(c)),
            0
          );

          return (
            <article
              key={plan.id}
              className={`rounded-2xl p-6 sm:p-7 flex flex-col justify-between transition-transform ${style.wrapper}`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className={`text-xs font-semibold flex items-center gap-1.5 ${style.kicker}`}>
                      <Crown className="w-3.5 h-3.5" />
                      {idx === 0 ? 'Prioridade Máxima' : rank.priorityLabel}
                    </p>
                    <h2 className="font-display text-2xl font-semibold mt-1">{plan.name}</h2>
                    <p className={`text-xs mt-0.5 ${style.muted}`}>
                      Cor da tela: {style.themeName}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditPlan(plan)}
                    className={`p-2 rounded-lg transition-colors cursor-pointer ${style.editBtn}`}
                    title={`Editar plano ${plan.name}`}
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                </div>

                <p className={`text-sm mt-3 leading-relaxed ${style.muted}`}>
                  {plan.tagline}
                </p>

                <div className="mt-5 flex items-baseline gap-1.5">
                  <span className="font-display text-4xl font-semibold tabular-nums">
                    {formatCurrencyBRL(activePrice)}
                  </span>
                  <span className={`text-xs ${style.muted}`}>
                    / {PLAN_CATEGORY_OPTIONS.find((o) => o.key === selectedCategory)?.shortLabel}
                  </span>
                </div>

                {/* Separated Prices Breakdown */}
                <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-black/25 p-2 text-center border border-white/10">
                  {PLAN_CATEGORY_OPTIONS.map((opt) => {
                    const active = selectedCategory === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setSelectedCategory(opt.key)}
                        className={`rounded-lg py-1.5 px-1 transition-colors cursor-pointer ${
                          active ? 'bg-white text-slate-900' : 'text-white/80 hover:bg-white/10'
                        }`}
                      >
                        <p className={`text-[10px] font-medium ${active ? 'text-slate-600' : 'text-white/65'}`}>
                          {opt.shortLabel}
                        </p>
                        <p className="font-mono text-[11px] font-semibold tabular-nums mt-0.5">
                          {formatCurrencyBRL(catPrices[opt.key])}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <p className={`text-xs font-medium mt-3 leading-snug ${style.kicker}`}>
                  {plan.nonCumulativeRule ?? 'Duração de 30 dias · Lavagens não acumulam de um dia para o outro'} · 2ª lavagem no mesmo dia: 50% OFF
                </p>

                <p className="text-xs font-semibold text-white mt-1.5">
                  +{getPlanServiceDiscountPercent(plan.id)}% de desconto em todos os serviços e extras
                </p>

                <p className={`text-xs mt-1.5 tabular-nums ${style.muted}`}>
                  {subscribers.length} {subscribers.length === 1 ? 'assinante' : 'assinantes'} ·{' '}
                  {formatCurrencyBRL(planMrr)}/ciclo
                </p>

                <ul className={`mt-6 pt-6 border-t space-y-3 text-sm ${style.divider}`}>
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <Check className={`w-4 h-4 shrink-0 mt-0.5 ${style.check}`} />
                      <span className="text-white/90">{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className={`mt-7 pt-5 border-t space-y-2.5 ${style.divider}`}>
                <button
                  type="button"
                  onClick={() => onSelectScreenTheme(plan.id)}
                  className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${style.secondaryBtn}`}
                >
                  <Palette className="w-3.5 h-3.5" />
                  {isCurrentScreenTheme
                    ? 'Cor da tela ativa agora'
                    : `Ver tela ${style.themeName}`}
                </button>
                <button
                  type="button"
                  onClick={() => setAssignPlanId(plan.id)}
                  className={`w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${style.btn}`}
                >
                  Vincular cliente ao {plan.name}
                </button>
              </div>
            </article>
          );
        })}
      </section>

      {/* Concrete Priority & Feature Comparison Matrix */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Comparativo de planos, prioridades e benefícios
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                <th className="px-6 py-3">Critério</th>
                {rankedPlans.map((p, idx) => (
                  <th key={p.id} className="px-6 py-3 text-center">
                    {idx + 1}º · {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="px-6 py-3 font-medium text-slate-800">Plano no Clube</td>
                {rankedPlans.map((p) => {
                  const r = getPlanRankInfo(p.id, plans);
                  return (
                    <td key={p.id} className={`px-6 py-3 text-center font-semibold ${r.textClass}`}>
                      {r.rankLabel}
                    </td>
                  );
                })}
              </tr>
              {PLAN_CATEGORY_OPTIONS.map((opt) => (
                <tr
                  key={opt.key}
                  className={selectedCategory === opt.key ? 'bg-slate-50' : ''}
                >
                  <td className="px-6 py-3 font-medium text-slate-800">
                    Mensalidade {opt.shortLabel}
                  </td>
                  {rankedPlans.map((p) => (
                    <td
                      key={p.id}
                      className="px-6 py-3 text-center font-mono text-xs font-semibold text-slate-900 tabular-nums"
                    >
                      {formatCurrencyBRL(getPlanPriceForCategory(p, opt.key))}
                    </td>
                  ))}
                </tr>
              ))}
              <tr>
                <td className="px-6 py-3 font-medium text-slate-800">Prioridade na lavagem & agenda</td>
                {rankedPlans.map((p) => {
                  const r = getPlanRankInfo(p.id, plans);
                  return (
                    <td key={p.id} className="px-6 py-3 text-center text-slate-700">
                      {r.priorityLabel}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="px-6 py-3 font-medium text-slate-800">Cor da tela do aplicativo</td>
                {rankedPlans.map((p) => (
                  <td key={p.id} className="px-6 py-3 text-center text-slate-700">
                    {p.colorKey === 'gold'
                      ? 'Preto & Dourado VIP'
                      : p.colorKey === 'emerald'
                        ? 'Verde Esmeralda'
                        : 'Azul Oceano'}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3 font-medium text-slate-800">Duração do plano</td>
                {rankedPlans.map((p) => (
                  <td key={p.id} className="px-6 py-3 text-center font-mono text-xs font-semibold text-slate-800 tabular-nums">
                    {p.durationDays ?? 30} dias
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3 font-medium text-slate-800">Acúmulo de lavagens</td>
                {rankedPlans.map((p) => (
                  <td key={p.id} className="px-6 py-3 text-center text-xs font-medium text-amber-800">
                    Não acumula de um dia para o outro
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3 font-medium text-slate-800">Lavagens por ciclo (30 dias)</td>
                {rankedPlans.map((p) => (
                  <td key={p.id} className="px-6 py-3 text-center tabular-nums text-slate-700">
                    {p.maxWashesPerMonth === null ? 'Até 1x por dia' : `${p.maxWashesPerMonth} lavagens`}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3 font-medium text-slate-800">Limpeza interna completa</td>
                {rankedPlans.map((p) => (
                  <td key={p.id} className="px-6 py-3 text-center">
                    {p.includesInterior ? (
                      <Check className="w-4 h-4 text-emerald-600 mx-auto" />
                    ) : (
                      <Minus className="w-4 h-4 text-slate-300 mx-auto" />
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3 font-medium text-slate-800">Hidratação de couro & ozônio</td>
                {rankedPlans.map((p) => (
                  <td key={p.id} className="px-6 py-3 text-center">
                    {p.includesLeatherOzone ? (
                      <Check className="w-4 h-4 text-emerald-600 mx-auto" />
                    ) : (
                      <Minus className="w-4 h-4 text-slate-300 mx-auto" />
                    )}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-6 py-3 font-medium text-slate-800">Multiplicador de selos</td>
                {rankedPlans.map((p) => (
                  <td key={p.id} className="px-6 py-3 text-center font-mono text-xs font-semibold text-slate-800 tabular-nums">
                    {p.stampsMultiplier}x por lavagem
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Assign Subscriber Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Atribuir ou alterar plano de cliente
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Ao mudar o plano, a prioridade do cliente na fila de lavagem e agendamentos é atualizada imediatamente.
        </p>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Cliente
            </label>
            <select
              value={assignTarget?.id ?? ''}
              onChange={(e) => setAssignCustomerId(e.target.value)}
              className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {customers.map((c) => {
                const r = getPlanRankInfo(c.planId, plans);
                return (
                  <option key={c.id} value={c.id}>
                    {c.name} — atual: {r.rankLabel}
                  </option>
                );
              })}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Novo plano
            </label>
            <select
              value={assignPlanId}
              onChange={(e) => setAssignPlanId(e.target.value as PlanTierId)}
              className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
            >
              {rankedPlans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {assignCategoryLabel}: {formatCurrencyBRL(getPlanPriceForCategory(p, assignCategoryKey))}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-4 flex items-center gap-2">
            <button
              type="button"
              disabled={!assignTarget}
              onClick={() => {
                if (assignTarget) {
                  onAssignCustomerPlan(assignTarget.id, assignPlanId, assignPaymentMethod);
                }
              }}
              className={`flex-1 px-4 py-2.5 rounded-lg text-sm font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50 ${themePalette.primaryBtn}`}
            >
              Ativar plano
            </button>
            {assignTarget && (
              <a
                href={buildWhatsAppUrl(assignTarget.phone, welcomeMsg)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onLogWhatsApp(assignTarget, welcomeMsg, 'assinatura')}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm font-semibold hover:bg-emerald-100 whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" />
                Avisar
              </a>
            )}
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-100 max-w-xl">
          <PaymentMethodSelector
            value={assignPaymentMethod}
            onChange={setAssignPaymentMethod}
            options={PLAN_PAYMENT_METHODS}
            label="Forma de pagamento do plano"
            financialSettings={financialSettings}
            compact
          />
        </div>
      </section>

      {/* Edit Plan Modal */}
      {editingPlanId && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Editar plano
              </h2>
              <button
                type="button"
                onClick={() => setEditingPlanId(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSavePlan} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome do plano
                </label>
                <input
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Hatch (R$)
                  </label>
                  <input
                    required
                    type="number"
                    min={1}
                    step="0.01"
                    value={editPriceHatch}
                    onChange={(e) => setEditPriceHatch(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    SUV (R$)
                  </label>
                  <input
                    required
                    type="number"
                    min={1}
                    step="0.01"
                    value={editPriceSuv}
                    onChange={(e) => setEditPriceSuv(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Picape (R$)
                  </label>
                  <input
                    required
                    type="number"
                    min={1}
                    step="0.01"
                    value={editPricePicape}
                    onChange={(e) => setEditPricePicape(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Destaque do plano
                </label>
                <input
                  required
                  value={editRankTitle}
                  onChange={(e) => setEditRankTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <p className="text-xs text-slate-500">
                Os valores de Hatch, SUV e Picape são atualizados imediatamente em todo o app e na área do cliente.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Subtítulo / perfil indicado
                </label>
                <textarea
                  rows={2}
                  value={editTagline}
                  onChange={(e) => setEditTagline(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPlanId(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={`px-5 py-2 text-sm font-semibold rounded-lg cursor-pointer ${themePalette.primaryBtn}`}
                >
                  Salvar alterações
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Full Admin Price Tables (Carros, Uber, Motos) */}
      <section id="tabela-precos-adm" className="pt-2">
        <ServicePricingEditor
          value={servicePricing}
          onSave={onUpdateServicePricing}
          initialTab={initialPricingTab ?? 'carros'}
        />
      </section>
    </div>
  );
}
