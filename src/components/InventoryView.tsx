import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  ClipboardCheck,
  Download,
  History,
  Package,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type {
  InventoryCategory,
  InventoryItem,
  InventoryMovement,
  InventoryMovementType,
  InventoryUnit,
} from '../types/lavajato';
import { formatCurrencyBRL, formatDateTimeBR, formatTodayISO } from '../utils/geo';
import type { ScreenThemePalette } from '../utils/plans';

const INVENTORY_CATEGORIES: InventoryCategory[] = [
  'Shampoos & Químicos',
  'Ceras & Proteção',
  'Pneus & Plásticos',
  'Panos & Microfibra',
  'Equipamentos & EPI',
  'Outros',
];

const INVENTORY_UNITS: Array<{ value: InventoryUnit; label: string }> = [
  { value: 'un', label: 'Unidade (un)' },
  { value: 'L', label: 'Litro (L)' },
  { value: 'mL', label: 'Mililitro (mL)' },
  { value: 'kg', label: 'Quilo (kg)' },
  { value: 'g', label: 'Grama (g)' },
  { value: 'pct', label: 'Pacote / Caixa (pct)' },
  { value: 'gl', label: 'Galão (gl)' },
];

function parseDecimalBR(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return NaN;
  if (cleaned.includes(',')) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.');
    return /^\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : NaN;
  }
  return /^\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : NaN;
}

function formatQty(value: number, unit: InventoryUnit): string {
  const rounded = Number.isInteger(value) ? String(value) : value.toFixed(2).replace('.', ',');
  return `${rounded} ${unit}`;
}

function roundQty(value: number): number {
  return Math.round(value * 100) / 100;
}

function getStockStatus(item: InventoryItem): 'zerado' | 'baixo' | 'ok' {
  if (item.quantity <= 0) return 'zerado';
  if (item.quantity <= item.minQuantity) return 'baixo';
  return 'ok';
}

interface InventoryViewProps {
  items: InventoryItem[];
  movements: InventoryMovement[];
  themePalette: ScreenThemePalette;
  onCreateItem: (item: Omit<InventoryItem, 'id' | 'updatedAt'>) => void;
  onUpdateItem: (id: string, patch: Partial<InventoryItem>) => void;
  onDeleteItem: (id: string) => void;
  onRegisterMovement: (input: {
    itemId: string;
    type: InventoryMovementType;
    quantity: number;
    unitCost?: number;
    reason?: string;
    recordInFinance?: boolean;
  }) => void;
  onApplyBalance: (
    counts: Array<{ itemId: string; countedQuantity: number; reason?: string }>,
    generalReason?: string
  ) => void;
}

