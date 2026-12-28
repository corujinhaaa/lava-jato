import { useState } from 'react';
import {
  Download,
  ExternalLink,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'hero' | 'header' | 'banner';
  className?: string;
}

export function PWAInstallButton({
  variant = 'hero',
  className = '',
}: PWAInstallButtonProps) {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isAndroid,
    isInAppBrowser,
    canShowInstall,
    install,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || !canShowInstall) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === 'banner' ? (
        <section
          className={`rounded-2xl bg-slate-900 text-white p-4 sm:p-5 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm ${className}`}
          aria-label="Instalar aplicativo Coruja Lava Jato"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="Ícone Coruja Lava Jato"
              className="w-12 h-12 rounded-xl border border-sky-400/40 shrink-0"
            />
            <div className="min-w-0">
              <p className="font-display text-base font-semibold text-white leading-tight">
                Coruja Lava Jato no seu celular
              </p>
              <p className="text-xs sm:text-sm text-slate-300 mt-0.5 leading-snug">
                {isInstallable
                  ? 'Instale em tela cheia para acesso rápido e fila da rampa em 1 toque.'
                  : isInAppBrowser
                    ? 'Abra no Chrome ou Safari para instalar na tela inicial.'
                    : 'Adicione à tela inicial do celular para abrir como aplicativo.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClick}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 py-3 rounded-xl bg-sky-500 text-slate-950 text-sm sm:text-base font-bold hover:bg-sky-400 active:scale-[0.99] transition whitespace-nowrap shrink-0 cursor-pointer w-full sm:w-auto"
          >
            <Download className="w-5 h-5 shrink-0" />
            <span>{isInstallable ? 'Instalar App' : 'Como Instalar'}</span>
          </button>
        </section>
      ) : variant === 'header' ? (
        <button
          type="button"
          onClick={handleClick}
          className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 sm:px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 active:scale-[0.98] transition whitespace-nowrap shrink-0 cursor-pointer ${className}`}
          aria-label="Instalar App Coruja Lava Jato"
        >
          <Download className="w-4 h-4 shrink-0" />
          <span className="sm:hidden">Instalar</span>
          <span className="hidden sm:inline">Instalar App</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className={`inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-3 rounded-xl bg-sky-500 text-slate-950 text-sm font-bold hover:bg-sky-400 active:scale-[0.99] transition shadow-sm whitespace-nowrap shrink-0 cursor-pointer ${className}`}
        >
          <Download className="w-5 h-5 shrink-0" />
          <span>Instalar App</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/apple-touch-icon.png"
                  alt="Ícone Coruja Lava Jato"
                  className="w-12 h-12 rounded-xl border border-slate-200 shrink-0"
                />
                <div>
                  <h3
                    id="pwa-install-guide-title"
                    className="font-display text-lg font-semibold text-slate-900 leading-tight"
                  >
                    {isIOS
                      ? 'Instalar no iPhone / iPad'
                      : isAndroid
                        ? 'Instalar no Android'
                        : 'Instalar no celular'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Abra em tela cheia como aplicativo
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-2 -mr-2 -mt-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                aria-label="Fechar instruções"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isInAppBrowser && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 leading-relaxed flex items-start gap-2">
                <ExternalLink className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  Você abriu dentro do navegador do WhatsApp ou Instagram. Toque no menu{' '}
                  <strong>⋮</strong> (ou ícone de navegador) e escolha{' '}
                  <strong>Abrir no {isIOS ? 'Safari' : 'Chrome'}</strong> para liberar a instalação.
                </span>
              </div>
            )}

            {isIOS ? (
              <ol className="space-y-3 text-sm text-slate-700">
                <li className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-full bg-sky-100 text-sky-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span className="leading-relaxed">
                    Toque no ícone{' '}
                    <strong className="inline-flex items-center gap-1 text-slate-900">
                      <Share className="w-4 h-4 text-sky-600" />
                      Compartilhar
                    </strong>{' '}
                    na barra do Safari.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-full bg-sky-100 text-sky-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span className="leading-relaxed">
                    Role para baixo e toque em{' '}
                    <strong className="inline-flex items-center gap-1 text-slate-900">
                      <PlusSquare className="w-4 h-4 text-sky-600" />
                      Adicionar à Tela de Início
                    </strong>
                    .
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-full bg-sky-100 text-sky-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span className="leading-relaxed">
                    Confirme em <strong className="text-slate-900">Adicionar</strong> para ter o{' '}
                    <strong className="inline-flex items-center gap-1 text-slate-900">
                      <Smartphone className="w-4 h-4 text-sky-600" />
                      Coruja Lava Jato
                    </strong>{' '}
                    na tela inicial.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-3 text-sm text-slate-700">
                <li className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-full bg-sky-100 text-sky-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span className="leading-relaxed">
                    No Chrome, toque nos três pontinhos{' '}
                    <strong className="inline-flex items-center gap-0.5 text-slate-900">
                      <MoreVertical className="w-4 h-4 text-sky-600" />
                      Menu
                    </strong>{' '}
                    no canto superior direito.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-full bg-sky-100 text-sky-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span className="leading-relaxed">
                    Toque em{' '}
                    <strong className="text-slate-900">Instalar aplicativo</strong> ou{' '}
                    <strong className="text-slate-900">Adicionar à tela inicial</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="w-7 h-7 rounded-full bg-sky-100 text-sky-700 font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span className="leading-relaxed">
                    Confirme em <strong className="text-slate-900">Instalar</strong> e o ícone{' '}
                    <strong className="text-slate-900">Coruja Lava Jato</strong> aparece junto dos seus apps.
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[48px] rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
}
