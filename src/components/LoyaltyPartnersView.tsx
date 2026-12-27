import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Droplets,
  Gift,
  MessageCircle,
  Minus,
  Pencil,
  Plus,
  QrCode,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Customer,
  LoyaltySettings,
  NotificationLog,
  PartnerCategory,
  PartnerOffer,
  ProximityConfig,
  SubscriptionPlan,
} from '../types/lavajato';
import {
  buildWhatsAppUrl,
  getLoyaltyCardCode,
  getLoyaltyQrPayload,
} from '../utils/geo';
import { getPlanRankInfo } from '../utils/plans';
import { ScannableQrImage } from './ScannableLoyaltyCard';
import { ResilientImage } from './ui/ResilientImage';

interface LoyaltyPartnersViewProps {
  customers: Customer[];
  partners: PartnerOffer[];
  plans: SubscriptionPlan[];
  loyaltySettings: LoyaltySettings;
  proximityConfig: ProximityConfig;
  onAddStamp: (customerId: string, delta: number) => void;
  onRedeemReward: (customerId: string) => void;
  onUpdateLoyaltySettings: (next: LoyaltySettings) => void;
  onCreatePartner: (input: Omit<PartnerOffer, 'id' | 'redemptions'>) => void;
  onUpdatePartner: (id: string, input: Partial<PartnerOffer>) => void;
  onDeletePartner: (id: string) => void;
  onRedeemPartnerCoupon: (partnerId: string) => void;
  onOpenScanner?: () => void;
  onOpenQrCard?: (customerId: string) => void;
  onLogWhatsApp: (customer: Customer, message: string, type: NotificationLog['type']) => void;
}

const PARTNER_CATEGORIES: Array<'Todos' | PartnerCategory> = [
  'Todos',
  'Cafeteria',
  'Padaria',
  'Barbearia',
  'Academia',
  'Auto',
  'Restaurante',
];

/** Deterministic 7x7 mini QR-like SVG matrix derived from customer id */
function MemberQrPattern({ seed }: { seed: string }) {
  const hash = (x: number, y: number) => {
    // Fixed corner finder blocks
    if ((x < 2 && y < 2) || (x > 4 && y < 2) || (x < 2 && y > 4)) return true;
    let h = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    const bit = ((h ^ (x * 73 + y * 37)) >>> 0) % 3;
    return bit !== 0;
  };

  return (
    <svg
      viewBox="0 0 70 70"
      className="w-16 h-16 rounded-lg bg-white p-1.5 shrink-0"
      role="img"
      aria-label="Código digital do cartão fidelidade"
    >
      {Array.from({ length: 7 }).map((_, y) =>
        Array.from({ length: 7 }).map((__, x) =>
          hash(x, y) ? (
            <rect
              key={`${x}-${y}`}
              x={x * 10}
              y={y * 10}
              width={8.5}
              height={8.5}
              rx={1.5}
              fill="#0f172a"
            />
          ) : null
        )
      )}
    </svg>
  );
}