export function InventoryView({
  items,
  movements,
  themePalette,
  onCreateItem,
  onUpdateItem,
  onDeleteItem,
  onRegisterMovement,
  onApplyBalance,
}: InventoryViewProps) {
  const [subTab, setSubTab] = useState<'materiais' | 'balanco' | 'historico'>('materiais');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | 'baixo' | 'zerado'>('todos');
  const [categoryFilter, setCategoryFilter] = useState<'Todas' | InventoryCategory>('Todas');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Create/Edit item modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<InventoryCategory>('Shampoos & Químicos');
  const [unit, setUnit] = useState<InventoryUnit>('L');
  const [quantity, setQuantity] = useState('0');
  const [minQuantity, setMinQuantity] = useState('2');
  const [unitCost, setUnitCost] = useState('');
  const [supplier, setSupplier] = useState('');
  const [notes, setNotes] = useState('');
  const [itemFormError, setItemFormError] = useState<string | null>(null);

  // Quick movement modal (Entrada / Saída / Ajuste)
  const [movModalItem, setMovModalItem] = useState<InventoryItem | null>(null);
  const [movType, setMovType] = useState<InventoryMovementType>('entrada');
  const [movQty, setMovQty] = useState('');
  const [movCost, setMovCost] = useState('');
  const [movReason, setMovReason] = useState('');
  const [movRecordInFinance, setMovRecordInFinance] = useState(true);
  const [movError, setMovError] = useState<string | null>(null);

  // Stock-take (Balanço rápido) state
  const [countedDraft, setCountedDraft] = useState<Record<string, string>>({});
  const [balanceNote, setBalanceNote] = useState('');
  const [balanceFeedback, setBalanceFeedback] = useState<string | null>(null);

  const metrics = useMemo(() => {
    let lowCount = 0;
    let zeroCount = 0;
    let totalValue = 0;
    for (const item of items) {
      const status = getStockStatus(item);
      if (status === 'zerado') zeroCount += 1;
      else if (status === 'baixo') lowCount += 1;
      totalValue += Math.max(0, item.quantity) * Math.max(0, item.unitCost);
    }
    const cutoff = Date.now() - 1000 * 60 * 60 * 24 * 30;
    let entries30 = 0;
    let outs30 = 0;
    for (const mov of movements) {
      if (new Date(mov.createdAt).getTime() >= cutoff) {
        if (mov.type === 'entrada') entries30 += 1;
        else if (mov.type === 'saida') outs30 += 1;
      }
    }
    return {
      totalItems: items.length,
      alertCount: lowCount + zeroCount,
      lowCount,
      zeroCount,
      totalValue,
      entries30,
      outs30,
    };
  }, [items, movements]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((item) => {
        const st = getStockStatus(item);
        if (statusFilter === 'zerado' && st !== 'zerado') return false;
        if (statusFilter === 'baixo' && st === 'ok') return false;
        if (categoryFilter !== 'Todas' && item.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          (item.supplier ?? '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const rank = (it: InventoryItem) => {
          const s = getStockStatus(it);
          return s === 'zerado' ? 0 : s === 'baixo' ? 1 : 2;
        };
        const rDiff = rank(a) - rank(b);
        if (rDiff !== 0) return rDiff;
        return a.name.localeCompare(b.name, 'pt-BR');
      });
  }, [items, search, statusFilter, categoryFilter]);

  const balanceChanges = useMemo(() => {
    const list: Array<{
      item: InventoryItem;
      counted: number;
      diff: number;
      impactValue: number;
    }> = [];
    for (const item of items) {
      const raw = countedDraft[item.id];
      if (raw === undefined || raw.trim() === '') continue;
      const parsed = parseDecimalBR(raw);
      if (!Number.isFinite(parsed) || parsed < 0) continue;
      const counted = roundQty(parsed);
      const diff = roundQty(counted - item.quantity);
      if (diff !== 0) {
        list.push({
          item,
          counted,
          diff,
          impactValue: diff * item.unitCost,
        });
      }
    }
    return list;
  }, [items, countedDraft]);

  const openCreateModal = () => {
    setEditingItemId(null);
    setName('');
    setCategory('Shampoos & Químicos');
    setUnit('L');
    setQuantity('0');
    setMinQuantity('2');
    setUnitCost('');
    setSupplier('');
    setNotes('');
    setItemFormError(null);
    setItemModalOpen(true);
  };

  const openEditModal = (item: InventoryItem) => {
    setEditingItemId(item.id);
    setName(item.name);
    setCategory(item.category);
    setUnit(item.unit);
    setQuantity(String(item.quantity).replace('.', ','));
    setMinQuantity(String(item.minQuantity).replace('.', ','));
    setUnitCost(item.unitCost > 0 ? item.unitCost.toFixed(2).replace('.', ',') : '');
    setSupplier(item.supplier ?? '');
    setNotes(item.notes ?? '');
    setItemFormError(null);
    setItemModalOpen(true);
  };

  const handleSubmitItem = (e: React.FormEvent) => {
    e.preventDefault();
    setItemFormError(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setItemFormError('Informe o nome do material.');
      return;
    }
    const qty = parseDecimalBR(quantity);
    if (!Number.isFinite(qty) || qty < 0) {
      setItemFormError('Informe uma quantidade válida (0 ou maior).');
      return;
    }
    const minQty = parseDecimalBR(minQuantity);
    if (!Number.isFinite(minQty) || minQty < 0) {
      setItemFormError('Informe um estoque mínimo válido (0 ou maior).');
      return;
    }
    const cost = unitCost.trim() ? parseDecimalBR(unitCost) : 0;
    if (!Number.isFinite(cost) || cost < 0) {
      setItemFormError('Informe um custo unitário válido (ex.: 22,90).');
      return;
    }

    const payload = {
      name: trimmedName,
      category,
      unit,
      quantity: roundQty(qty),
      minQuantity: roundQty(minQty),
      unitCost: Number(cost.toFixed(2)),
      supplier: supplier.trim() || undefined,
      notes: notes.trim() || undefined,
    };

    if (editingItemId) {
      onUpdateItem(editingItemId, payload);
    } else {
      onCreateItem(payload);
    }
    setItemModalOpen(false);
    setEditingItemId(null);
  };

  const openMovementModal = (item: InventoryItem, type: InventoryMovementType) => {
    setMovModalItem(item);
    setMovType(type);
    setMovQty(type === 'ajuste' ? String(item.quantity).replace('.', ',') : '');
    setMovCost(item.unitCost > 0 ? item.unitCost.toFixed(2).replace('.', ',') : '');
    setMovReason('');
    setMovRecordInFinance(type === 'entrada');
    setMovError(null);
  };

  const handleSubmitMovement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!movModalItem) return;
    setMovError(null);
    const parsedQty = parseDecimalBR(movQty);
    if (movType === 'ajuste') {
      if (!Number.isFinite(parsedQty) || parsedQty < 0) {
        setMovError('Informe a nova quantidade contada (0 ou maior).');
        return;
      }
    } else if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setMovError('Informe uma quantidade maior que zero.');
      return;
    }

    const parsedCost = movCost.trim() ? parseDecimalBR(movCost) : movModalItem.unitCost;
    if (movType === 'entrada' && (!Number.isFinite(parsedCost) || parsedCost < 0)) {
      setMovError('Informe um custo unitário válido.');
      return;
    }

    onRegisterMovement({
      itemId: movModalItem.id,
      type: movType,
      quantity: roundQty(parsedQty),
      unitCost: movType === 'entrada' ? Number(parsedCost.toFixed(2)) : undefined,
      reason: movReason.trim() || undefined,
      recordInFinance: movType === 'entrada' && movRecordInFinance,
    });
    setMovModalItem(null);
  };

  const handleApplyBalanceClick = () => {
    if (balanceChanges.length === 0) return;
    onApplyBalance(
      balanceChanges.map((c) => ({
        itemId: c.item.id,
        countedQuantity: c.counted,
      })),
      balanceNote.trim() || `Balanço de materiais (${formatTodayISO()})`
    );
    setCountedDraft({});
    setBalanceNote('');
    setBalanceFeedback(
      `Balanço aplicado! ${balanceChanges.length} material(is) atualizado(s) com registro no histórico.`
    );
    window.setTimeout(() => setBalanceFeedback(null), 5000);
  };

  const handleExportCsv = () => {
    const safeCell = (raw: string) => {
      const trimmed = raw.replace(/\r?\n/g, ' ');
      const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
      return `"${neutralized.replace(/"/g, '""')}"`;
    };
    const header = [
      'Material',
      'Categoria',
      'Saldo',
      'Unidade',
      'Mínimo',
      'Status',
      'Custo Unitário (R$)',
      'Valor Total (R$)',
      'Fornecedor',
    ];
    const rows = items.map((item) => {
      const st = getStockStatus(item);
      const total = Math.max(0, item.quantity) * Math.max(0, item.unitCost);
      return [
        safeCell(item.name),
        safeCell(item.category),
        String(item.quantity).replace('.', ','),
        item.unit,
        String(item.minQuantity).replace('.', ','),
        st === 'zerado' ? 'Zerado' : st === 'baixo' ? 'Baixo' : 'OK',
        item.unitCost.toFixed(2).replace('.', ','),
        total.toFixed(2).replace('.', ','),
        safeCell(item.supplier ?? ''),
      ];
    });
    const csv = [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `estoque-coruja-${formatTodayISO()}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Package className="w-7 h-7 text-slate-800" />
            Estoque & Balanço de Materiais
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Controle produtos químicos, ceras, panos, alertas de reposição e balanço rápido.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[48px] sm:min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold inline-flex items-center gap-2 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Exportar CSV
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className={`min-h-[52px] sm:min-h-[42px] flex-1 sm:flex-none px-5 py-2.5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer ${themePalette.primaryBtn}`}
          >
            <Plus className="w-5 h-5" />
            Novo Material
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Materiais cadastrados</p>
          <p className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {metrics.totalItems}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Produtos e insumos ativos</p>
        </div>

        <div
          className={`border rounded-xl p-4 sm:p-5 ${
            metrics.alertCount > 0
              ? 'bg-rose-50/70 border-rose-200'
              : 'bg-white border-slate-200/90'
          }`}
        >
          <p className="text-xs font-medium text-slate-600 flex items-center gap-1">
            {metrics.alertCount > 0 && <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />}
            Reposição necessária
          </p>
          <p
            className={`font-display text-2xl font-bold tabular-nums mt-1 ${
              metrics.alertCount > 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {metrics.alertCount}
          </p>
          <p className="text-[11px] text-slate-600 mt-1">
            {metrics.zeroCount} zerado(s) · {metrics.lowCount} baixo(s)
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Valor em estoque</p>
          <p className="font-display text-xl sm:text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {formatCurrencyBRL(metrics.totalValue)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Baseado no custo unitário</p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-slate-500">Movimentos (30 dias)</p>
          <p className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
            {metrics.entries30 + metrics.outs30}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {metrics.entries30} entrada(s) · {metrics.outs30} saída(s)
          </p>
        </div>
      </section>

      {/* Sub-Tabs */}
      <div className="flex items-center gap-1.5 p-1.5 bg-slate-200/70 rounded-xl overflow-x-auto w-full sm:w-fit max-w-full">
        <button
          type="button"
          onClick={() => setSubTab('materiais')}
          className={`min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            subTab === 'materiais'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-700 hover:text-slate-900'
          }`}
        >
          <Package className="w-4 h-4" />
          Materiais ({items.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('balanco')}
          className={`min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            subTab === 'balanco'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-700 hover:text-slate-900'
          }`}
        >
          <ClipboardCheck className="w-4 h-4" />
          Fazer Balanço
          {balanceChanges.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold">
              {balanceChanges.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setSubTab('historico')}
          className={`min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            subTab === 'historico'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-700 hover:text-slate-900'
          }`}
        >
          <History className="w-4 h-4" />
          Histórico ({movements.length})
        </button>
      </div>

      {/* Tab 1: Materiais */}
      {subTab === 'materiais' && (
        <section className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar material, categoria ou fornecedor..."
                className="w-full min-h-[46px] sm:min-h-[40px] pl-10 pr-4 py-2 text-sm border border-slate-200 rounded-xl"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'Todas' | InventoryCategory)}
              className="min-h-[46px] sm:min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
            >
              <option value="Todas">Todas as categorias</option>
              {INVENTORY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 overflow-x-auto">
              {(
                [
                  { id: 'todos', label: 'Todos' },
                  { id: 'baixo', label: `Baixo (${metrics.alertCount})` },
                  { id: 'zerado', label: `Zerado (${metrics.zeroCount})` },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  className={`min-h-[46px] sm:min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === opt.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-900">Nenhum material encontrado</p>
              <p className="text-xs text-slate-500">
                Ajuste os filtros ou cadastre um novo item no botão Novo Material.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
              {filteredItems.map((item) => {
                const st = getStockStatus(item);
                const totalItemVal = Math.max(0, item.quantity) * Math.max(0, item.unitCost);
                return (
                  <div
                    key={item.id}
                    className={`bg-white border rounded-2xl p-4 sm:p-5 space-y-3.5 ${
                      st === 'zerado'
                        ? 'border-rose-300'
                        : st === 'baixo'
                          ? 'border-amber-300'
                          : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold text-slate-900 truncate">
                            {item.name}
                          </h3>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              st === 'zerado'
                                ? 'bg-rose-100 text-rose-800'
                                : st === 'baixo'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {st === 'zerado' ? 'Zerado' : st === 'baixo' ? 'Estoque baixo' : 'OK'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {item.category}
                          {item.supplier ? ` · ${item.supplier}` : ''}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <p
                          className={`font-display text-xl font-bold tabular-nums ${
                            st === 'zerado'
                              ? 'text-rose-700'
                              : st === 'baixo'
                                ? 'text-amber-700'
                                : 'text-slate-900'
                          }`}
                        >
                          {formatQty(item.quantity, item.unit)}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">
                          Mín: {formatQty(item.minQuantity, item.unit)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-2 border-t border-slate-100">
                      <span>
                        Custo unit.:{' '}
                        <strong className="text-slate-900 tabular-nums">
                          {formatCurrencyBRL(item.unitCost)}
                        </strong>
                      </span>
                      <span>
                        Total:{' '}
                        <strong className="text-slate-900 tabular-nums">
                          {formatCurrencyBRL(totalItemVal)}
                        </strong>
                      </span>
                    </div>

                    {item.notes && (
                      <p className="text-xs text-slate-500 bg-slate-50 rounded-lg px-3 py-2">
                        {item.notes}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openMovementModal(item, 'entrada')}
                        className="min-h-[42px] sm:min-h-[36px] flex-1 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-emerald-100 cursor-pointer"
                      >
                        <ArrowUpCircle className="w-4 h-4" />
                        Entrada
                      </button>
                      <button
                        type="button"
                        onClick={() => openMovementModal(item, 'saida')}
                        className="min-h-[42px] sm:min-h-[36px] flex-1 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-amber-100 cursor-pointer"
                      >
                        <ArrowDownCircle className="w-4 h-4" />
                        Saída
                      </button>
                      <button
                        type="button"
                        onClick={() => openMovementModal(item, 'ajuste')}
                        className="min-h-[42px] sm:min-h-[36px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1 hover:bg-slate-50 cursor-pointer"
                        title="Ajustar saldo"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        Ajustar
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        aria-label={`Editar ${item.name}`}
                        className="min-h-[42px] sm:min-h-[36px] w-[42px] sm:w-[36px] rounded-xl border border-slate-200 bg-white text-slate-600 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      {confirmDeleteId === item.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteItem(item.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[42px] sm:min-h-[36px] px-3 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
                        >
                          Confirmar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          aria-label={`Excluir ${item.name}`}
                          className="min-h-[42px] sm:min-h-[36px] w-[42px] sm:w-[36px] rounded-xl border border-slate-200 bg-white text-rose-600 flex items-center justify-center hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Tab 2: Balanço Rápido (Inventário físico) */}
      {subTab === 'balanco' && (
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 space-y-2">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Balanço Rápido de Materiais
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Conte o que tem fisicamente na prateleira e preencha apenas os itens que quiser
              conferir. O sistema mostra a diferença e registra automaticamente no histórico.
            </p>
            {balanceFeedback && (
              <div className="mt-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                {balanceFeedback}
              </div>
            )}
          </div>

          <div className="divide-y divide-slate-100">
            {items.map((item) => {
              const rawVal = countedDraft[item.id] ?? '';
              const parsed = rawVal.trim() !== '' ? parseDecimalBR(rawVal) : NaN;
              const hasValid = Number.isFinite(parsed) && parsed >= 0;
              const diff = hasValid ? roundQty(parsed - item.quantity) : null;
              return (
                <div
                  key={item.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{item.name}</p>
                    <p className="text-xs text-slate-500">
                      {item.category} · Saldo no sistema:{' '}
                      <strong className="text-slate-800 tabular-nums">
                        {formatQty(item.quantity, item.unit)}
                      </strong>
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <label className="flex items-center gap-2">
                      <span className="text-xs font-medium text-slate-600">Contado ({item.unit}):</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={rawVal}
                        onChange={(e) =>
                          setCountedDraft((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        placeholder={String(item.quantity).replace('.', ',')}
                        className="w-28 min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono tabular-nums text-right"
                      />
                    </label>
                    <div className="w-24 text-right text-xs font-bold tabular-nums">
                      {diff === null ? (
                        <span className="text-slate-400">—</span>
                      ) : diff === 0 ? (
                        <span className="text-emerald-700">Bateu ✓</span>
                      ) : diff > 0 ? (
                        <span className="text-sky-700">+{formatQty(diff, item.unit)}</span>
                      ) : (
                        <span className="text-rose-700">{formatQty(diff, item.unit)}</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-5 bg-slate-50 border-t border-slate-200 space-y-3">
            <input
              type="text"
              value={balanceNote}
              onChange={(e) => setBalanceNote(e.target.value)}
              placeholder="Observação do balanço (opcional, ex.: Conferência semanal)"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
            />
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-slate-600">
                {balanceChanges.length === 0
                  ? 'Nenhuma diferença digitada até agora.'
                  : `${balanceChanges.length} item(ns) com diferença · Impacto estimado: ${formatCurrencyBRL(
                      balanceChanges.reduce((acc, c) => acc + c.impactValue, 0)
                    )}`}
              </p>
              <div className="flex items-center gap-2">
                {Object.keys(countedDraft).length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCountedDraft({})}
                    className="min-h-[46px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
                <button
                  type="button"
                  disabled={balanceChanges.length === 0}
                  onClick={handleApplyBalanceClick}
                  className={`min-h-[46px] px-5 py-2.5 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 ${themePalette.primaryBtn}`}
                >
                  <ClipboardCheck className="w-4 h-4" />
                  Aplicar Balanço
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Tab 3: Histórico */}
      {subTab === 'historico' && (
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Histórico de Movimentações
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Todas as entradas, saídas e ajustes de balanço registrados.
            </p>
          </div>
          {movements.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Nenhuma movimentação registrada ainda.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {movements.map((mov) => (
                <div
                  key={mov.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                          mov.type === 'entrada'
                            ? 'bg-emerald-100 text-emerald-800'
                            : mov.type === 'saida'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-sky-100 text-sky-800'
                        }`}
                      >
                        {mov.type === 'entrada'
                          ? 'Entrada'
                          : mov.type === 'saida'
                            ? 'Saída'
                            : 'Balanço'}
                      </span>
                      <p className="text-sm font-bold text-slate-900 truncate">{mov.itemName}</p>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {formatDateTimeBR(mov.createdAt)}
                      {mov.reason ? ` · ${mov.reason}` : ''}
                    </p>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <p className="text-sm font-bold font-mono tabular-nums text-slate-900">
                      {mov.type === 'entrada'
                        ? `+${String(mov.quantity).replace('.', ',')}`
                        : mov.type === 'saida'
                          ? `-${String(mov.quantity).replace('.', ',')}`
                          : `${mov.quantity >= 0 ? '+' : ''}${String(mov.quantity).replace('.', ',')}`}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {String(mov.previousQuantity).replace('.', ',')} →{' '}
                      {String(mov.newQuantity).replace('.', ',')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Create / Edit Material Modal */}
      {itemModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editingItemId ? 'Editar Material' : 'Novo Material'}
              </h2>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                aria-label="Fechar"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitItem} className="p-5 space-y-4 overflow-y-auto">
              <label className="block">
                <span className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome do material *
                </span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex.: Shampoo Neutro 5L"
                  className="w-full min-h-[46px] px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="block text-xs font-semibold text-slate-700 mb-1">Categoria</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as InventoryCategory)}
                    className="w-full min-h-[46px] px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                  >
                    {INVENTORY_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-semibold text-slate-700 mb-1">Unidade</span>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as InventoryUnit)}
                    className="w-full min-h-[46px] px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
                  >
                    {INVENTORY_UNITS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block">
                  <span className="block text-xs font-semibold text-slate-700 mb-1">
                    Saldo atual
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[46px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-xl"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-slate-700 mb-1">
                    Estoque mínimo
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={minQuantity}
                    onChange={(e) => setMinQuantity(e.target.value)}
                    placeholder="2"
                    className="w-full min-h-[46px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-xl"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-semibold text-slate-700 mb-1">
                    Custo unit. (R$)
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    placeholder="0,00"
                    className="w-full min-h-[46px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-xl"
                  />
                </label>
              </div>

              <label className="block">
                <span className="block text-xs font-semibold text-slate-700 mb-1">
                  Fornecedor (opcional)
                </span>
                <input
                  type="text"
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  placeholder="Ex.: Distribuidora Auto Brilho"
                  className="w-full min-h-[46px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </label>

              <label className="block">
                <span className="block text-xs font-semibold text-slate-700 mb-1">
                  Observações (opcional)
                </span>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Diluição, marca preferida ou local onde fica guardado..."
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl resize-none"
                />
              </label>

              {itemFormError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700"
                >
                  {itemFormError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setItemModalOpen(false)}
                  className="min-h-[46px] px-4 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={`min-h-[46px] px-5 py-2 rounded-xl text-sm font-bold cursor-pointer ${themePalette.primaryBtn}`}
                >
                  {editingItemId ? 'Salvar alterações' : 'Cadastrar Material'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Movement Modal (Entrada / Saída / Ajuste) */}
      {movModalItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  {movType === 'entrada'
                    ? 'Registrar Entrada'
                    : movType === 'saida'
                      ? 'Registrar Saída (Uso)'
                      : 'Ajustar Saldo'}
                </h2>
                <p className="text-xs text-slate-500">
                  {movModalItem.name} · Saldo atual: {formatQty(movModalItem.quantity, movModalItem.unit)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMovModalItem(null)}
                aria-label="Fechar"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitMovement} className="p-5 space-y-4">
              <label className="block">
                <span className="block text-xs font-semibold text-slate-700 mb-1">
                  {movType === 'ajuste'
                    ? `Nova quantidade real (${movModalItem.unit})`
                    : `Quantidade (${movModalItem.unit})`}
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  autoFocus
                  value={movQty}
                  onChange={(e) => setMovQty(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[50px] px-4 py-2.5 text-base font-mono border border-slate-300 rounded-xl"
                />
              </label>

              {movType === 'entrada' && (
                <>
                  <label className="block">
                    <span className="block text-xs font-semibold text-slate-700 mb-1">
                      Custo unitário desta compra (R$)
                    </span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={movCost}
                      onChange={(e) => setMovCost(e.target.value)}
                      placeholder="0,00"
                      className="w-full min-h-[46px] px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-xl"
                    />
                  </label>

                  <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={movRecordInFinance}
                      onChange={(e) => setMovRecordInFinance(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-emerald-700"
                    />
                    <span className="text-xs text-emerald-900 leading-relaxed">
                      Lançar esta compra automaticamente no <strong>Caixa</strong> como despesa
                      (Produto / Insumo).
                    </span>
                  </label>
                </>
              )}

              <label className="block">
                <span className="block text-xs font-semibold text-slate-700 mb-1">
                  Motivo / Observação (opcional)
                </span>
                <input
                  type="text"
                  value={movReason}
                  onChange={(e) => setMovReason(e.target.value)}
                  placeholder={
                    movType === 'entrada'
                      ? 'Ex.: Compra na distribuidora'
                      : movType === 'saida'
                        ? 'Ex.: Uso nas lavagens do dia'
                        : 'Ex.: Conferência física da prateleira'
                  }
                  className="w-full min-h-[46px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl"
                />
              </label>

              {movError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700"
                >
                  {movError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMovModalItem(null)}
                  className="min-h-[46px] px-4 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className={`min-h-[46px] px-5 py-2 rounded-xl text-sm font-bold cursor-pointer ${themePalette.primaryBtn}`}
                >
                  Confirmar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
