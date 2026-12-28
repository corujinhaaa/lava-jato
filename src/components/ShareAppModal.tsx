import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  MessageCircle,
  Printer,
  Share2,
  Smartphone,
  X,
} from 'lucide-react';
import type { Customer, ProximityConfig } from '../types/lavajato';
import { buildWhatsAppUrl } from '../utils/geo';

interface ShareAppModalProps {
  open: boolean;
  onClose: () => void;
  proximityConfig: ProximityConfig;
  customers: Customer[];
}

export function ShareAppModal({
  open,
  onClose,
  proximityConfig,
  customers,
}: ShareAppModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customPhone, setCustomPhone] = useState<string>('');
  const [printMode, setPrintMode] = useState(false);

  const clientUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/cliente` : '/cliente';
  const shopName = proximityConfig.shopName || 'Coruja Lava Jato';

  useEffect(() => {
    if (!open) return;
    let active = true;
    QRCode.toDataURL(clientUrl, {
      width: 480,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, clientUrl]);

  useEffect(() => {
    if (!printMode) return;
    const handleAfterPrint = () => setPrintMode(false);
    window.addEventListener('afterprint', handleAfterPrint);
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, [printMode]);

  if (!open) return null;

  const inviteMessage = [
    `🚗 *Baixe o aplicativo do ${shopName}!*`,
    '',
    `Por ele você consegue:`,
    `• Ver *ao vivo se a rampa está livre* e quantos carros estão na vez`,
    `• Acompanhar seu *cartão fidelidade* e recibos`,
    `• Agendar sua lavagem sem fila`,
    '',
    `📲 *Acesse aqui:* ${clientUrl}`,
    `_(Entre com seu WhatsApp e a placa do veículo)_`,
    '',
    `*Como instalar no celular:*`,
    `• *Android (Chrome):* toque em ⋮ → *Instalar aplicativo*`,
    `• *iPhone (Safari):* toque em *Compartilhar* → *Adicionar à Tela de Início*`,
  ].join('\n');

  const groupBroadcastMessage = [
    `📢 *${shopName.toUpperCase()} — FILA AO VIVO NO CELULAR!*`,
    '',
    `Antes de sair de casa, confira se a rampa de lavagem está livre e veja quantos carros estão na vez:`,
    `👉 ${clientUrl}`,
    '',
    `Dica: abra no *Chrome* (Android) ou *Safari* (iPhone) e salve na tela inicial para virar aplicativo!`,
  ].join('\n');

  const copyText = (text: string, marker: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {
        // Clipboard may be blocked in restricted contexts
      });
    }
    setCopiedKey(marker);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === marker ? null : prev));
    }, 2200);
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${shopName} — Área do Cliente`,
          text: `Acompanhe a rampa ao vivo, fidelidade e agendamentos do ${shopName}!`,
          url: clientUrl,
        });
        return;
      } catch {
        // User cancelled or share blocked — fallback to copy
      }
    }
    copyText(inviteMessage, 'native');
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `qr-code-${shopName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-cliente.png`;
    link.click();
  };

  const handlePrintPoster = () => {
    setPrintMode(true);
    window.setTimeout(() => {
      window.print();
    }, 100);
  };

  const chosenCustomer = customers.find((c) => c.id === selectedCustomerId);
  const targetPhone = (chosenCustomer?.phone ?? customPhone).trim();
  const canSendWhatsApp = targetPhone.replace(/\D/g, '').length >= 8;
  const personalizedInvite = chosenCustomer
    ? `Olá, ${chosenCustomer.name.split(' ')[0]}!\n\n${inviteMessage}`
    : inviteMessage;
  const whatsappUrl = canSendWhatsApp
    ? buildWhatsAppUrl(targetPhone, personalizedInvite)
    : '#';

  const canUseNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  if (printMode) {
    return (
      <div className="fixed inset-0 z-[100] bg-white flex flex-col items-center justify-center p-10 text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-sky-700">
          Aplicativo Oficial
        </p>
        <h1 className="font-display text-4xl font-bold text-slate-950 mt-2">
          {shopName}
        </h1>
        <p className="text-lg text-slate-600 mt-2 max-w-md">
          Aponte a câmera do celular para ver <strong>se a rampa está livre agora</strong>, seu cartão fidelidade e agendar sua lavagem!
        </p>
        {qrDataUrl && (
          <img
            src={qrDataUrl}
            alt={`QR Code do aplicativo ${shopName}`}
            className="w-72 h-72 my-8 border-4 border-slate-900 rounded-3xl p-3 bg-white"
          />
        )}
        <p className="font-mono text-base font-semibold text-slate-800 break-all max-w-lg">
          {clientUrl}
        </p>
        <p className="text-sm text-slate-500 mt-4">
          Android (Chrome): Menu ⋮ → Instalar aplicativo &nbsp;·&nbsp; iPhone (Safari): Compartilhar → Adicionar à Tela de Início
        </p>
        <button
          type="button"
          onClick={() => setPrintMode(false)}
          className="mt-8 px-6 py-3 rounded-xl bg-slate-900 text-white text-sm font-semibold print:hidden cursor-pointer"
        >
          Voltar ao aplicativo
        </button>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-app-title"
      onClick={onClose}
    >
      <div
        className="bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-sky-700 text-white flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="share-app-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900 truncate"
              >
                Enviar App para Celulares
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                QR Code de balcão, link do cliente e instalação fácil
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 overflow-y-auto">
          {/* QR Code + Counter Poster */}
          <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row items-center gap-4">
            <div className="w-36 h-36 rounded-2xl bg-white border border-slate-200 p-2 shrink-0 flex items-center justify-center">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR Code para instalar ${shopName}`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <span className="text-xs text-slate-400">Gerando QR...</span>
              )}
            </div>
            <div className="flex-1 min-w-0 text-center sm:text-left space-y-2.5">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-900">
                  QR Code do Cliente (pronto para balcão)
                </h3>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Quem apontar a câmera cai direto na <strong>Área do Cliente</strong> com a{' '}
                  <strong>rampa ao vivo</strong>, sem ver o painel do dono.
                </p>
              </div>
              <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                <button
                  type="button"
                  onClick={handlePrintPoster}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimir cartaz
                </button>
                <button
                  type="button"
                  onClick={handleDownloadQr}
                  disabled={!qrDataUrl}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Baixar PNG
                </button>
              </div>
            </div>
          </section>

          {/* Copy / Native Share Link */}
          <section className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              Link exclusivo para enviar aos clientes
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                value={clientUrl}
                className="flex-1 min-w-0 min-h-[42px] px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700"
              />
              <div className="flex gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copyText(clientUrl, 'url')}
                  className="flex-1 sm:flex-none min-h-[42px] px-3.5 rounded-xl bg-sky-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-sky-800 cursor-pointer"
                >
                  {copiedKey === 'url' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedKey === 'url' ? 'Copiado!' : 'Copiar link'}
                </button>
                {canUseNativeShare && (
                  <button
                    type="button"
                    onClick={() => void handleNativeShare()}
                    className="flex-1 sm:flex-none min-h-[42px] px-3.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-slate-50 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Enviar
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Send on WhatsApp */}
          <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wide text-emerald-900 flex items-center gap-1.5">
              <MessageCircle className="w-4 h-4" />
              Enviar convite pronto no WhatsApp
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={selectedCustomerId}
                onChange={(e) => {
                  setSelectedCustomerId(e.target.value);
                  if (e.target.value) setCustomPhone('');
                }}
                className="min-h-[42px] px-3 py-2 rounded-xl border border-emerald-200 bg-white text-xs text-slate-800"
              >
                <option value="">Escolher cliente cadastrado...</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.plate})
                  </option>
                ))}
              </select>
              <input
                type="tel"
                value={customPhone}
                onChange={(e) => {
                  setCustomPhone(e.target.value);
                  if (selectedCustomerId) setSelectedCustomerId('');
                }}
                placeholder="Ou digite um WhatsApp (DDD)"
                className="min-h-[42px] px-3 py-2 rounded-xl border border-emerald-200 bg-white text-xs font-mono text-slate-800"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              {canSendWhatsApp ? (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                >
                  <MessageCircle className="w-4 h-4" />
                  Abrir WhatsApp com convite
                </a>
              ) : (
                <span className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-emerald-200/70 text-emerald-900/60 text-xs font-semibold">
                  <MessageCircle className="w-4 h-4" />
                  Escolha um cliente ou digite o número
                </span>
              )}

              <button
                type="button"
                onClick={() => copyText(groupBroadcastMessage, 'group')}
                className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-emerald-300 bg-white text-emerald-900 text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
              >
                {copiedKey === 'group' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedKey === 'group' ? 'Texto copiado!' : 'Copiar msg p/ grupos'}
              </button>
            </div>
          </section>

          {/* Simple Install Guide */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-slate-200 p-3.5 space-y-1">
              <p className="font-semibold text-slate-900">No Android (Chrome)</p>
              <p className="text-slate-600 leading-relaxed">
                Abra o link no Chrome → toque nos <strong>3 pontinhos (⋮)</strong> →{' '}
                <strong>Instalar aplicativo</strong>.
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 p-3.5 space-y-1">
              <p className="font-semibold text-slate-900">No iPhone (Safari)</p>
              <p className="text-slate-600 leading-relaxed">
                Abra o link no Safari → toque em <strong>Compartilhar</strong> →{' '}
                <strong>Adicionar à Tela de Início</strong>.
              </p>
            </div>
          </section>

          <p className="text-[11px] text-slate-500 leading-relaxed text-center">
            Dica: peça para abrirem fora do navegador interno do WhatsApp/Instagram se o botão de instalar não aparecer. Para o seu celular de dono, instale pelo endereço principal (<span className="font-mono">/admin</span>).
          </p>
        </div>
      </div>
    </div>
  );
}
