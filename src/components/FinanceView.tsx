import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  Plus,
  Receipt,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type {
  Customer,
  FinancialEntry,
  FinancialEntryCategory,
  FinancialEntryStatus,
  FinancialEntryType,
  FinancialPaymentMethod,
  FinancialSettings,
  PaymentMethod,
  PixKeyType,
  ServiceReceipt,
  SubscriptionPlan,
} from '../types/lavajato';
import { formatCurrencyBRL, formatDateBR, formatTodayISO } from '../utils/geo';
import {
  generateCashSalt,
  hashCashPassword,
  verifyCashPassword,
} from '../utils/cashLock';
import { PaymentMethodSelector } from './ui/PaymentMethodSelector';
import { getPlanPriceForCategory, type ScreenThemePalette } from '../utils/plans';
import { resolveCustomerVehicleCategory } from '../utils/vehicles';

interface FinanceViewProps {
  entries: FinancialEntry[];
  settings: FinancialSettings;
  customers: Customer[];
  plans: SubscriptionPlan[];
  receipts: ServiceReceipt[];
  managementPhone: string;
  themePalette: ScreenThemePalette;
  onCreateEntry: (input: Omit<FinancialEntry, 'id' | 'createdAt'>) => void;
  onUpdateEntry: (id: string, input: Partial<FinancialEntry>) => void;
  onDeleteEntry: (id: string) => void;
  onUpdateSettings: (next: FinancialSettings) => void;
  onUpdateManagementPhone: (phone: string) => void;
  onImportReceipt: (receipt: ServiceReceipt) => void;
}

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

const INCOME_CATEGORIES: FinancialEntryCategory[] = [
  'Avulso & Extras',
  'Uber',
  'Assinatura Clube',
  'Outros',
];

const EXPENSE_CATEGORIES: FinancialEntryCategory[] = [
  'Produto / Insumo',
  'Água & Energia',
  'Aluguel',
  'Equipe / Comissão',
  'Equipamentos',
  'Marketing',
  'Impostos & Taxas',
  'Outros',
];

const PAYMENT_METHODS: FinancialPaymentMethod[] = [
  'PIX',
  'Cartão de Crédito',
  'Cartão de Débito',
  'Dinheiro',
  'Transferência',
  'Boleto',
  'Plano do Clube',
];

const DEFAULT_PAYMENT_OPTIONS: PaymentMethod[] = [
  'PIX',
  'Cartão de Crédito',
  'Cartão de Débito',
  'Dinheiro',
  'Plano do Clube',
];

const PIX_KEY_TYPES: PixKeyType[] = ['CNPJ', 'CPF', 'E-mail', 'Telefone', 'Aleatória'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getMonthParts(iso: string): { year: number; monthIndex: number } {
  const [y, m] = iso.split('-').map(Number);
  if (!y || !m) {
    const now = new Date();
    return { year: now.getFullYear(), monthIndex: now.getMonth() };
  }
  return { year: y, monthIndex: m - 1 };
}

function calcPaymentFee(
  amount: number,
  method: FinancialPaymentMethod,
  settings: FinancialSettings
): number {
  if (method === 'Cartão de Crédito') return (amount * settings.cardCreditFeePercent) / 100;
  if (method === 'Cartão de Débito') return (amount * settings.cardDebitFeePercent) / 100;
  if (method === 'PIX') return (amount * settings.pixFeePercent) / 100;
  return 0;
}

function parseBRLAmount(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return NaN;
  // If comma is present, treat dots as thousand separators and comma as decimal separator.
  if (cleaned.includes(',')) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.');
    return /^\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : NaN;
  }
  return /^\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : NaN;
}

