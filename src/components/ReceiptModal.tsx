import { useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import type {
  PaymentMethod,
  ServiceReceipt,
  ServiceReceiptItem,
} from '../types/lavajato';
import {
  buildWhatsAppUrl,
  formatCurrencyBRL,
  formatDateTimeBR,
  makeId,
} from '../utils/geo';
import { getVehicleCategoryMeta } from '../utils/vehicles';

interface ReceiptModalProps {
  receipt: ServiceReceipt;
  canEdit: boolean;
  onClose: () => void;
  onSave?: (updated: ServiceReceipt, persistCnpjGlobally: boolean) => void;
}

const PAYMENT_METHODS: PaymentMethod[] = [
  'Plano do Clube',
  'PIX',
  'Cartão de Crédito',
  'Cartão de Débito',
  'Dinheiro',
];

export function formatReceiptText(receipt: ServiceReceipt): string {
  const categoryText = receipt.vehicleCategory
    ? ` · ${getVehicleCategoryMeta(receipt.vehicleCategory).shortLabel}`
    : '';
  const lines = [
    `*RECIBO DE SERVIÇO — ${receipt.shopName.toUpperCase()}*`,
    receipt.razaoSocial,
    `CNPJ: ${receipt.cnpj}`,
    receipt.address,
    `--------------------------------`,
    `Recibo: ${receipt.receiptNumber}`,
    `Data: ${formatDateTimeBR(receipt.issuedAt)}`,
    `Cliente: ${receipt.customerName}`,
    `Veículo: ${receipt.vehicleLabel}${categoryText} (${receipt.plate})`,
    `Plano: ${receipt.planName}`,
    `--------------------------------`,
    `*DETALHAMENTO DO SERVIÇO (${receipt.serviceName}):*`,
    ...receipt.items.map(
      (item) =>
        `• ${item.description} — ${
          item.price < 0
            ? `-${formatCurrencyBRL(Math.abs(item.price))}`
            : formatCurrencyBRL(item.price)
        }`
    ),
    `--------------------------------`,
    `TOTAL: *${receipt.coveredByPlan ? `${formatCurrencyBRL(receipt.totalPrice)} (Coberto pelo Plano)` : formatCurrencyBRL(receipt.totalPrice)}*`,
    `Pagamento: ${receipt.paymentMethod}`,
  ];
  if (receipt.notes) lines.push(`Obs.: ${receipt.notes}`);
  lines.push('', `Obrigado pela preferência! ${receipt.shopName}`);
  return lines.join('\n');
}

export function ReceiptModal({
  receipt,
  canEdit,
  onClose,
  onSave,
}: ReceiptModalProps) {
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);

  // Editable draft fields (ADM only)
  const [cnpj, setCnpj] = useState(receipt.cnpj);
  const [razaoSocial, setRazaoSocial] = useState(receipt.razaoSocial);
  const [items, setItems] = useState<ServiceReceiptItem[]>(receipt.items);
  const [coveredByPlan, setCoveredByPlan] = useState(receipt.coveredByPlan);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(receipt.paymentMethod);
  const [notes, setNotes] = useState(receipt.notes ?? '');
  const [persistCnpj, setPersistCnpj] = useState(true);

  const computedTotal = items.reduce((sum, i) => sum + (Number(i.price) || 0), 0);
  const activeReceipt: ServiceReceipt = editing
    ? {
        ...receipt,
        cnpj: cnpj.trim() || receipt.cnpj,
        razaoSocial: razaoSocial.trim() || receipt.razaoSocial,
        items,
        totalPrice: Number(computedTotal.toFixed(2)),
        coveredByPlan,
        paymentMethod,
        notes: notes.trim() || undefined,
      }
    : receipt;

  const receiptText = formatReceiptText(activeReceipt);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(receiptText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleAddItem = () => {
    setItems((prev) => [
      ...prev,
      { id: makeId('item'), description: 'Novo serviço adicional', price: 0 },
    ]);
  };

  const handleUpdateItem = (id: string, patch: Partial<ServiceReceiptItem>) => {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => (prev.length > 1 ? prev.filter((i) => i.id !== id) : prev));
  };

  const handleSave = () => {
    if (!onSave) return;
    onSave(activeReceipt, persistCnpj);
    setEditing(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-title"
    >
      <div className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="no-print flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-slate-700" />
            <h2 id="receipt-title" className="font-display text-base font-semibold text-slate-900">
              Recibo {receipt.receiptNumber}
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            {canEdit && onSave && (
              <button
                type="button"
                onClick={() => setEditing((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                {editing ? 'Visualizar' : 'Editar CNPJ / Itens'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 cursor-pointer"
              aria-label="Fechar recibo"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Paper */}
        <div className="receipt-print-area p-6 sm:p-8 space-y-5 max-h-[70vh] overflow-y-auto bg-white">
          {/* Issuer Header */}
          <div className="border-b border-dashed border-slate-300 pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <h3 className="font-display text-xl font-semibold text-slate-900 tracking-tight">
                {activeReceipt.shopName}
              </h3>
              {editing ? (
                <div className="mt-2 space-y-2">
                  <input
                    value={razaoSocial}
                    onChange={(e) => setRazaoSocial(e.target.value)}
                    placeholder="Razão Social"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
                  />
                  <input
                    value={cnpj}
                    onChange={(e) => setCnpj(e.target.value)}
                    placeholder="00.000.000/0001-00"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md font-mono"
                  />
                  <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={persistCnpj}
                      onChange={(e) => setPersistCnpj(e.target.checked)}
                      className="accent-sky-600"
                    />
                    Salvar este CNPJ para os próximos recibos
                  </label>
                </div>
              ) : (
                <>
                  <p className="text-xs text-slate-600 mt-0.5">{activeReceipt.razaoSocial}</p>
                  <p className="text-xs font-mono font-semibold text-slate-900 mt-1 tabular-nums">
                    CNPJ: {activeReceipt.cnpj}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">{activeReceipt.address}</p>
                </>
              )}
            </div>
            <div className="sm:text-right shrink-0">
              <p className="text-xs font-semibold text-slate-500">Recibo de serviço</p>
              <p className="font-mono text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                {activeReceipt.receiptNumber}
              </p>
              <p className="font-mono text-xs text-slate-500 tabular-nums mt-0.5">
                {formatDateTimeBR(activeReceipt.issuedAt)}
              </p>
            </div>
          </div>

          {/* Customer & Vehicle Info */}
          <div className="grid grid-cols-2 gap-4 text-xs border-b border-dashed border-slate-300 pb-4">
            <div>
              <p className="text-slate-500">Cliente</p>
              <p className="font-semibold text-slate-900 mt-0.5">{activeReceipt.customerName}</p>
              <p className="font-mono text-slate-500 mt-0.5 tabular-nums">
                {activeReceipt.customerPhone}
              </p>
            </div>
            <div>
              <p className="text-slate-500">Veículo / Plano</p>
              <p className="font-semibold text-slate-900 mt-0.5">{activeReceipt.vehicleLabel}</p>
              <p className="font-mono text-slate-500 mt-0.5">
                {activeReceipt.plate}
                {activeReceipt.vehicleCategory
                  ? ` · ${getVehicleCategoryMeta(activeReceipt.vehicleCategory).shortLabel}`
                  : ''}{' '}
                · {activeReceipt.planName}
              </p>
            </div>
          </div>

          {/* Itemized Service Breakdown */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold text-slate-900">
                Detalhamento do que foi feito — {activeReceipt.serviceName}
              </p>
              {editing && (
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar item
                </button>
              )}
            </div>

            {editing ? (
              <div className="space-y-2">
                {items.map((item) => (
                  <div key={item.id} className="flex items-center gap-2">
                    <input
                      value={item.description}
                      onChange={(e) =>
                        handleUpdateItem(item.id, { description: e.target.value })
                      }
                      className="flex-1 px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={item.price}
                      onChange={(e) =>
                        handleUpdateItem(item.id, { price: Number(e.target.value) })
                      }
                      className="w-24 px-2 py-1.5 text-xs border border-slate-200 rounded-md font-mono text-right tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-700 cursor-pointer"
                      aria-label="Remover item"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {activeReceipt.items.map((item) => {
                  const isDiscount = item.price < 0;
                  return (
                    <li key={item.id} className="py-2 flex items-start justify-between gap-4">
                      <span className={isDiscount ? 'text-emerald-700 font-medium' : 'text-slate-700'}>
                        {item.description}
                      </span>
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums shrink-0 pt-0.5 ${
                          isDiscount ? 'text-emerald-700' : 'text-slate-900'
                        }`}
                      >
                        {isDiscount
                          ? `-${formatCurrencyBRL(Math.abs(item.price))}`
                          : formatCurrencyBRL(item.price)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Totals & Payment */}
          <div className="border-t border-slate-900 pt-4 space-y-2">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-semibold text-slate-900">Valor total</span>
              <span className="font-display text-2xl font-semibold text-slate-900 tabular-nums">
                {formatCurrencyBRL(activeReceipt.totalPrice)}
              </span>
            </div>

            {editing ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Forma de pagamento
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700 pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={coveredByPlan}
                    onChange={(e) => setCoveredByPlan(e.target.checked)}
                    className="accent-sky-600"
                  />
                  Coberto pelo plano do clube
                </label>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                <span>Forma de pagamento: <strong className="text-slate-900">{activeReceipt.paymentMethod}</strong></span>
                {activeReceipt.coveredByPlan && (
                  <span className="font-medium text-emerald-700">
                    Coberto pelo plano (ciclo 30 dias)
                  </span>
                )}
              </div>
            )}

            {editing ? (
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Observações adicionais no recibo..."
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md resize-none mt-2"
              />
            ) : (
              activeReceipt.notes && (
                <p className="text-xs text-slate-500 pt-1">Obs.: {activeReceipt.notes}</p>
              )
            )}
          </div>

          <p className="text-[11px] text-center text-slate-400 pt-2 border-t border-dashed border-slate-200">
            Recibo emitido pelo sistema {activeReceipt.shopName} · Guarde para seu controle.
          </p>
        </div>

        {/* Footer Actions */}
        <div className="no-print px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2.5">
          {editing ? (
            <div className="flex items-center justify-end gap-2 w-full">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-200/70 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="px-5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
              >
                Salvar recibo
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir / PDF
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copied ? 'Copiado!' : 'Copiar'}
                </button>
              </div>
              <a
                href={buildWhatsAppUrl(activeReceipt.customerPhone, receiptText)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Enviar recibo no WhatsApp
              </a>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