export function LoyaltyPartnersView({
  customers,
  partners,
  plans,
  loyaltySettings,
  proximityConfig,
  onAddStamp,
  onRedeemReward,
  onUpdateLoyaltySettings,
  onCreatePartner,
  onUpdatePartner,
  onDeletePartner,
  onRedeemPartnerCoupon,
  onOpenScanner,
  onOpenQrCard,
  onLogWhatsApp,
}: LoyaltyPartnersViewProps) {
  const [selectedCustomerId, setSelectedCustomerId] = useState(customers[0]?.id ?? '');
  const [categoryFilter, setCategoryFilter] = useState<'Todos' | PartnerCategory>('Todos');
  const [copiedCoupon, setCopiedCoupon] = useState<string | null>(null);
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [editingPartnerId, setEditingPartnerId] = useState<string | null>(null);
  const [editingRule, setEditingRule] = useState(false);

  // Rule form
  const [ruleGoal, setRuleGoal] = useState(loyaltySettings.stampsGoal);
  const [ruleReward, setRuleReward] = useState(loyaltySettings.rewardLabel);

  // Partner form
  const [pName, setPName] = useState('');
  const [pCategory, setPCategory] = useState<PartnerCategory>('Cafeteria');
  const [pBenefit, setPBenefit] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pCoupon, setPCoupon] = useState('');
  const [pDist, setPDist] = useState('250 m');
  const [pMinReq, setPMinReq] = useState<PartnerOffer['minRequirement']>('Todos os clientes');

  const selectedCustomer =
    customers.find((c) => c.id === selectedCustomerId) ?? customers[0] ?? null;

  const selectedPlan = selectedCustomer?.planId
    ? plans.find((p) => p.id === selectedCustomer.planId) ?? null
    : null;

  const selectedRank = getPlanRankInfo(selectedCustomer?.planId, plans);

  const filteredPartners = useMemo(() => {
    if (categoryFilter === 'Todos') return partners;
    return partners.filter((p) => p.category === categoryFilter);
  }, [partners, categoryFilter]);

  const canRedeem =
    selectedCustomer !== null && selectedCustomer.stamps >= loyaltySettings.stampsGoal;

  const copyCoupon = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCoupon(code);
      window.setTimeout(() => setCopiedCoupon(null), 1800);
    } catch {
      setCopiedCoupon(null);
    }
  };

  const openCreatePartner = () => {
    setEditingPartnerId(null);
    setPName('');
    setPCategory('Cafeteria');
    setPBenefit('');
    setPDesc('');
    setPCoupon('');
    setPDist('300 m');
    setPMinReq('Todos os clientes');
    setPartnerModalOpen(true);
  };

  const openEditPartner = (p: PartnerOffer) => {
    setEditingPartnerId(p.id);
    setPName(p.name);
    setPCategory(p.category);
    setPBenefit(p.benefitTitle);
    setPDesc(p.description);
    setPCoupon(p.couponCode);
    setPDist(p.distanceLabel);
    setPMinReq(p.minRequirement);
    setPartnerModalOpen(true);
  };

  const handlePartnerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: pName.trim(),
      category: pCategory,
      benefitTitle: pBenefit.trim(),
      description: pDesc.trim(),
      couponCode: pCoupon.trim().toUpperCase(),
      distanceLabel: pDist.trim() || '500 m',
      minRequirement: pMinReq,
      active: true,
    };

    if (editingPartnerId) {
      onUpdatePartner(editingPartnerId, payload);
    } else {
      onCreatePartner(payload);
    }
    setPartnerModalOpen(false);
    setEditingPartnerId(null);
  };

  const cardWhatsAppMsg = selectedCustomer
    ? canRedeem
      ? `Parabéns, ${selectedCustomer.name.split(' ')[0]}! Você completou ${loyaltySettings.stampsGoal}/${loyaltySettings.stampsGoal} selos no cartão fidelidade digital do ${proximityConfig.shopName} e ganhou: ${loyaltySettings.rewardLabel}! Quando quer agendar?`
      : `Olá, ${selectedCustomer.name.split(' ')[0]}! Seu cartão fidelidade digital no ${proximityConfig.shopName} está com ${selectedCustomer.stamps}/${loyaltySettings.stampsGoal} selos. Faltam ${loyaltySettings.stampsGoal - selectedCustomer.stamps} para ganhar ${loyaltySettings.rewardLabel}!`
    : '';

  const stampsSlots = Array.from({ length: loyaltySettings.stampsGoal });

  return (
    <div className="space-y-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
            Cartão de Fidelidade & Clube de Parceiros
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Carimbe o cartão digital, libere lavagens grátis e ofereça benefícios em parceiros locais.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenScanner && (
            <button
              type="button"
              onClick={onOpenScanner}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              Escanear cartão
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setRuleGoal(loyaltySettings.stampsGoal);
              setRuleReward(loyaltySettings.rewardLabel);
              setEditingRule((prev) => !prev);
            }}
            className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {editingRule ? 'Fechar regra' : 'Configurar regra de selos'}
          </button>
        </div>
      </div>

      {/* Inline Reward Rule Editor */}
      {editingRule && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onUpdateLoyaltySettings({
              ...loyaltySettings,
              stampsGoal: Math.max(4, Math.min(20, Number(ruleGoal) || 10)),
              rewardLabel: ruleReward.trim() || '1 Lavagem Completa Grátis',
            });
            setEditingRule(false);
          }}
          className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-end gap-4"
        >
          <div className="w-full md:w-44">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Selos para prêmio
            </label>
            <input
              type="number"
              min={4}
              max={20}
              value={ruleGoal}
              onChange={(e) => setRuleGoal(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
            />
          </div>
          <div className="flex-1">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Recompensa ao completar
            </label>
            <input
              required
              value={ruleReward}
              onChange={(e) => setRuleReward(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Salvar regra
          </button>
        </form>
      )}

      {/* Digital Loyalty Card Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Visual Digital Card styled in the customer's plan color */}
        <div
          className={`lg:col-span-7 flex flex-col justify-between rounded-2xl bg-gradient-to-br text-white p-6 sm:p-8 border ${selectedRank.cardGradientClass}`}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-white/80 tracking-wide">
                {proximityConfig.shopName} · {selectedRank.rankLabel}
              </p>
              <h2 className="font-display text-2xl font-semibold mt-1">
                {selectedCustomer ? selectedCustomer.name : 'Selecione um cliente'}
              </h2>
              {selectedCustomer && (
                <p className="text-xs text-slate-200 mt-1">
                  {selectedCustomer.vehicleModel} ·{' '}
                  <span className="font-mono">{selectedCustomer.plate}</span> ·{' '}
                  {selectedPlan ? `Plano ${selectedPlan.name}` : 'Cliente Avulso'}
                </p>
              )}
              <p className="text-[11px] font-medium text-white/75 mt-1.5">
                {selectedRank.priorityLabel}
                {selectedCustomer ? ` · ${getLoyaltyCardCode(selectedCustomer)}` : ''}
              </p>
            </div>
            {selectedCustomer && (
              <ScannableQrImage
                value={getLoyaltyQrPayload(selectedCustomer)}
                size={200}
                className="w-20 h-20 rounded-xl bg-white p-1.5 shrink-0"
                alt={`QR Code escaneável de ${selectedCustomer.name}`}
              />
            )}
          </div>

          {/* Stamp Grid */}
          <div className="my-7 grid grid-cols-5 gap-3 sm:gap-4">
            {stampsSlots.map((_, idx) => {
              const filled = selectedCustomer ? idx < selectedCustomer.stamps : false;
              const isRewardSlot = idx === stampsSlots.length - 1;
              return (
                <div
                  key={idx}
                  className={`aspect-square rounded-xl flex flex-col items-center justify-center transition-colors border ${
                    filled
                      ? 'bg-sky-500 border-sky-400 text-white'
                      : isRewardSlot
                        ? 'bg-white/10 border-sky-400/50 text-sky-200 border-dashed'
                        : 'bg-white/5 border-white/15 text-slate-400'
                  }`}
                >
                  {isRewardSlot ? (
                    <Gift className="w-5 h-5" />
                  ) : (
                    <Droplets className={`w-5 h-5 ${filled ? 'fill-white/25' : ''}`} />
                  )}
                  <span className="font-mono text-[10px] mt-1 tabular-nums">
                    {idx + 1}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-300 border-t border-white/15 pt-4">
            <span>
              Prêmio: <strong className="text-white">{loyaltySettings.rewardLabel}</strong>
            </span>
            <span className="font-mono tabular-nums text-sky-200">
              {selectedCustomer
                ? `${selectedCustomer.stamps}/${loyaltySettings.stampsGoal} selos · ${selectedCustomer.rewardsRedeemed} resgates`
                : ''}
            </span>
          </div>
        </div>

        {/* Card Controls */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Selecionar cartão do cliente
              </label>
              <select
                value={selectedCustomer?.id ?? ''}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.stamps}/{loyaltySettings.stampsGoal} selos)
                  </option>
                ))}
              </select>
            </div>

            {selectedCustomer && (
              <div className="space-y-2 text-sm text-slate-600 border-y border-slate-100 py-4">
                <div className="flex items-center justify-between">
                  <span>Progresso atual</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {selectedCustomer.stamps} de {loyaltySettings.stampsGoal} selos
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Multiplicador do plano</span>
                  <span className="font-medium text-slate-900">
                    {selectedPlan?.stampsMultiplier === 2 ? '2x selos (Prime/Black)' : '1x selo por lavagem'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Total de lavagens</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {selectedCustomer.totalWashes}
                  </span>
                </div>
              </div>
            )}
          </div>

          {selectedCustomer && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onAddStamp(selectedCustomer.id, -1)}
                  disabled={selectedCustomer.stamps <= 0}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                  Remover
                </button>
                <button
                  type="button"
                  onClick={() => onAddStamp(selectedCustomer.id, 1)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-sky-600 text-white text-sm font-semibold hover:bg-sky-500 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  +1 Selo
                </button>
              </div>

              {canRedeem && (
                <button
                  type="button"
                  onClick={() => onRedeemReward(selectedCustomer.id)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-500 cursor-pointer"
                >
                  <Gift className="w-4 h-4" />
                  Resgatar: {loyaltySettings.rewardLabel}
                </button>
              )}

              {onOpenQrCard && (
                <button
                  type="button"
                  onClick={() => onOpenQrCard(selectedCustomer.id)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                  Abrir / imprimir cartão QR
                </button>
              )}

              <a
                href={buildWhatsAppUrl(selectedCustomer.phone, cardWhatsAppMsg)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onLogWhatsApp(selectedCustomer, cardWhatsAppMsg, 'fidelidade')}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm font-semibold hover:bg-emerald-100"
              >
                <MessageCircle className="w-4 h-4" />
                Enviar saldo no WhatsApp
              </a>
            </div>
          )}
        </div>
      </section>

      {/* Partner Club Section */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-slate-900">
              Clube de Parceiros
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Estabelecimentos vizinhos que aumentam a retenção e o ticket dos clientes fiéis.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreatePartner}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Store className="w-4 h-4" />
            Adicionar parceiro
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto w-fit max-w-full">
          {PARTNER_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Partner Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredPartners.map((partner) => {
            const shareMsg = selectedCustomer
              ? `Olá, ${selectedCustomer.name.split(' ')[0]}! Benefício do Clube de Parceiros ${proximityConfig.shopName}: ${partner.benefitTitle} em ${partner.name} (${partner.distanceLabel}). Apresente o cupom ${partner.couponCode}!`
              : '';

            return (
              <article
                key={partner.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
              >
                {partner.imageUrl ? (
                  <div className="aspect-[4/3] w-full bg-slate-100 overflow-hidden">
                    <ResilientImage
                      src={partner.imageUrl}
                      alt={partner.name}
                      className="w-full h-full object-cover"
                      fallbackTitle={partner.name}
                      fallbackSubtitle={partner.category}
                    />
                  </div>
                ) : (
                  <div className="aspect-[4/3] w-full bg-gradient-to-br from-slate-900 via-slate-800 to-sky-900 p-6 flex flex-col justify-between text-white">
                    <p className="text-xs font-medium text-sky-300">
                      {partner.category} · {partner.distanceLabel}
                    </p>
                    <div>
                      <p className="font-display text-2xl font-semibold tracking-tight">
                        {partner.name}
                      </p>
                      <p className="font-mono text-sm text-sky-200 mt-1">{partner.couponCode}</p>
                    </div>
                  </div>
                )}

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs text-slate-500">
                          {partner.category} · {partner.distanceLabel} · {partner.minRequirement}
                        </p>
                        <h3 className="font-display text-lg font-semibold text-slate-900 mt-1">
                          {partner.name}
                        </h3>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditPartner(partner)}
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
                          title="Editar parceiro"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePartner(partner.id)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                          title="Excluir parceiro"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="text-sm font-semibold text-sky-700 mt-2">
                      {partner.benefitTitle}
                    </p>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      {partner.description}
                    </p>
                  </div>

                  <div className="space-y-3 pt-3 border-t border-slate-100">
                    <div className="flex items-center justify-between text-xs">
                      <button
                        type="button"
                        onClick={() => copyCoupon(partner.couponCode)}
                        className="inline-flex items-center gap-1.5 font-mono font-semibold text-slate-900 hover:text-sky-700 cursor-pointer"
                      >
                        {copiedCoupon === partner.couponCode ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-400" />
                        )}
                        {partner.couponCode}
                      </button>
                      <span className="text-slate-500 tabular-nums">
                        {partner.redemptions} resgates
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onRedeemPartnerCoupon(partner.id)}
                        className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                      >
                        Validar resgate
                      </button>
                      {selectedCustomer && (
                        <a
                          href={buildWhatsAppUrl(selectedCustomer.phone, shareMsg)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => onLogWhatsApp(selectedCustomer, shareMsg, 'parceiro')}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 whitespace-nowrap"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          Enviar cupom
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Partner Create / Edit Modal */}
      {partnerModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {editingPartnerId ? 'Editar parceiro' : 'Novo parceiro do clube'}
              </h2>
              <button
                type="button"
                onClick={() => setPartnerModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePartnerSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nome do estabelecimento
                </label>
                <input
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="Ex.: Cantina da Praça"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Categoria
                  </label>
                  <select
                    value={pCategory}
                    onChange={(e) => setPCategory(e.target.value as PartnerCategory)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {PARTNER_CATEGORIES.filter((c) => c !== 'Todos').map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Distância
                  </label>
                  <input
                    value={pDist}
                    onChange={(e) => setPDist(e.target.value)}
                    placeholder="250 m"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Benefício oferecido
                </label>
                <input
                  required
                  value={pBenefit}
                  onChange={(e) => setPBenefit(e.target.value)}
                  placeholder="Ex.: 15% de desconto no almoço executivo"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Código do cupom
                  </label>
                  <input
                    required
                    value={pCoupon}
                    onChange={(e) => setPCoupon(e.target.value.toUpperCase())}
                    placeholder="CORUJA15"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Público elegível
                  </label>
                  <select
                    value={pMinReq}
                    onChange={(e) =>
                      setPMinReq(e.target.value as PartnerOffer['minRequirement'])
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Todos os clientes">Todos os clientes</option>
                    <option value="Membros 3+ selos">Membros 3+ selos</option>
                    <option value="Assinantes">Assinantes</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Descrição curta
                </label>
                <textarea
                  rows={2}
                  value={pDesc}
                  onChange={(e) => setPDesc(e.target.value)}
                  placeholder="Como resgatar e condições..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPartnerModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-500 rounded-lg cursor-pointer"
                >
                  Salvar parceiro
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