export function FinanceView({
  entries,
  settings,
  customers,
  plans,
  receipts,
  managementPhone,
  themePalette,
  onCreateEntry,
  onUpdateEntry,
  onDeleteEntry,
  onUpdateSettings,
  onUpdateManagementPhone,
  onImportReceipt,
}: FinanceViewProps) {
  const today = formatTodayISO();
  const todayParts = getMonthParts(today);

  const [tab, setTab] = useState<'resumo' | 'lancamentos' | 'configuracoes'>('resumo');
  const [year, setYear] = useState(todayParts.year);
  const [monthIndex, setMonthIndex] = useState(todayParts.monthIndex);

  // Ledger filters
  const [ledgerFilter, setLedgerFilter] = useState<'todos' | 'receita' | 'despesa' | 'pendente'>(
    'todos'
  );
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [entryType, setEntryType] = useState<FinancialEntryType>('receita');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<FinancialEntryCategory>('Avulso & Extras');
  const [amount, setAmount] = useState<string>('');
  const [date, setDate] = useState(today);
  const [paymentMethod, setPaymentMethod] = useState<FinancialPaymentMethod>(
    settings.defaultPaymentMethod
  );
  const [status, setStatus] = useState<FinancialEntryStatus>('Pago');
  const [notes, setNotes] = useState('');
  const [entryError, setEntryError] = useState<string | null>(null);

  // Settings form state
  const [draft, setDraft] = useState<FinancialSettings>(settings);
  const [draftManagementPhone, setDraftManagementPhone] = useState(managementPhone);
  const [copiedPix, setCopiedPix] = useState(false);

  // Cash register password lock state (always starts locked when opening Caixa)
  const hasCashPassword = Boolean(settings.cashPasswordHash && settings.cashPasswordSalt);
  const [isCashUnlocked, setIsCashUnlocked] = useState(false);
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [setupPass, setSetupPass] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [showPass, setShowPass] = useState(false);
  const [lockBusy, setLockBusy] = useState(false);

  // Change password form inside Configurações
  const [currentPassChange, setCurrentPassChange] = useState('');
  const [newPassChange, setNewPassChange] = useState('');
  const [confirmPassChange, setConfirmPassChange] = useState('');
  const [changePassMessage, setChangePassMessage] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    setDraftManagementPhone(managementPhone);
  }, [managementPhone]);

  const handleSetupPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError(null);
    if (setupPass.trim().length < 4) {
      setSetupError('A senha precisa ter pelo menos 4 caracteres ou dígitos.');
      return;
    }
    if (setupPass !== setupConfirm) {
      setSetupError('As senhas não conferem. Digite novamente.');
      return;
    }
    setLockBusy(true);
    try {
      const salt = generateCashSalt();
      const hash = await hashCashPassword(setupPass, salt);
      onUpdateSettings({
        ...settings,
        cashPasswordSalt: salt,
        cashPasswordHash: hash,
      });
      setSetupPass('');
      setSetupConfirm('');
      setIsCashUnlocked(true);
    } finally {
      setLockBusy(false);
    }
  };

  const handleUnlockCash = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    setLockBusy(true);
    try {
      const ok = await verifyCashPassword(
        unlockInput,
        settings.cashPasswordSalt,
        settings.cashPasswordHash
      );
      if (!ok) {
        setUnlockError('Senha incorreta. Tente novamente.');
        return;
      }
      setUnlockInput('');
      setIsCashUnlocked(true);
    } finally {
      setLockBusy(false);
    }
  };

  const handleChangeCashPassword = async () => {
    setChangePassMessage(null);
    if (hasCashPassword) {
      const valid = await verifyCashPassword(
        currentPassChange,
        settings.cashPasswordSalt,
        settings.cashPasswordHash
      );
      if (!valid) {
        setChangePassMessage({ type: 'err', text: 'Senha atual incorreta.' });
        return;
      }
    }
    if (newPassChange.trim().length < 4) {
      setChangePassMessage({
        type: 'err',
        text: 'A nova senha precisa ter pelo menos 4 caracteres ou dígitos.',
      });
      return;
    }
    if (newPassChange !== confirmPassChange) {
      setChangePassMessage({
        type: 'err',
        text: 'A confirmação da nova senha não confere.',
      });
      return;
    }
    const salt = generateCashSalt();
    const hash = await hashCashPassword(newPassChange, salt);
    onUpdateSettings({
      ...draft,
      cashPasswordSalt: salt,
      cashPasswordHash: hash,
    });
    setCurrentPassChange('');
    setNewPassChange('');
    setConfirmPassChange('');
    setChangePassMessage({ type: 'ok', text: 'Senha do Caixa atualizada com sucesso!' });
  };

  const monthPrefix = `${year}-${pad2(monthIndex + 1)}`;

  const monthEntries = useMemo(
    () =>
      entries
        .filter((e) => e.date.startsWith(monthPrefix))
        .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    [entries, monthPrefix]
  );

  const clubMrr = useMemo(() => {
    return customers.reduce((sum, c) => {
      if (!c.planId) return sum;
      const plan = plans.find((p) => p.id === c.planId);
      if (!plan) return sum;
      return sum + getPlanPriceForCategory(plan, resolveCustomerVehicleCategory(c));
    }, 0);
  }, [customers, plans]);

  const clubMembersCount = useMemo(
    () => customers.filter((c) => c.planId !== null).length,
    [customers]
  );

  const metrics = useMemo(() => {
    const paidIncome = monthEntries
      .filter((e) => e.type === 'receita' && e.status === 'Pago')
      .reduce((sum, e) => sum + e.amount, 0);
    const pendingIncome = monthEntries
      .filter((e) => e.type === 'receita' && e.status === 'Pendente')
      .reduce((sum, e) => sum + e.amount, 0);
    const paidExpense = monthEntries
      .filter((e) => e.type === 'despesa' && e.status === 'Pago')
      .reduce((sum, e) => sum + e.amount, 0);
    const pendingExpense = monthEntries
      .filter((e) => e.type === 'despesa' && e.status === 'Pendente')
      .reduce((sum, e) => sum + e.amount, 0);

    const cardAndPixFees = monthEntries
      .filter((e) => e.type === 'receita' && e.status === 'Pago')
      .reduce((sum, e) => sum + calcPaymentFee(e.amount, e.paymentMethod, settings), 0);

    const estimatedTax = (paidIncome * settings.taxRatePercent) / 100;
    const netProfit = paidIncome - paidExpense - cardAndPixFees - estimatedTax;
    const cashBalance = settings.cashOpeningBalance + paidIncome - paidExpense;
    const totalGoalRevenue = paidIncome;
    const revenueGoalPct =
      settings.monthlyRevenueGoal > 0
        ? Math.min(100, (totalGoalRevenue / settings.monthlyRevenueGoal) * 100)
        : 0;
    const expenseBudgetPct =
      settings.monthlyExpenseBudget > 0
        ? Math.min(100, (paidExpense / settings.monthlyExpenseBudget) * 100)
        : 0;

    return {
      paidIncome,
      pendingIncome,
      paidExpense,
      pendingExpense,
      cardAndPixFees,
      estimatedTax,
      netProfit,
      cashBalance,
      revenueGoalPct,
      expenseBudgetPct,
    };
  }, [monthEntries, settings]);

  const incomeByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of monthEntries) {
      if (e.type !== 'receita') continue;
      map.set(e.category, (map.get(e.category) ?? 0) + e.amount);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [monthEntries]);

  const incomeByPaymentMethod = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of monthEntries) {
      if (e.type !== 'receita') continue;
      map.set(e.paymentMethod, (map.get(e.paymentMethod) ?? 0) + e.amount);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [monthEntries]);

  const monthPendingReceipts = useMemo(() => {
    const importedIds = new Set(entries.map((e) => e.referenceId).filter(Boolean));
    return receipts.filter((r) => {
      const sameMonth = r.issuedAt.startsWith(monthPrefix);
      return sameMonth && !r.coveredByPlan && r.totalPrice > 0 && !importedIds.has(r.id);
    });
  }, [receipts, entries, monthPrefix]);

  const filteredLedger = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthEntries
      .filter((e) => {
        if (ledgerFilter === 'receita') return e.type === 'receita';
        if (ledgerFilter === 'despesa') return e.type === 'despesa';
        if (ledgerFilter === 'pendente') return e.status === 'Pendente';
        return true;
      })
      .filter((e) => {
        if (!q) return true;
        return (
          e.description.toLowerCase().includes(q) ||
          e.category.toLowerCase().includes(q) ||
          e.paymentMethod.toLowerCase().includes(q)
        );
      });
  }, [monthEntries, ledgerFilter, search]);

  const goPrevMonth = () => {
    if (monthIndex === 0) {
      setYear((y) => y - 1);
      setMonthIndex(11);
    } else {
      setMonthIndex((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (monthIndex === 11) {
      setYear((y) => y + 1);
      setMonthIndex(0);
    } else {
      setMonthIndex((m) => m + 1);
    }
  };

  const goCurrentMonth = () => {
    setYear(todayParts.year);
    setMonthIndex(todayParts.monthIndex);
  };

  const openCreateModal = (presetType: FinancialEntryType = 'receita') => {
    setEditingId(null);
    setEntryType(presetType);
    setCategory(presetType === 'receita' ? 'Avulso & Extras' : 'Produto / Insumo');
    setDescription('');
    setAmount('');
    setDate(today.startsWith(monthPrefix) ? today : `${monthPrefix}-01`);
    setPaymentMethod(presetType === 'receita' ? settings.defaultPaymentMethod : 'PIX');
    setStatus('Pago');
    setNotes('');
    setEntryError(null);
    setModalOpen(true);
  };

  const openEditModal = (entry: FinancialEntry) => {
    setEditingId(entry.id);
    setEntryType(entry.type);
    setCategory(entry.category);
    setDescription(entry.description);
    setAmount(entry.amount.toFixed(2).replace('.', ','));
    setDate(entry.date);
    setPaymentMethod(entry.paymentMethod);
    setStatus(entry.status);
    setNotes(entry.notes ?? '');
    setEntryError(null);
    setModalOpen(true);
  };

  const handleSubmitEntry = (e: React.FormEvent) => {
    e.preventDefault();
    setEntryError(null);
    const trimmedDescription = description.trim();
    if (!trimmedDescription) {
      setEntryError('Informe a descrição do lançamento.');
      return;
    }
    const numericAmount = parseBRLAmount(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setEntryError('Informe um valor válido maior que zero (ex.: 45,00 ou 1.250,50).');
      return;
    }
    if (!date) {
      setEntryError('Selecione a data do lançamento.');
      return;
    }

    const payload = {
      type: entryType,
      description: trimmedDescription,
      category,
      amount: Number(numericAmount.toFixed(2)),
      date,
      paymentMethod,
      status,
      notes: notes.trim() || undefined,
    };

    if (editingId) {
      onUpdateEntry(editingId, payload);
    } else {
      onCreateEntry(payload);
    }
    setModalOpen(false);
    setEditingId(null);
    setEntryError(null);
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      ...draft,
      monthlyRevenueGoal: Math.max(0, Number(draft.monthlyRevenueGoal) || 0),
      monthlyExpenseBudget: Math.max(0, Number(draft.monthlyExpenseBudget) || 0),
      taxRatePercent: Math.min(100, Math.max(0, Number(draft.taxRatePercent) || 0)),
      cardCreditFeePercent: Math.min(30, Math.max(0, Number(draft.cardCreditFeePercent) || 0)),
      cardDebitFeePercent: Math.min(30, Math.max(0, Number(draft.cardDebitFeePercent) || 0)),
      pixFeePercent: Math.min(30, Math.max(0, Number(draft.pixFeePercent) || 0)),
      cashOpeningBalance: Number(draft.cashOpeningBalance) || 0,
      closingDayOfMonth: Math.min(28, Math.max(1, Math.round(Number(draft.closingDayOfMonth) || 1))),
    });
    const cleanPhone = draftManagementPhone.replace(/\D/g, '');
    if (cleanPhone !== managementPhone.replace(/\D/g, '')) {
      onUpdateManagementPhone(cleanPhone);
    }
  };

  const handleCopyPixKey = async () => {
    if (!draft.pixKey.trim()) return;
    try {
      await navigator.clipboard.writeText(draft.pixKey.trim());
      setCopiedPix(true);
      window.setTimeout(() => setCopiedPix(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const handleExportCsv = () => {
    const safeCell = (raw: string) => {
      const trimmed = raw.replace(/\r?\n/g, ' ');
      const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
      return `"${neutralized.replace(/"/g, '""')}"`;
    };
    const header = ['Data', 'Tipo', 'Descrição', 'Categoria', 'Forma', 'Status', 'Valor (R$)', 'Observações'];
    const rows = monthEntries.map((e) => [
      formatDateBR(e.date),
      e.type === 'receita' ? 'Receita' : 'Despesa',
      safeCell(e.description),
      safeCell(e.category),
      safeCell(e.paymentMethod),
      e.status,
      e.type === 'receita' ? e.amount.toFixed(2) : (-e.amount).toFixed(2),
      safeCell(e.notes ?? ''),
    ]);
    const csv = [header.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `financeiro-coruja-${monthPrefix}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const maxCategoryValue = Math.max(1, ...incomeByCategory.map(([, v]) => v));
  const maxMethodValue = Math.max(1, ...incomeByPaymentMethod.map(([, v]) => v));

  // Simulation on a R$ 100,00 wash using current draft settings
  const simTax = (100 * (Number(draft.taxRatePercent) || 0)) / 100;
  const simCreditFee = (100 * (Number(draft.cardCreditFeePercent) || 0)) / 100;
  const simDebitFee = (100 * (Number(draft.cardDebitFeePercent) || 0)) / 100;
  const simPixFee = (100 * (Number(draft.pixFeePercent) || 0)) / 100;

  // Password gate: protect Caixa with owner access password
  if (!hasCashPassword) {
    return (
      <div className="max-w-md mx-auto py-8 px-1">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
          <div className="flex flex-col items-center text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              Criar senha do Caixa
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Defina uma senha de acesso para proteger o financeiro e impedir que outra pessoa abra o Caixa no celular.
            </p>
          </div>

          <form onSubmit={handleSetupPassword} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                Nova senha (mín. 4 dígitos/caracteres)
              </label>
              <div className="relative">
                <input
                  required
                  type={showPass ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={setupPass}
                  onChange={(e) => setSetupPass(e.target.value)}
                  placeholder="Ex.: 1234 ou sua senha"
                  className="w-full min-h-[52px] pl-4 pr-12 py-3 text-base border border-slate-300 rounded-xl focus:outline-none focus:border-sky-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-500 hover:text-slate-800 cursor-pointer"
                  aria-label={showPass ? 'Ocultar senha' : 'Mostrar senha'}
                >
                  {showPass ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                Confirmar senha
              </label>
              <input
                required
                type={showPass ? 'text' : 'password'}
                autoComplete="new-password"
                value={setupConfirm}
                onChange={(e) => setSetupConfirm(e.target.value)}
                placeholder="Repita a senha"
                className="w-full min-h-[52px] px-4 py-3 text-base border border-slate-300 rounded-xl focus:outline-none focus:border-sky-600"
              />
            </div>

            {setupError && (
              <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5" role="alert">
                {setupError}
              </p>
            )}

            <button
              type="submit"
              disabled={lockBusy}
              className={`w-full min-h-[54px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-base font-bold transition cursor-pointer disabled:opacity-60 ${themePalette.primaryBtn}`}
            >
              <Lock className="w-5 h-5" />
              {lockBusy ? 'Salvando...' : 'Ativar senha e abrir Caixa'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!isCashUnlocked) {
    return (
      <div className="max-w-md mx-auto py-8 px-1">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
          <div className="flex flex-col items-center text-center space-y-2">
            <div className="w-14 h-14 rounded-2xl bg-slate-900 text-white flex items-center justify-center shadow-sm">
              <Lock className="w-7 h-7" />
            </div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              Caixa Protegido
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Digite sua senha de acesso para consultar ou lançar valores no Caixa.
            </p>
          </div>

          <form onSubmit={handleUnlockCash} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                Senha do Caixa
              </label>
              <div className="relative">
                <input
                  required
                  autoFocus
                  type={showPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={unlockInput}
                  onChange={(e) => {
                    setUnlockInput(e.target.value);
                    if (unlockError) setUnlockError(null);
                  }}
                  placeholder="Digite sua senha"
                  className="w-full min-h-[52px] pl-4 pr-12 py-3 text-base border border-slate-300 rounded-xl focus:outline-none focus:border-sky-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-500 hover:text-slate-800 cursor-pointer"
                  aria-label={showPass ? 'Ocultar senha' : 'Mostrar senha'}
                >
                  {showPass ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {unlockError && (
              <p className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5" role="alert">
                {unlockError}
              </p>
            )}

            <button
              type="submit"
              disabled={lockBusy}
              className={`w-full min-h-[54px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-base font-bold transition cursor-pointer disabled:opacity-60 ${themePalette.primaryBtn}`}
            >
              <Lock className="w-5 h-5" />
              {lockBusy ? 'Verificando...' : 'Desbloquear Caixa'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
            Financeiro & Controle de Caixa
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Acesso protegido por senha. Acompanhe receitas, despesas, metas mensais e recebimentos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('resumo')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'resumo'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Resumo
            </button>
            <button
              type="button"
              onClick={() => setTab('lancamentos')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'lancamentos'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Lançamentos
            </button>
            <button
              type="button"
              onClick={() => setTab('configuracoes')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'configuracoes'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              Configurações
            </button>
          </div>

          <button
            type="button"
            onClick={() => openCreateModal('receita')}
            className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${themePalette.primaryBtn}`}
          >
            <Plus className="w-4 h-4" />
            Novo lançamento
          </button>

          <button
            type="button"
            onClick={() => {
              setIsCashUnlocked(false);
              setUnlockInput('');
              setUnlockError(null);
            }}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            title="Bloquear Caixa novamente"
          >
            <Lock className="w-3.5 h-3.5" />
            Bloquear Caixa
          </button>
        </div>
      </div>

      {/* Month Switcher (Resumo & Lançamentos) */}
      {tab !== 'configuracoes' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="Mês anterior"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-display text-base font-semibold text-slate-900 min-w-[165px] text-center">
              {MONTH_NAMES[monthIndex]} de {year}
            </span>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="Próximo mês"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goCurrentMonth}
              className="ml-1 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              Mês atual
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
            <span>
              Fechamento dia <strong className="text-slate-900">{settings.closingDayOfMonth}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Saldo em caixa:{' '}
              <strong className="font-mono text-slate-900">
                {formatCurrencyBRL(metrics.cashBalance)}
              </strong>
            </span>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Exportar CSV
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: RESUMO & FLUXO */}
      {tab === 'resumo' && (
        <div className="space-y-6">
          {/* 4-column KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Receita confirmada</span>
                <ArrowUpRight className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {formatCurrencyBRL(metrics.paidIncome)}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                A receber: {formatCurrencyBRL(metrics.pendingIncome)}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Despesas pagas</span>
                <ArrowDownRight className="w-4 h-4 text-rose-600" />
              </div>
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {formatCurrencyBRL(metrics.paidExpense)}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                A pagar: {formatCurrencyBRL(metrics.pendingExpense)}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Lucro líquido estimado</span>
                <Wallet className="w-4 h-4 text-slate-500" />
              </div>
              <p
                className={`font-mono text-2xl font-semibold tabular-nums ${
                  metrics.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatCurrencyBRL(metrics.netProfit)}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                Taxas: {formatCurrencyBRL(metrics.cardAndPixFees)} · Imposto: {formatCurrencyBRL(metrics.estimatedTax)}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>MRR Clube (recorrente)</span>
                <CheckCircle2 className="w-4 h-4 text-sky-600" />
              </div>
              <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                {formatCurrencyBRL(clubMrr)}
              </p>
              <p className="text-xs text-slate-500 tabular-nums">
                {clubMembersCount} assinante(s) ativo(s)
              </p>
            </div>
          </div>

          {/* Goal Progress & Budget */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Meta mensal de faturamento
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {formatCurrencyBRL(metrics.paidIncome)} de{' '}
                    {formatCurrencyBRL(settings.monthlyRevenueGoal)}
                  </p>
                </div>
                <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {metrics.revenueGoalPct.toFixed(1)}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                  style={{ width: `${metrics.revenueGoalPct}%` }}
                />
              </div>
              <p className="text-xs text-slate-500 tabular-nums">
                {metrics.paidIncome >= settings.monthlyRevenueGoal
                  ? 'Meta mensal atingida neste período.'
                  : `Faltam ${formatCurrencyBRL(settings.monthlyRevenueGoal - metrics.paidIncome)} para atingir a meta.`}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Teto mensal de despesas
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {formatCurrencyBRL(metrics.paidExpense)} de{' '}
                    {formatCurrencyBRL(settings.monthlyExpenseBudget)}
                  </p>
                </div>
                <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                  {metrics.expenseBudgetPct.toFixed(1)}%
                </span>
              </div>
              <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    metrics.paidExpense > settings.monthlyExpenseBudget
                      ? 'bg-rose-600'
                      : metrics.expenseBudgetPct >= 80
                        ? 'bg-amber-500'
                        : 'bg-slate-800'
                  }`}
                  style={{ width: `${metrics.expenseBudgetPct}%` }}
                />
              </div>
              <p className="text-xs text-slate-500 tabular-nums">
                {metrics.paidExpense > settings.monthlyExpenseBudget
                  ? `Orçamento excedido em ${formatCurrencyBRL(metrics.paidExpense - settings.monthlyExpenseBudget)}.`
                  : `Disponível no orçamento: ${formatCurrencyBRL(settings.monthlyExpenseBudget - metrics.paidExpense)}.`}
              </p>
            </div>
          </div>

          {/* Breakdown: Category & Payment Method */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Receitas por categoria
              </h2>
              {incomeByCategory.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  Nenhuma receita lançada em {MONTH_NAMES[monthIndex]}.
                </p>
              ) : (
                <div className="space-y-3">
                  {incomeByCategory.map(([cat, value]) => (
                    <div key={cat} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">{cat}</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatCurrencyBRL(value)}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-slate-800"
                          style={{ width: `${(value / maxCategoryValue) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-slate-900">
                Entradas por forma de pagamento
              </h2>
              {incomeByPaymentMethod.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  Nenhuma receita lançada em {MONTH_NAMES[monthIndex]}.
                </p>
              ) : (
                <div className="space-y-3">
                  {incomeByPaymentMethod.map(([method, value]) => (
                    <div key={method} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">{method}</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatCurrencyBRL(value)}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-sky-600"
                          style={{ width: `${(value / maxMethodValue) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Unimported Receipts Integration */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-4 border-b border-slate-200">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Recibos avulsos prontos para lançar no caixa
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Importe recibos emitidos neste mês diretamente como entrada no controle financeiro.
                </p>
              </div>
              <span className="text-xs font-medium text-slate-600 tabular-nums">
                {monthPendingReceipts.length} pendente(s)
              </span>
            </div>

            {monthPendingReceipts.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">
                Todos os recibos avulsos de {MONTH_NAMES[monthIndex]} já estão sincronizados no caixa.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {monthPendingReceipts.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {r.serviceName} — {r.customerName}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {r.receiptNumber} · {r.paymentMethod} · {r.plate}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                        {formatCurrencyBRL(r.totalPrice)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onImportReceipt(r)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        Lançar no caixa
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: LANÇAMENTOS (CAIXA) */}
      {tab === 'lancamentos' && (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'todos', label: 'Todos' },
                  { id: 'receita', label: 'Receitas' },
                  { id: 'despesa', label: 'Despesas' },
                  { id: 'pendente', label: 'Pendentes' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLedgerFilter(item.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    ledgerFilter === item.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <label className="relative block w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar descrição, categoria..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
                />
              </label>
              <button
                type="button"
                onClick={() => openCreateModal('despesa')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <ArrowDownRight className="w-3.5 h-3.5 text-rose-600" />
                Nova despesa
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredLedger.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-900">
                  Nenhum lançamento encontrado em {MONTH_NAMES[monthIndex]}
                </p>
                <p className="text-xs text-slate-500">
                  Ajuste os filtros ou registre uma nova entrada ou saída no caixa.
                </p>
                <button
                  type="button"
                  onClick={() => openCreateModal('receita')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer ${themePalette.primaryBtn}`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Registrar lançamento
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                      <th className="px-5 py-3">Data</th>
                      <th className="px-5 py-3">Descrição / Categoria</th>
                      <th className="px-5 py-3">Pagamento</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Valor</th>
                      <th className="px-5 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredLedger.map((entry) => {
                      const isIncome = entry.type === 'receita';
                      const isDeleting = confirmDeleteId === entry.id;
                      return (
                        <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-5 py-3.5 font-mono text-xs text-slate-700 whitespace-nowrap tabular-nums">
                            {formatDateBR(entry.date)}
                          </td>
                          <td className="px-5 py-3.5">
                            <p className="font-semibold text-slate-900">{entry.description}</p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {isIncome ? 'Receita' : 'Despesa'} · {entry.category}
                              {entry.notes ? ` · ${entry.notes}` : ''}
                            </p>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-700 whitespace-nowrap">
                            {entry.paymentMethod}
                          </td>
                          <td className="px-5 py-3.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateEntry(entry.id, {
                                  status: entry.status === 'Pago' ? 'Pendente' : 'Pago',
                                })
                              }
                              className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                                entry.status === 'Pago'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                  : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              }`}
                              title="Clique para alternar entre Pago e Pendente"
                            >
                              {entry.status === 'Pago' ? (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              ) : (
                                <Clock className="w-3.5 h-3.5" />
                              )}
                              {entry.status}
                            </button>
                          </td>
                          <td
                            className={`px-5 py-3.5 text-right font-mono text-xs font-semibold whitespace-nowrap tabular-nums ${
                              isIncome ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {isIncome ? '+' : '-'} {formatCurrencyBRL(entry.amount)}
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(entry)}
                                className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                                title="Editar lançamento"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {isDeleting ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteEntry(entry.id);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer"
                                >
                                  Confirmar
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(entry.id)}
                                  className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-lg border border-slate-200 text-slate-500 hover:text-rose-700 hover:border-rose-200 cursor-pointer"
                                  title="Excluir lançamento"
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
        </div>
      )}

      {/* TAB 3: CONFIGURAÇÕES FINANCEIRAS (ADM) */}
      {tab === 'configuracoes' && (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Metas & Caixa */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Metas mensais e caixa
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Defina os parâmetros de faturamento, teto de gastos e abertura do caixa.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 mb-1">
                    Meta de faturamento mensal (R$)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={draft.monthlyRevenueGoal}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        monthlyRevenueGoal: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 mb-1">
                    Teto de despesas mensal (R$)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={draft.monthlyExpenseBudget}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        monthlyExpenseBudget: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 mb-1">
                    Saldo inicial / fundo de caixa (R$)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    value={draft.cashOpeningBalance}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        cashOpeningBalance: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 mb-1">
                    Dia de fechamento mensal (1–28)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={draft.closingDayOfMonth}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        closingDayOfMonth: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </label>
              </div>
            </div>

            {/* Impostos & Taxas */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Impostos e taxas de pagamento
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Usadas automaticamente para calcular o lucro líquido estimado no resumo.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 mb-1">
                    Imposto estimado (%)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.01"
                    value={draft.taxRatePercent}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, taxRatePercent: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 mb-1">
                    Taxa Crédito (%)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step="0.01"
                    value={draft.cardCreditFeePercent}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        cardCreditFeePercent: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 mb-1">
                    Taxa Débito (%)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step="0.01"
                    value={draft.cardDebitFeePercent}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        cardDebitFeePercent: Number(e.target.value),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 mb-1">
                    Taxa PIX (%)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    step="0.01"
                    value={draft.pixFeePercent}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, pixFeePercent: Number(e.target.value) }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                  />
                </label>
              </div>

              <div className="pt-3 border-t border-slate-100 text-xs text-slate-600 tabular-nums space-y-1">
                <p className="font-semibold text-slate-800">
                  Simulação em uma lavagem de R$ 100,00:
                </p>
                <p>
                  Líquido no PIX: <strong className="font-mono text-slate-900">{formatCurrencyBRL(100 - simTax - simPixFee)}</strong>
                  {' · '}Débito: <strong className="font-mono text-slate-900">{formatCurrencyBRL(100 - simTax - simDebitFee)}</strong>
                  {' · '}Crédito: <strong className="font-mono text-slate-900">{formatCurrencyBRL(100 - simTax - simCreditFee)}</strong>
                </p>
              </div>
            </div>

            {/* Configuração PIX */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Recebimento via PIX
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Centralize a chave PIX oficial do estabelecimento para conferência rápida do ADM.
                </p>
              </div>

              {(!draft.pixKey.trim() ||
                draft.pixKey.replace(/\D/g, '') === '00000000000100') && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  A chave PIX atual é de exemplo ou está vazia. Cadastre sua chave PIX real
                  antes de receber o sinal de 50% dos agendamentos.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 mb-1">
                    Tipo de chave
                  </span>
                  <select
                    value={draft.pixKeyType}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        pixKeyType: e.target.value as PixKeyType,
                      }))
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {PIX_KEY_TYPES.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Chave PIX
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={draft.pixKey}
                      onChange={(e) => setDraft((prev) => ({ ...prev, pixKey: e.target.value }))}
                      placeholder="Ex.: 00.000.000/0001-00"
                      className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleCopyPixKey}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      {copiedPix ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedPix ? 'Copiada' : 'Copiar'}
                    </button>
                  </div>
                </div>
              </div>

              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  Nome do recebedor
                </span>
                <input
                  type="text"
                  value={draft.pixReceiverName}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, pixReceiverName: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>

              <label className="block pt-2 border-t border-slate-100">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  WhatsApp da Gestão (recebe avisos de novos agendamentos e sinal 50%)
                </span>
                <input
                  type="tel"
                  value={draftManagementPhone}
                  onChange={(e) => setDraftManagementPhone(e.target.value)}
                  placeholder="Ex.: 11999990000"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
                />
              </label>
            </div>

            {/* Meios de pagamento aceitos */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Meios de pagamento aceitos
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Controle quais formas ficam disponíveis no caixa e qual vem pré-selecionada.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    { key: 'pix', label: 'PIX' },
                    { key: 'creditCard', label: 'Cartão de Crédito' },
                    { key: 'debitCard', label: 'Cartão de Débito' },
                    { key: 'cash', label: 'Dinheiro' },
                    { key: 'clubPlan', label: 'Plano do Clube' },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50"
                  >
                    <span className="text-sm text-slate-800 font-medium">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={draft.acceptedMethods[item.key]}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          acceptedMethods: {
                            ...prev.acceptedMethods,
                            [item.key]: e.target.checked,
                          },
                        }))
                      }
                      className="w-4 h-4 accent-slate-900 rounded"
                    />
                  </label>
                ))}
              </div>

              <label className="block pt-1">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  Forma padrão nos novos lançamentos
                </span>
                <select
                  value={draft.defaultPaymentMethod}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      defaultPaymentMethod: e.target.value as PaymentMethod,
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {DEFAULT_PAYMENT_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {/* Segurança: Alterar senha do Caixa */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Senha de acesso do Caixa
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Troque sua senha de proteção sempre que quiser. Ao sair do Caixa ou recarregar o app, ela será solicitada novamente.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  Senha atual
                </span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={currentPassChange}
                  onChange={(e) => setCurrentPassChange(e.target.value)}
                  placeholder="••••••••"
                  className="w-full min-h-[46px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  Nova senha
                </span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={newPassChange}
                  onChange={(e) => setNewPassChange(e.target.value)}
                  placeholder="Mín. 4 caracteres"
                  className="w-full min-h-[46px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  Confirmar nova senha
                </span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassChange}
                  onChange={(e) => setConfirmPassChange(e.target.value)}
                  placeholder="Repita a nova senha"
                  className="w-full min-h-[46px] px-3 py-2 text-base sm:text-sm border border-slate-200 rounded-xl"
                />
              </label>
            </div>

            {changePassMessage && (
              <p
                className={`text-xs font-semibold rounded-xl px-3.5 py-2.5 border ${
                  changePassMessage.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {changePassMessage.text}
              </p>
            )}

            <button
              type="button"
              onClick={handleChangeCashPassword}
              className="min-h-[46px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              Alterar senha do Caixa
            </button>
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setDraft(settings)}
              className="px-4 py-2.5 text-xs font-semibold text-slate-700 border border-slate-200 bg-white hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Descartar alterações
            </button>
            <button
              type="submit"
              className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-semibold cursor-pointer ${themePalette.primaryBtn}`}
            >
              <Save className="w-4 h-4" />
              Salvar configurações financeiras
            </button>
          </div>
        </form>
      )}

      {/* Create / Edit Entry Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fin-modal-title"
        >
          <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 id="fin-modal-title" className="font-display text-lg font-semibold text-slate-900">
                {editingId ? 'Editar lançamento' : 'Novo lançamento financeiro'}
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

            <form onSubmit={handleSubmitEntry} className="p-6 space-y-4 max-h-[85vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => {
                    setEntryType('receita');
                    setCategory('Avulso & Extras');
                  }}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    entryType === 'receita'
                      ? 'bg-white text-emerald-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Receita (Entrada)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEntryType('despesa');
                    setCategory('Produto / Insumo');
                  }}
                  className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    entryType === 'despesa'
                      ? 'bg-white text-rose-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Despesa (Saída)
                </button>
              </div>

              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">Descrição</span>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    entryType === 'receita'
                      ? 'Ex.: Higienização completa SUV'
                      : 'Ex.: Compra de cera e shampoo neutro'
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 mb-1">Categoria</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as FinancialEntryCategory)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {(entryType === 'receita' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map(
                      (cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      )
                    )}
                  </select>
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 mb-1">Valor (R$)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      if (entryError) setEntryError(null);
                    }}
                    placeholder="0,00"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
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
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg tabular-nums"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-slate-700 mb-1">Status</span>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as FinancialEntryStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="Pago">Pago</option>
                    <option value="Pendente">Pendente</option>
                  </select>
                </label>
              </div>

              <PaymentMethodSelector
                value={paymentMethod}
                onChange={setPaymentMethod}
                options={PAYMENT_METHODS}
                label="Forma de pagamento"
                headerNote="PIX · Cartão · Dinheiro · Boleto · Transferência"
                columns={3}
                compact
                financialSettings={settings}
              />

              <label className="block">
                <span className="block text-xs font-medium text-slate-700 mb-1">
                  Observações (opcional)
                </span>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Número de nota, fornecedor ou detalhe adicional..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg resize-none"
                />
              </label>

              {entryError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700"
                >
                  {entryError}
                </div>
              )}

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
                  {editingId ? 'Salvar alterações' : 'Registrar no caixa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
