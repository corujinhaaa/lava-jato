import { useState } from 'react';
import {
  Banknote,
  Building2,
  Check,
  Copy,
  CreditCard,
  Crown,
  QrCode,
  Receipt,
} from 'lucide-react';
import type {
  FinancialPaymentMethod,
  FinancialSettings,
  PaymentMethod,
} from '../../types/lavajato';

type AnyPaymentMethod = PaymentMethod | FinancialPaymentMethod;

interface PaymentMethodSelectorProps<T extends AnyPaymentMethod> {
  value: T;
  onChange: (method: T) => void;
  options: readonly T[];
  label?: string;
  headerNote?: string;
  columns?: 2 | 3;
  compact?: boolean;
  financialSettings?: FinancialSettings;
  showContextualHint?: boolean;
}

export function getShortPaymentLabel(method: AnyPaymentMethod): string {
  switch (method) {
    case 'Cartão de Crédito':
      return 'Cartão Crédito';
    case 'Cartão de Débito':
      return 'Cartão Débito';
    case 'Plano do Clube':
      return 'Plano Clube';
    default:
      return method;
  }
}

export function getPaymentHint(method: AnyPaymentMethod): string {
  switch (method) {
    case 'PIX':
      return 'Aprovação instantânea via QR Code ou chave PIX.';
    case 'Cartão de Crédito':
      return 'Pagamento na maquininha ou link de cartão (crédito).';
    case 'Cartão de Débito':
      return 'Pagamento na maquininha no débito.';
    case 'Dinheiro':
      return 'Pagamento em espécie diretamente no balcão ou retirada.';
    case 'Boleto':
      return 'Compensação bancária em até 1 a 2 dias úteis.';
    case 'Transferência':
      return 'TED / transferência entre contas bancárias.';
    case 'Plano do Clube':
      return 'Serviço coberto pela assinatura ativa do cliente.';
    default:
      return 'Selecione a forma de pagamento desejada.';
  }
}

function getPaymentIcon(method: AnyPaymentMethod) {
  switch (method) {
    case 'PIX':
      return QrCode;
    case 'Cartão de Crédito':
    case 'Cartão de Débito':
      return CreditCard;
    case 'Dinheiro':
      return Banknote;
    case 'Boleto':
      return Receipt;
    case 'Transferência':
      return Building2;
    case 'Plano do Clube':
      return Crown;
    default:
      return CreditCard;
  }
}

export function PaymentMethodSelector<T extends AnyPaymentMethod>({
  value,
  onChange,
  options,
  label = 'Forma de pagamento',
  headerNote,
  columns = 2,
  compact = false,
  financialSettings,
  showContextualHint = true,
}: PaymentMethodSelectorProps<T>) {
  const [copiedPix, setCopiedPix] = useState(false);

  const handleCopyPix = async () => {
    const key = financialSettings?.pixKey?.trim();
    if (!key) return;
    try {
      await navigator.clipboard.writeText(key);
      setCopiedPix(true);
      window.setTimeout(() => setCopiedPix(false), 1800);
    } catch {
      // Clipboard may be restricted inside sandboxed previews
    }
  };

  const gridClass =
    columns === 3
      ? 'grid grid-cols-2 sm:grid-cols-3 gap-2'
      : 'grid grid-cols-2 gap-2';

  const summaryNote =
    headerNote ??
    (options.length >= 4
      ? 'PIX · Cartão · Dinheiro'
      : options.map((m) => getShortPaymentLabel(m)).join(' · '));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="block text-xs font-semibold text-slate-800">{label}</span>
        <span className="text-[11px] text-slate-500 text-right truncate">
          {summaryNote}
        </span>
      </div>

      <div className={gridClass} role="radiogroup" aria-label={label}>
        {options.map((method) => {
          const active = value === method;
          const Icon = getPaymentIcon(method);
          return (
            <button
              key={method}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(method)}
              className={`flex items-center gap-2 rounded-xl border font-semibold transition-colors cursor-pointer ${
                compact ? 'min-h-[42px] px-3 py-2 text-xs' : 'min-h-[46px] px-3.5 py-2.5 text-xs'
              } ${
                active
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Icon className={compact ? 'w-3.5 h-3.5 shrink-0' : 'w-4 h-4 shrink-0'} />
              <span className="truncate">{getShortPaymentLabel(method)}</span>
            </button>
          );
        })}
      </div>

      {value === 'PIX' && financialSettings?.pixKey && (() => {
        const isPlaceholderPix =
          financialSettings.pixKey.replace(/\D/g, '') === '00000000000100';
        const receiver = financialSettings.pixReceiverName?.trim();
        return isPlaceholderPix ? (
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5 text-xs text-amber-900">
            Chave PIX oficial ainda não configurada. Confirme a chave correta pelo WhatsApp
            antes de transferir o sinal de 50%.
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2.5">
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 truncate">
                Chave PIX ({financialSettings.pixKeyType})
                {receiver ? ` · ${receiver}` : ''}
              </p>
              <p className="font-mono text-xs font-semibold text-slate-900 truncate">
                {financialSettings.pixKey}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyPix}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-3.5 sm:px-2.5 py-2 sm:py-1.5 rounded-lg sm:rounded-md border border-slate-200 text-xs sm:text-[11px] font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedPix ? (
                <Check className="w-3 h-3 text-emerald-600" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
              {copiedPix ? 'Copiada' : 'Copiar chave'}
            </button>
          </div>
        );
      })()}

      {showContextualHint && (
        <p className="text-[11px] text-slate-500 leading-relaxed">
          Selecionado: <strong className="text-slate-800">{value}</strong> —{' '}
          {getPaymentHint(value)}
        </p>
      )}
    </div>
  );
}
