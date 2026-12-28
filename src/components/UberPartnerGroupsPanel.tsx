import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Gift,
  Handshake,
  MessageCircle,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { ProximityConfig, UberPartnerGroup } from '../types/lavajato';
import { buildWhatsAppUrl, formatCurrencyBRL } from '../utils/geo';
import type { ScreenThemePalette } from '../utils/plans';

export type UberGroupDraft = Omit<
  UberPartnerGroup,
  'id' | 'groupWashesCount' | 'leaderFreeWashesAvailable' | 'createdAt'
>;

interface UberPartnerGroupsPanelProps {
  groups: UberPartnerGroup[];
  proximityConfig: ProximityConfig;
  themePalette: ScreenThemePalette;
  onCreateGroup: (draft: UberGroupDraft) => void;
  onUpdateGroup: (id: string, patch: Partial<UberPartnerGroup>) => void;
  onDeleteGroup: (id: string) => void;
  onRecordGroupWash: (id: string) => void;
  onRedeemLeaderFreeWash: (id: string) => void;
}

interface ProposalPreset {
  id: string;
  title: string;
  subtitle: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  washesTargetForLeaderFree: number;
  leaderCommissionPerWash: number;
  perks: string[];
  leaderPerks: string;
  badgeClass: string;
}

const PROPOSAL_PRESETS: ProposalPreset[] = [
  {
    id: 'giro-rapido',
    title: 'Giro Rápido',
    subtitle: 'Ideal para grupos menores e novos contatos',
    discountType: 'percent',
    discountValue: 10,
    washesTargetForLeaderFree: 10,
    leaderCommissionPerWash: 0,
    perks: ['Fila rápida', 'Pretinho e aroma'],
    leaderPerks: '1 lavagem completa grátis a cada 10 carros do grupo.',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  {
    id: 'grupo-grande',
    title: 'Grupo Grande (+80)',
    subtitle: 'Melhor equilíbrio entre desconto e comissão',
    discountType: 'fixed',
    discountValue: 5,
    washesTargetForLeaderFree: 8,
    leaderCommissionPerWash: 2,
    perks: ['Fila rápida', 'Pretinho e aroma', 'Água e café grátis'],
    leaderPerks:
      '1 lavagem grátis a cada 8 carros do grupo + R$ 2,00 de comissão por lavagem.',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    id: 'vip-fechado',
    title: 'VIP Fechado',
    subtitle: 'Para grupos muito ativos e troca de turno',
    discountType: 'percent',
    discountValue: 15,
    washesTargetForLeaderFree: 10,
    leaderCommissionPerWash: 3,
    perks: ['Fila rápida', 'Água e café grátis', 'Horário troca de turno'],
    leaderPerks:
      '1 lavagem VIP grátis a cada 10 carros + R$ 3,00 por lavagem e atendimento prioritário.',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
];

const PERK_SUGGESTIONS = [
  'Fila rápida',
  'Pretinho e aroma',
  'Água e café grátis',
  'Horário troca de turno',
  'Aspiração rápida inclusa',
  '10ª lavagem grátis no cartão',
];

function formatDiscountLabel(type: 'percent' | 'fixed', value: number): string {
  if (type === 'percent') return `${value}% OFF`;
  return `${formatCurrencyBRL(value)} OFF`;
}

function buildCouponFromName(name: string): string {
  const clean = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 8);
  return clean ? `${clean}VIP` : 'UBER-VIP';
}

function parseDecimalBR(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(/R\$/gi, '');
  if (!cleaned) return NaN;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    return Number(cleaned.replace(/\./g, '').replace(',', '.'));
  }
  if (cleaned.includes(',')) {
    return Number(cleaned.replace(',', '.'));
  }
  return Number(cleaned);
}

function calcDiscountedPrice(
  base: number,
  discountType: 'percent' | 'fixed',
  discountValue: number
): number {
  const discount =
    discountType === 'percent' ? (base * discountValue) / 100 : discountValue;
  return Math.max(0, Number((base - discount).toFixed(2)));
}

