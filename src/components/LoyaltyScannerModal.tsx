import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  Droplets,
  Gift,
  Plus,
  QrCode,
  Search,
  X,
} from 'lucide-react';
import type { Customer, LoyaltySettings } from '../types/lavajato';
import {
  findCustomerByScannedCode,
  getLoyaltyCardCode,
} from '../utils/geo';

interface LoyaltyScannerModalProps {
  customers: Customer[];
  loyaltySettings: LoyaltySettings;
  onClose: () => void;
  onAddStamp: (customerId: string, delta: number) => void;
  onRedeemReward: (customerId: string) => void;
  onOpenCard: (customerId: string) => void;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
}

export function LoyaltyScannerModal({
  customers,
  loyaltySettings,
  onClose,
  onAddStamp,
  onRedeemReward,
  onOpenCard,
}: LoyaltyScannerModalProps) {
  const [codeInput, setCodeInput] = useState('');
  const [matchedCustomerId, setMatchedCustomerId] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraNote, setCameraNote] = useState<string | null>(null);
  const [lastStampedFeedback, setLastStampedFeedback] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const playTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const matchedCustomer = matchedCustomerId
    ? customers.find((c) => c.id === matchedCustomerId) ?? null
    : null;

  const stopCamera = () => {
    if (playTimerRef.current !== null) {
      window.clearTimeout(playTimerRef.current);
      playTimerRef.current = null;
    }
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (mountedRef.current) {
      setCameraActive(false);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, []);

  const handleMatchCode = (raw: string) => {
    setScanError(null);
    setLastStampedFeedback(null);
    const found = findCustomerByScannedCode(raw, customers);
    if (!found) {
      setMatchedCustomerId(null);
      setScanError(`Nenhum cartão encontrado para "${raw.trim()}". Confira o código ou placa.`);
      return;
    }
    setMatchedCustomerId(found.id);
    setCodeInput(getLoyaltyCardCode(found));
  };

  const handleStartCamera = async () => {
    setCameraNote(null);
    setScanError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraNote(
        'Câmera não disponível neste navegador. Use um leitor USB ou digite o código/placa abaixo.'
      );
      return;
    }

    const BarcodeDetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts?: { formats: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setCameraActive(true);

      playTimerRef.current = window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {
            // Autoplay may be deferred
          });
        }
      }, 60);

      if (!BarcodeDetectorCtor) {
        setCameraNote(
          'Câmera ligada, mas este navegador não suporta leitura automática de QR Code. Aponte para conferir visualmente ou digite o código/placa abaixo.'
        );
        return;
      }

      const detector = new BarcodeDetectorCtor({ formats: ['qr_code'] });
      timerRef.current = window.setInterval(() => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        detector
          .detect(videoRef.current)
          .then((codes) => {
            if (!mountedRef.current) return;
            const first = codes.find((c) => c.rawValue)?.rawValue;
            if (first) {
              stopCamera();
              handleMatchCode(first);
            }
          })
          .catch(() => {
            // Ignore frame decode errors
          });
      }, 450);
    } catch {
      if (mountedRef.current) {
        setCameraActive(false);
        setCameraNote(
          'Permissão de câmera negada ou sem câmera conectada. Digite o código do cartão ou placa do veículo abaixo.'
        );
      }
    }
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    handleMatchCode(codeInput);
  };

  const goal = loyaltySettings.stampsGoal;
  const canRedeem = matchedCustomer !== null && matchedCustomer.stamps >= goal;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scanner-modal-title"
    >
      <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-slate-700" />
            <h2 id="scanner-modal-title" className="font-display text-base font-semibold text-slate-900">
              Escanear Cartão Fidelidade
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 cursor-pointer"
            aria-label="Fechar scanner"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Camera toggle & live preview */}
          <div className="space-y-3">
            {cameraActive ? (
              <div className="relative rounded-xl overflow-hidden bg-slate-950 aspect-video border border-slate-800">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-40 h-40 rounded-2xl border-2 border-emerald-400/90" />
                </div>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/90 text-white text-xs font-semibold cursor-pointer"
                >
                  <CameraOff className="w-3.5 h-3.5" />
                  Parar câmera
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleStartCamera}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                Ativar câmera para ler QR Code
              </button>
            )}

            {cameraNote && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">
                {cameraNote}
              </p>
            )}
          </div>

          {/* Code / USB Scanner / Plate Input */}
          <form onSubmit={handleSubmitForm} className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Ou use leitor USB / digite código do cartão ou placa
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  autoFocus
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder="CRJ-AVU-... ou ABC-1D23"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-lg font-mono uppercase focus:outline-none focus:border-sky-600"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2.5 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-500 cursor-pointer shrink-0"
              >
                Validar
              </button>
            </div>
          </form>

          {scanError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {scanError}
            </p>
          )}

          {/* Quick walk-in pick list if no scan yet */}
          {!matchedCustomer && (
            <div className="border-t border-slate-100 pt-4 space-y-2">
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                Acesso rápido — Clientes avulsos
              </p>
              <div className="divide-y divide-slate-100 max-h-40 overflow-y-auto border border-slate-200 rounded-xl">
                {customers
                  .filter((c) => c.planId === null)
                  .slice(0, 6)
                  .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleMatchCode(getLoyaltyCardCode(c))}
                      className="w-full px-3.5 py-2.5 text-left flex items-center justify-between hover:bg-slate-50 cursor-pointer text-xs"
                    >
                      <span className="min-w-0">
                        <strong className="text-slate-900 block truncate">{c.name}</strong>
                        <span className="font-mono text-slate-500">{c.plate}</span>
                      </span>
                      <span className="font-mono font-semibold text-slate-700 tabular-nums shrink-0 ml-2">
                        {c.stamps}/{goal} selos
                      </span>
                    </button>
                  ))}
              </div>
            </div>
          )}

          {/* Matched Customer Stamp Controls */}
          {matchedCustomer && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Cartão localizado ({matchedCustomer.planId ? 'Clube' : 'Avulso'})
                  </p>
                  <h3 className="font-display text-lg font-semibold text-slate-900 mt-0.5 truncate">
                    {matchedCustomer.name}
                  </h3>
                  <p className="text-xs text-slate-600">
                    {matchedCustomer.vehicleModel} ·{' '}
                    <span className="font-mono font-semibold">{matchedCustomer.plate}</span>
                  </p>
                </div>
                <span className="font-mono text-lg font-semibold text-slate-900 tabular-nums shrink-0">
                  {matchedCustomer.stamps}/{goal}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-2">
                {Array.from({ length: goal }).map((_, idx) => {
                  const filled = idx < matchedCustomer.stamps;
                  const isReward = idx === goal - 1;
                  return (
                    <div
                      key={idx}
                      className={`py-2 rounded-lg flex flex-col items-center justify-center border text-[10px] font-mono font-semibold ${
                        filled
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : isReward
                            ? 'bg-emerald-50 border-emerald-400 border-dashed text-emerald-700'
                            : 'bg-white border-slate-200 text-slate-400'
                      }`}
                    >
                      {isReward ? (
                        <Gift className="w-3.5 h-3.5" />
                      ) : (
                        <Droplets className="w-3.5 h-3.5" />
                      )}
                      <span>{idx + 1}</span>
                    </div>
                  );
                })}
              </div>

              {lastStampedFeedback && (
                <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                  {lastStampedFeedback}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                {canRedeem ? (
                  <button
                    type="button"
                    onClick={() => {
                      onRedeemReward(matchedCustomer.id);
                      setLastStampedFeedback(
                        `Prêmio "${loyaltySettings.rewardLabel}" resgatado! Novo cartão 0/${goal} iniciado.`
                      );
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-500 cursor-pointer"
                  >
                    <Gift className="w-4 h-4" />
                    Resgatar {goal}ª lavagem grátis
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const next = Math.min(goal, matchedCustomer.stamps + 1);
                      onAddStamp(matchedCustomer.id, 1);
                      setLastStampedFeedback(
                        next >= goal
                          ? `Carimbado! ${matchedCustomer.name} completou ${goal}/${goal} e liberou ${loyaltySettings.rewardLabel}!`
                          : `Selo registrado! Agora ${matchedCustomer.name} tem ${next}/${goal} lavagens.`
                      );
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Carimbar lavagem (+1 selo)
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    onOpenCard(matchedCustomer.id);
                  }}
                  className="px-3.5 py-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  Ver cartão QR
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
