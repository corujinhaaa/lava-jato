import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { Appointment } from '../types/lavajato';
import { formatCurrencyBRL, formatDateBR } from '../utils/geo';

export interface ActiveMercadoPagoPix {
  paymentId: string;
  amount: number;
  remainingAmount: number;
  totalPrice: number;
  service: string;
  date: string;
  time: string;
  arrivalDeadlineTime: string;
  qrCode: string;
  qrCodeBase64: string;
  ticketUrl?: string;
  expiresAt?: string;
}

interface MercadoPagoPixModalProps {
  pix: ActiveMercadoPagoPix;
  auth: { customerId: string; phone: string; plate: string };
  onApproved: (appointment: Appointment) => void;
  onClose: () => void;
}

function sanitizeBase64Png(raw: string): string | null {
  const cleaned = raw.replace(/\s+/g, '');
  if (!cleaned || !/^[A-Za-z0-9+/=]+$/.test(cleaned)) return null;
  return `data:image/png;base64,${cleaned}`;
}

export function MercadoPagoPixModal({
  pix,
  auth,
  onApproved,
  onClose,
}: MercadoPagoPixModalProps) {
  const [status, setStatus] = useState<string>('pending');
  const [checking, setChecking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const qrDataUrl = useMemo(
    () => sanitizeBase64Png(pix.qrCodeBase64),
    [pix.qrCodeBase64]
  );

  const safeTicketUrl = useMemo(() => {
    if (!pix.ticketUrl) return null;
    try {
      const u = new URL(pix.ticketUrl);
      return u.protocol === 'https:' ? u.toString() : null;
    } catch {
      return null;
    }
  }, [pix.ticketUrl]);

  const remainingSeconds = useMemo(() => {
    if (!pix.expiresAt) return null;
    const diff = Math.floor((new Date(pix.expiresAt).getTime() - nowMs) / 1000);
    return Math.max(0, diff);
  }, [pix.expiresAt, nowMs]);

  const checkStatus = async (manual = false) => {
    if (manual) setChecking(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/public/payments/mercadopago/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentId: pix.paymentId,
          customerId: auth.customerId,
          phone: auth.phone,
          plate: auth.plate,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        status?: string;
        appointment?: Appointment | null;
        error?: string;
      };
      if (!res.ok) {
        if (manual) setErrorMsg(body.error ?? 'Não foi possível verificar agora.');
        return;
      }
      if (body.status) setStatus(body.status);
      if (body.status === 'approved' && body.appointment) {
        onApproved(body.appointment);
      }
    } catch {
      if (manual) setErrorMsg('Sem conexão. Tente verificar novamente.');
    } finally {
      if (manual) setChecking(false);
    }
  };

  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    if (status === 'approved' || status === 'cancelled' || status === 'rejected') return;
    const poll = window.setInterval(() => {
      void checkStatus(false);
    }, 4000);
    return () => window.clearInterval(poll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pix.paymentId, status]);

  const handleCopy = async () => {
    if (!pix.qrCode) return;
    try {
      await navigator.clipboard.writeText(pix.qrCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg('Copie manualmente o código abaixo.');
    }
  };

  const formattedCountdown =
    remainingSeconds !== null
      ? `${String(Math.floor(remainingSeconds / 60)).padStart(2, '0')}:${String(remainingSeconds % 60).padStart(2, '0')}`
      : null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-emerald-700" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Pagar sinal de 50% (PIX)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar pagamento PIX"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {status === 'approved' ? (
            <div className="text-center py-6 space-y-3">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
              <h3 className="font-display text-lg font-semibold text-slate-900">
                Pagamento confirmado!
              </h3>
              <p className="text-sm text-slate-600">
                Seu agendamento de <strong>{pix.service}</strong> está garantido para{' '}
                <strong>
                  {formatDateBR(pix.date)} às {pix.time}
                </strong>
                . Chegue até <strong>{pix.arrivalDeadlineTime}</strong> (tolerância de 15 min).
              </p>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 cursor-pointer"
              >
                Concluir
              </button>
            </div>
          ) : (
            <>
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs space-y-1">
                <p className="font-semibold text-slate-900">{pix.service}</p>
                <p className="text-slate-600">
                  {formatDateBR(pix.date)} às {pix.time} · Tolerância até{' '}
                  <strong>{pix.arrivalDeadlineTime}</strong> (15 min)
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-slate-200 mt-2">
                  <span className="text-slate-600">Sinal obrigatório (50%)</span>
                  <span className="font-mono text-base font-bold text-emerald-700">
                    {formatCurrencyBRL(pix.amount)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Restante no lava jato: {formatCurrencyBRL(pix.remainingAmount)} · Total:{' '}
                  {formatCurrencyBRL(pix.totalPrice)}
                </p>
              </div>

              {qrDataUrl ? (
                <div className="flex justify-center bg-white border border-slate-200 rounded-xl p-3">
                  <img
                    src={qrDataUrl}
                    alt="QR Code PIX Mercado Pago"
                    className="w-52 h-52 object-contain"
                  />
                </div>
              ) : (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900">
                  QR Code visual indisponível — utilize o código PIX Copia e Cola abaixo.
                </div>
              )}

              {pix.qrCode && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-700">
                    PIX Copia e Cola
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      readOnly
                      value={pix.qrCode}
                      className="flex-1 px-2.5 py-2 text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                    />
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 shrink-0 cursor-pointer"
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copied ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-slate-600 bg-emerald-50/70 border border-emerald-200 rounded-xl px-3 py-2.5">
                <span className="inline-flex items-center gap-1.5 font-medium text-emerald-900">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
                  Aguardando confirmação do banco...
                </span>
                {formattedCountdown && (
                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-emerald-800">
                    <Clock className="w-3 h-3" />
                    {formattedCountdown}
                  </span>
                )}
              </div>

              {(status === 'rejected' || status === 'cancelled' || status === 'amount_mismatch') && (
                <div className="bg-rose-50 border border-rose-200 rounded-xl px-3 py-2 text-xs text-rose-800">
                  Pagamento não aprovado ({status}). Feche esta janela e gere um novo PIX.
                </div>
              )}

              {errorMsg && (
                <p className="text-xs text-rose-700 font-medium">{errorMsg}</p>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={checking}
                  onClick={() => void checkStatus(true)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                  Já paguei, verificar
                </button>
                {safeTicketUrl && (
                  <a
                    href={safeTicketUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Abrir
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <p className="flex items-center gap-1.5 text-[11px] text-slate-500 leading-snug">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                Confirmação automática pelo Mercado Pago. Sem pagamento confirmado, o
                horário não é reservado. Em caso de atraso acima de 15 min, o sinal de
                50% é retido.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
