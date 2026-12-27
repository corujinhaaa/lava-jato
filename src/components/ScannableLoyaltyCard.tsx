import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Droplets,
  Gift,
  MessageCircle,
  Printer,
  QrCode,
  X,
} from 'lucide-react';
import type {
  Customer,
  LoyaltySettings,
  ProximityConfig,
} from '../types/lavajato';
import {
  buildWhatsAppUrl,
  getLoyaltyCardCode,
  getLoyaltyQrPayload,
} from '../utils/geo';

interface ScannableQrImageProps {
  value: string;
  size?: number;
  className?: string;
  alt?: string;
}

/** Real standards-compliant scannable QR code rendered via qrcode library */
export function ScannableQrImage({
  value,
  size = 180,
  className = 'w-16 h-16 rounded-lg bg-white p-1 shrink-0',
  alt = 'QR Code escaneável do cartão fidelidade',
}: ScannableQrImageProps) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      width: size,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        className={`${className} flex items-center justify-center border border-slate-200 text-slate-400`}
        aria-label="Gerando QR Code"
      >
        <QrCode className="w-6 h-6" />
      </div>
    );
  }

  return <img src={dataUrl} alt={alt} className={className} />;
}

interface PrintableLoyaltyCardModalProps {
  customer: Customer;
  loyaltySettings: LoyaltySettings;
  proximityConfig: ProximityConfig;
  onClose: () => void;
  onAddStamp?: (customerId: string, delta: number) => void;
  onRedeemReward?: (customerId: string) => void;
  canStamp?: boolean;
}

export function PrintableLoyaltyCardModal({
  customer,
  loyaltySettings,
  proximityConfig,
  onClose,
  onAddStamp,
  onRedeemReward,
  canStamp = false,
}: PrintableLoyaltyCardModalProps) {
  const [copied, setCopied] = useState(false);
  const cardCode = getLoyaltyCardCode(customer);
  const qrPayload = getLoyaltyQrPayload(customer);
  const goal = loyaltySettings.stampsGoal;
  const remaining = Math.max(0, goal - customer.stamps);
  const canRedeem = customer.stamps >= goal;
  const slots = Array.from({ length: goal });

  const shareMessage = canRedeem
    ? `Parabéns, ${customer.name.split(' ')[0]}! Seu Cartão Fidelidade Avulso (${cardCode}) no ${proximityConfig.shopName} completou ${goal}/${goal} lavagens e liberou: ${loyaltySettings.rewardLabel}! Apresente este código na loja para resgatar.`
    : `Olá, ${customer.name.split(' ')[0]}! Aqui está o código do seu Cartão Fidelidade Avulso no ${proximityConfig.shopName}: *${cardCode}* (${customer.plate}). Saldo atual: ${customer.stamps}/${goal} lavagens — faltam ${remaining} para ganhar ${loyaltySettings.rewardLabel}! Apresente para escanear a cada lavagem.`;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(cardCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-card-modal-title"
    >
      <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="no-print flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-slate-700" />
            <h2 id="qr-card-modal-title" className="font-display text-base font-semibold text-slate-900">
              Cartão Fidelidade Escaneável
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 cursor-pointer"
            aria-label="Fechar cartão"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Printable Scannable Card */}
        <div className="receipt-print-area p-6 sm:p-8 bg-white space-y-5">
          <div className="rounded-2xl border-2 border-slate-900 p-5 sm:p-6 space-y-5 bg-white">
            {/* Top row */}
            <div className="flex items-start justify-between gap-4 border-b border-dashed border-slate-300 pb-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {proximityConfig.shopName} · {customer.planId ? 'Membro do Clube' : 'Cliente Avulso'}
                </p>
                <h3 className="font-display text-xl font-semibold text-slate-900 mt-1 truncate">
                  {customer.name}
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {customer.vehicleModel} · <span className="font-mono font-semibold text-slate-900">{customer.plate}</span>
                </p>
                <p className="font-mono text-xs font-semibold text-slate-900 mt-2 bg-slate-100 px-2.5 py-1 rounded-md inline-block tabular-nums">
                  {cardCode}
                </p>
              </div>
              <div className="flex flex-col items-center shrink-0">
                <ScannableQrImage
                  value={qrPayload}
                  size={240}
                  className="w-24 h-24 rounded-lg border border-slate-200 bg-white p-1"
                  alt={`QR Code do cartão de ${customer.name}`}
                />
                <span className="text-[10px] text-slate-500 mt-1">
                  Escaneie na loja
                </span>
              </div>
            </div>

            {/* 10 Wash Stamp Grid */}
            <div>
              <div className="flex items-center justify-between text-xs mb-3">
                <span className="font-semibold text-slate-900">
                  Carimbos de lavagem ({goal}ª lavagem grátis)
                </span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {customer.stamps}/{goal}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-2.5">
                {slots.map((_, idx) => {
                  const filled = idx < customer.stamps;
                  const isRewardSlot = idx === goal - 1;
                  return (
                    <div
                      key={idx}
                      className={`aspect-square rounded-xl flex flex-col items-center justify-center border ${
                        filled
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : isRewardSlot
                            ? 'bg-emerald-50 border-emerald-400 border-dashed text-emerald-700'
                            : 'bg-slate-50 border-slate-300 text-slate-400'
                      }`}
                    >
                      {isRewardSlot ? (
                        <Gift className="w-4 h-4" />
                      ) : (
                        <Droplets className={`w-4 h-4 ${filled ? 'fill-white/30' : ''}`} />
                      )}
                      <span className="font-mono text-[10px] font-semibold mt-0.5 tabular-nums">
                        {isRewardSlot ? `${idx + 1}ª★` : idx + 1}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer reward line */}
            <div className="border-t border-dashed border-slate-300 pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs text-slate-600">
              <span>
                Prêmio: <strong className="text-slate-900">{loyaltySettings.rewardLabel}</strong>
              </span>
              <span className="font-mono text-[11px] text-slate-500">
                {proximityConfig.cnpj ? `CNPJ: ${proximityConfig.cnpj}` : proximityConfig.shopName}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-center text-slate-500">
            Apresente este QR Code a cada lavagem no {proximityConfig.shopName} para validar o selo. Ao completar {goal} lavagens, sua recompensa é liberada na hora.
          </p>
        </div>

        {/* Action Buttons */}
        <div className="no-print px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2.5">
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
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copied ? 'Copiado' : 'Copiar código'}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canStamp && onAddStamp && !canRedeem && (
              <button
                type="button"
                onClick={() => onAddStamp(customer.id, 1)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-500 cursor-pointer"
              >
                +1 Selo agora
              </button>
            )}
            {canStamp && onRedeemReward && canRedeem && (
              <button
                type="button"
                onClick={() => onRedeemReward(customer.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 cursor-pointer"
              >
                <Gift className="w-3.5 h-3.5" />
                Resgatar prêmio
              </button>
            )}
            <a
              href={buildWhatsAppUrl(customer.phone, shareMessage)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