export function UberPartnerGroupsPanel({
  groups,
  proximityConfig,
  themePalette,
  onCreateGroup,
  onUpdateGroup,
  onDeleteGroup,
  onRecordGroupWash,
  onRedeemLeaderFreeWash,
}: UberPartnerGroupsPanelProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<UberPartnerGroup | null>(null);
  const [groupName, setGroupName] = useState('');
  const [leaderName, setLeaderName] = useState('');
  const [leaderPhone, setLeaderPhone] = useState('');
  const [estimatedMembers, setEstimatedMembers] = useState('50');
  const [couponCode, setCouponCode] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('fixed');
  const [discountValue, setDiscountValue] = useState('5');
  const [perks, setPerks] = useState<string[]>(['Fila rápida', 'Pretinho e aroma']);
  const [customPerk, setCustomPerk] = useState('');
  const [washesTarget, setWashesTarget] = useState('10');
  const [commissionPerWash, setCommissionPerWash] = useState('0');
  const [leaderPerks, setLeaderPerks] = useState('');
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const stats = useMemo(() => {
    const activeGroups = groups.filter((g) => g.active);
    return {
      activeCount: activeGroups.length,
      totalMembers: activeGroups.reduce((sum, g) => sum + (g.estimatedMembers || 0), 0),
      totalWashes: groups.reduce((sum, g) => sum + (g.groupWashesCount || 0), 0),
      pendingFreeWashes: groups.reduce(
        (sum, g) => sum + (g.leaderFreeWashesAvailable || 0),
        0
      ),
    };
  }, [groups]);

  const filteredGroups = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) =>
        g.groupName.toLowerCase().includes(q) ||
        g.leaderName.toLowerCase().includes(q) ||
        g.couponCode.toLowerCase().includes(q)
    );
  }, [groups, searchTerm]);

  const shopName = proximityConfig.shopName || 'Coruja Lava Jato';
  const shopAddress = proximityConfig.address || 'Consulte nossa localização no WhatsApp';
  const portalUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/cliente` : '/cliente';

  const copyText = (text: string, marker: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {
        // Ignore clipboard denial in restricted contexts
      });
    }
    setCopiedId(marker);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === marker ? null : prev));
    }, 2200);
  };

  const buildLeaderProposalMessage = (group: UberPartnerGroup): string => {
    const firstLeader = group.leaderName.trim().split(/\s+/)[0] || group.leaderName;
    const discountLabel = formatDiscountLabel(group.discountType, group.discountValue);
    const perksText =
      group.perks.length > 0 ? group.perks.map((p) => `• ${p}`).join('\n') : '• Fila rápida';
    const hatchPrice = formatCurrencyBRL(
      calcDiscountedPrice(25, group.discountType, group.discountValue)
    );
    const suvPrice = formatCurrencyBRL(
      calcDiscountedPrice(40, group.discountType, group.discountValue)
    );
    const picapePrice = formatCurrencyBRL(
      calcDiscountedPrice(60, group.discountType, group.discountValue)
    );
    const commissionLine =
      group.leaderCommissionPerWash > 0
        ? ` + ${formatCurrencyBRL(group.leaderCommissionPerWash)} por lavagem indicada`
        : '';

    return [
      `Fala ${firstLeader}, tudo bem?`,
      `Aqui é do *${shopName}*. Quero fechar uma parceria exclusiva com o grupo *${group.groupName}*!`,
      '',
      `*Benefício pros motoristas do seu grupo (cupom ${group.couponCode}):*`,
      `• *${discountLabel}* na tabela Uber (Hatch ${hatchPrice} · SUV ${suvPrice} · Picape ${picapePrice})`,
      perksText,
      '',
      `*Regalia exclusiva pra você como admin do grupo:*`,
      `• ${group.leaderPerks || `1 lavagem grátis a cada ${group.washesTargetForLeaderFree} carros do grupo`}${
        commissionLine && !group.leaderPerks.includes('R$') ? commissionLine : ''
      }`,
      '',
      `É só mandar o cupom *${group.couponCode}* no grupo que eu já deixo cadastrado aqui e vou contabilizando cada carro pra você.`,
      `Endereço: ${shopAddress}`,
      `Portal do motorista: ${portalUrl}`,
      'Bora fechar?',
    ].join('\n');
  };

  const buildGroupBroadcastMessage = (group: UberPartnerGroup): string => {
    const discountLabel = formatDiscountLabel(group.discountType, group.discountValue);
    const perksText =
      group.perks.length > 0 ? group.perks.map((p) => `✅ ${p}`).join('\n') : '✅ Fila rápida';
    const hatchPrice = formatCurrencyBRL(
      calcDiscountedPrice(25, group.discountType, group.discountValue)
    );
    const suvPrice = formatCurrencyBRL(
      calcDiscountedPrice(40, group.discountType, group.discountValue)
    );
    const picapePrice = formatCurrencyBRL(
      calcDiscountedPrice(60, group.discountType, group.discountValue)
    );

    return [
      `🚗 *PARCERIA EXCLUSIVA — ${group.groupName.toUpperCase()} + ${shopName.toUpperCase()}*`,
      '',
      `Use o cupom *${group.couponCode}* e garanta *${discountLabel}* na lavagem!`,
      '',
      `*Tabela especial do grupo:*`,
      `• Hatch / Sedã: *${hatchPrice}* (tabela normal R$ 25,00)`,
      `• SUV: *${suvPrice}* (tabela normal R$ 40,00)`,
      `• Picape: *${picapePrice}* (tabela normal R$ 60,00)`,
      '',
      `*Regalias do grupo:*`,
      perksText,
      '',
      `📍 *Endereço:* ${shopAddress}`,
      `📲 *Agende ou veja seu cartão:* ${portalUrl}`,
      `É só avisar na chegada que veio pelo grupo *${group.groupName}* com o cupom *${group.couponCode}*!`,
    ].join('\n');
  };

  const openCreateModal = (preset?: ProposalPreset) => {
    setEditingGroup(null);
    setGroupName('');
    setLeaderName('');
    setLeaderPhone('');
    setEstimatedMembers(preset?.id === 'grupo-grande' ? '100' : '50');
    setCouponCode('');
    setDiscountType(preset?.discountType ?? 'fixed');
    setDiscountValue(String(preset?.discountValue ?? 5));
    setPerks(preset ? [...preset.perks] : ['Fila rápida', 'Pretinho e aroma']);
    setCustomPerk('');
    setWashesTarget(String(preset?.washesTargetForLeaderFree ?? 10));
    setCommissionPerWash(String(preset?.leaderCommissionPerWash ?? 0));
    setLeaderPerks(
      preset?.leaderPerks ??
        '1 lavagem completa grátis a cada 10 carros do grupo.'
    );
    setNotes('');
    setActive(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (group: UberPartnerGroup) => {
    setEditingGroup(group);
    setGroupName(group.groupName);
    setLeaderName(group.leaderName);
    setLeaderPhone(group.leaderPhone);
    setEstimatedMembers(String(group.estimatedMembers));
    setCouponCode(group.couponCode);
    setDiscountType(group.discountType);
    setDiscountValue(String(group.discountValue));
    setPerks([...group.perks]);
    setCustomPerk('');
    setWashesTarget(String(group.washesTargetForLeaderFree));
    setCommissionPerWash(String(group.leaderCommissionPerWash));
    setLeaderPerks(group.leaderPerks);
    setNotes(group.notes ?? '');
    setActive(group.active);
    setFormError(null);
    setModalOpen(true);
  };

  const togglePerk = (perk: string) => {
    setPerks((prev) =>
      prev.includes(perk) ? prev.filter((p) => p !== perk) : [...prev, perk]
    );
  };

  const handleAddCustomPerk = () => {
    const trimmed = customPerk.trim();
    if (!trimmed) return;
    if (!perks.includes(trimmed)) {
      setPerks((prev) => [...prev, trimmed]);
    }
    setCustomPerk('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedDiscount = parseDecimalBR(discountValue);
    const parsedMembers = Math.max(0, Math.round(Number(estimatedMembers) || 0));
    const parsedTarget = Math.max(1, Math.round(Number(washesTarget) || 10));
    const parsedCommission = commissionPerWash.trim()
      ? parseDecimalBR(commissionPerWash)
      : 0;
    const normalizedCoupon = (couponCode.trim() || buildCouponFromName(groupName))
      .toUpperCase()
      .replace(/\s+/g, '-');

    if (!groupName.trim()) {
      setFormError('Informe o nome do grupo de motoristas.');
      return;
    }
    if (!leaderName.trim() || !leaderPhone.trim()) {
      setFormError('Informe o nome e o WhatsApp do dono/admin do grupo.');
      return;
    }
    const duplicateCoupon = groups.find(
      (g) =>
        g.id !== editingGroup?.id &&
        g.couponCode.trim().toUpperCase() === normalizedCoupon
    );
    if (duplicateCoupon) {
      setFormError(
        `O cupom "${normalizedCoupon}" já está em uso pelo grupo "${duplicateCoupon.groupName}". Escolha outro cupom.`
      );
      return;
    }
    if (!Number.isFinite(parsedDiscount) || parsedDiscount < 0) {
      setFormError('Informe um valor de desconto válido.');
      return;
    }
    if (discountType === 'percent' && parsedDiscount > 100) {
      setFormError('O desconto em porcentagem deve ser de no máximo 100%.');
      return;
    }
    if (!Number.isFinite(parsedCommission) || parsedCommission < 0) {
      setFormError('Informe um valor de comissão válido.');
      return;
    }

    const draft: UberGroupDraft = {
      groupName: groupName.trim(),
      leaderName: leaderName.trim(),
      leaderPhone: leaderPhone.trim(),
      estimatedMembers: parsedMembers,
      couponCode: normalizedCoupon,
      discountType,
      discountValue: parsedDiscount,
      perks,
      leaderPerks:
        leaderPerks.trim() ||
        `1 lavagem completa grátis a cada ${parsedTarget} carros do grupo.`,
      washesTargetForLeaderFree: parsedTarget,
      leaderCommissionPerWash: parsedCommission,
      active,
      notes: notes.trim() || undefined,
    };

    if (editingGroup) {
      onUpdateGroup(editingGroup.id, draft);
    } else {
      onCreateGroup(draft);
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <article className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Grupos ativos</p>
          <p className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums mt-1">
            {stats.activeCount}
          </p>
        </article>
        <article className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Motoristas alcançados</p>
          <p className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums mt-1">
            {stats.totalMembers}
          </p>
        </article>
        <article className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Lavagens pelos grupos</p>
          <p className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tabular-nums mt-1">
            {stats.totalWashes}
          </p>
        </article>
        <article className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Grátis pendentes (líderes)</p>
          <p
            className={`font-display text-2xl sm:text-3xl font-semibold tabular-nums mt-1 ${
              stats.pendingFreeWashes > 0 ? 'text-emerald-700' : 'text-slate-900'
            }`}
          >
            {stats.pendingFreeWashes}
          </p>
        </article>
      </section>

      {/* Ready Proposal Presets */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 flex items-center gap-2">
            <Sparkles className={`w-4 h-4 ${themePalette.accentText}`} />
            Modelos prontos de proposta
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Toque em um modelo para abrir o cadastro preenchido e enviar a proposta no WhatsApp do líder.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {PROPOSAL_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => openCreateModal(preset)}
              className="text-left p-4 rounded-xl border border-slate-200 hover:border-slate-900 bg-slate-50/70 hover:bg-white transition-colors cursor-pointer flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-display text-base font-semibold text-slate-900">
                    {preset.title}
                  </p>
                  <span
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${preset.badgeClass}`}
                  >
                    {formatDiscountLabel(preset.discountType, preset.discountValue)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-1">{preset.subtitle}</p>
                <p className="text-xs text-slate-700 mt-2 leading-relaxed">
                  <strong>Líder:</strong> 1 grátis a cada {preset.washesTargetForLeaderFree}{' '}
                  carros
                  {preset.leaderCommissionPerWash > 0
                    ? ` + ${formatCurrencyBRL(preset.leaderCommissionPerWash)}/carro`
                    : ''}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Regalias: {preset.perks.join(' · ')}
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Plus className="w-3.5 h-3.5" />
                Usar este modelo
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar grupo, líder ou cupom..."
            className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-white"
          />
        </div>
        <button
          type="button"
          onClick={() => openCreateModal()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Handshake className="w-4 h-4" />
          Novo grupo parceiro
        </button>
      </div>

      {/* Group Cards */}
      {filteredGroups.length === 0 ? (
        <div className="bg-white border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-2">
          <Users className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-slate-900">
            Nenhum grupo encontrado
          </p>
          <p className="text-xs text-slate-500">
            Escolha um dos modelos prontos acima ou cadastre um novo grupo de Uber/99.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredGroups.map((group) => {
            const target = Math.max(1, group.washesTargetForLeaderFree);
            const cycleProgress = group.groupWashesCount % target;
            const progressPct = Math.min(100, Math.round((cycleProgress / target) * 100));
            const remaining = target - cycleProgress;
            const estimatedCommission =
              group.groupWashesCount * (group.leaderCommissionPerWash || 0);
            const leaderProposalUrl = buildWhatsAppUrl(
              group.leaderPhone,
              buildLeaderProposalMessage(group)
            );
            const couponCopied = copiedId === `coupon-${group.id}`;
            const broadcastCopied = copiedId === `msg-${group.id}`;
            const awaitingDelete = confirmDeleteId === group.id;

            return (
              <article
                key={group.id}
                className={`bg-white border rounded-2xl p-5 space-y-4 ${
                  group.active ? 'border-slate-200' : 'border-slate-200 opacity-75'
                }`}
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg font-semibold text-slate-900 truncate">
                        {group.groupName}
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                          group.active
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {group.active ? 'Ativo' : 'Pausado'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Líder: <strong className="text-slate-700">{group.leaderName}</strong> ·{' '}
                      <span className="font-mono">{group.leaderPhone}</span> · ~
                      {group.estimatedMembers} motoristas
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="inline-block px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-semibold">
                      {formatDiscountLabel(group.discountType, group.discountValue)}
                    </span>
                  </div>
                </div>

                {/* Coupon + Copy */}
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-500">Cupom do grupo</p>
                    <p className="font-mono text-sm font-bold text-slate-900 tracking-wide truncate">
                      {group.couponCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText(group.couponCode, `coupon-${group.id}`)}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 hover:bg-slate-100 shrink-0 cursor-pointer"
                  >
                    {couponCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copiar cupom
                      </>
                    )}
                  </button>
                </div>

                {/* Driver Perks */}
                {group.perks.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                      Regalias para os motoristas
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {group.perks.map((perk) => (
                        <span
                          key={perk}
                          className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-900 border border-sky-200 text-xs font-medium"
                        >
                          {perk}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Leader Reward & Progress */}
                <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
                        <Gift className="w-3.5 h-3.5 shrink-0" />
                        Regalia do líder
                      </p>
                      <p className="text-xs text-emerald-800 mt-0.5 leading-snug">
                        {group.leaderPerks}
                      </p>
                    </div>
                    {group.leaderFreeWashesAvailable > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0">
                        {group.leaderFreeWashesAvailable} grátis!
                      </span>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] font-medium text-emerald-900 mb-1 tabular-nums">
                      <span>
                        Ciclo atual: {cycleProgress}/{target} lavagens
                      </span>
                      <span>
                        Faltam {remaining} p/ próxima grátis
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-emerald-200/80 overflow-hidden">
                      <div
                        className="h-full bg-emerald-700 rounded-full transition-all"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900 tabular-nums">
                    <span>
                      Total: <strong>{group.groupWashesCount}</strong> lavagens
                    </span>
                    {group.leaderCommissionPerWash > 0 && (
                      <span>
                        Comissão acumulada:{' '}
                        <strong>{formatCurrencyBRL(estimatedCommission)}</strong> (
                        {formatCurrencyBRL(group.leaderCommissionPerWash)}/carro)
                      </span>
                    )}
                  </div>
                </div>

                {group.notes && (
                  <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    {group.notes}
                  </p>
                )}

                {/* Primary Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onRecordGroupWash(group.id)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    +1 Lavagem
                  </button>

                  {group.leaderFreeWashesAvailable > 0 && (
                    <button
                      type="button"
                      onClick={() => onRedeemLeaderFreeWash(group.id)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer"
                    >
                      <Gift className="w-3.5 h-3.5" />
                      Resgatar grátis
                    </button>
                  )}

                  <a
                    href={leaderProposalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-semibold hover:bg-emerald-100"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Proposta p/ Líder
                  </a>

                  <button
                    type="button"
                    onClick={() =>
                      copyText(buildGroupBroadcastMessage(group), `msg-${group.id}`)
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-3 min-h-[40px] rounded-lg border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    {broadcastCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Mensagem copiada!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copiar msg p/ Grupo
                      </>
                    )}
                  </button>
                </div>

                {/* Secondary Manage Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditModal(group)}
                      className="inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateGroup(group.id, { active: !group.active })
                      }
                      className="inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      {group.active ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          Pausar
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          Ativar
                        </>
                      )}
                    </button>
                  </div>

                  {awaitingDelete ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteGroup(group.id);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2.5 min-h-[36px] rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer"
                      >
                        Confirmar exclusão
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 min-h-[36px] rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(group.id)}
                      className="inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-lg text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Excluir
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <p className="text-[11px] text-slate-500 text-center">
        Os grupos pré-cadastrados servem como exemplo — você pode editá-los ou excluí-los quando fechar suas parcerias reais.
      </p>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-auto max-h-[90vh] flex flex-col"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                {editingGroup ? 'Editar grupo parceiro' : 'Novo grupo de Uber parceiro'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome do grupo *
                </label>
                <input
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Ex.: Uber Centro VIP"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nome do dono/admin *
                  </label>
                  <input
                    value={leaderName}
                    onChange={(e) => setLeaderName(e.target.value)}
                    placeholder="Ex.: Marcos"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    WhatsApp do líder *
                  </label>
                  <input
                    value={leaderPhone}
                    onChange={(e) => setLeaderPhone(e.target.value)}
                    placeholder="(11) 99999-9999"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cupom do grupo
                  </label>
                  <input
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                    placeholder="Ex.: UBER-VIP"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Motoristas no grupo (estimado)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={estimatedMembers}
                    onChange={(e) => setEstimatedMembers(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tipo de desconto
                  </label>
                  <select
                    value={discountType}
                    onChange={(e) =>
                      setDiscountType(e.target.value as 'percent' | 'fixed')
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="fixed">Valor fixo (R$)</option>
                    <option value="percent">Porcentagem (%)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Valor do desconto *
                  </label>
                  <input
                    value={discountValue}
                    onChange={(e) => setDiscountValue(e.target.value)}
                    placeholder={discountType === 'percent' ? '10' : '5'}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>

              {/* Driver Perks */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Regalias para os motoristas
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PERK_SUGGESTIONS.map((perk) => {
                    const selected = perks.includes(perk);
                    return (
                      <button
                        key={perk}
                        type="button"
                        onClick={() => togglePerk(perk)}
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                          selected
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {selected ? '✓ ' : '+ '}
                        {perk}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2">
                  <input
                    value={customPerk}
                    onChange={(e) => setCustomPerk(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomPerk();
                      }
                    }}
                    placeholder="Adicionar outra regalia..."
                    className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomPerk}
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 hover:bg-slate-50 cursor-pointer"
                  >
                    Adicionar
                  </button>
                </div>
                {perks.some((p) => !PERK_SUGGESTIONS.includes(p)) && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {perks
                      .filter((p) => !PERK_SUGGESTIONS.includes(p))
                      .map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => togglePerk(p)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs cursor-pointer"
                        >
                          {p}
                          <X className="w-3 h-3" />
                        </button>
                      ))}
                  </div>
                )}
              </div>

              {/* Leader Perks */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Meta de carros p/ grátis do líder
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={washesTarget}
                    onChange={(e) => setWashesTarget(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Comissão por lavagem (R$)
                  </label>
                  <input
                    value={commissionPerWash}
                    onChange={(e) => setCommissionPerWash(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Resumo das regalias exclusivas do líder
                </label>
                <textarea
                  rows={2}
                  value={leaderPerks}
                  onChange={(e) => setLeaderPerks(e.target.value)}
                  placeholder="Ex.: 1 lavagem grátis a cada 10 carros do grupo + prioridade no box."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Observações internas (opcional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex.: melhor horário pra mandar promo no grupo é quinta às 18h."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Parceria ativa (cupom aparece no Atendimento Uber)
              </label>

              {formError && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {formError}
                </p>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 min-h-[40px] rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 min-h-[40px] rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
              >
                {editingGroup ? 'Salvar alterações' : 'Cadastrar grupo'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
