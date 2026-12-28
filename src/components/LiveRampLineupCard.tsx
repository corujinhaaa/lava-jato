import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Car,
  CheckCircle2,
  Clock,
  Crown,
  Droplets,
  RefreshCw,
} from 'lucide-react';
import type {
  Appointment,
  Customer,
  PublicQueueItem,
  PublicQueueSnapshot,
  SubscriptionPlan,
} from '../types/lavajato';
import { formatTodayISO } from '../utils/geo';
import { sortAppointmentsByPriority, sortPlansByPriority } from '../utils/plans';

function maskPlateClient(raw: string): string {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9-]/g, '');
  const alnum = clean.replace(/-/g, '');
  if (alnum.length < 4) return '•••';
  return `${alnum.slice(0, 3)}-••${alnum.slice(-2)}`;
}

/** Builds the exact same anonymized queue snapshot locally for instant ADM/preview updates */
export function buildLocalQueueSnapshot(params: {
  date?: string;
  appointments: Appointment[];
  customers: Customer[];
  plans: SubscriptionPlan[];
  currentCustomerId?: string;
}): PublicQueueSnapshot {
  const dateISO = params.date ?? formatTodayISO();
  const rankedPlans = sortPlansByPriority(params.plans);
  const getPlanLabel = (planId: string | null | undefined): string | undefined => {
    if (!planId) return undefined;
    return rankedPlans.find((p) => p.id === planId)?.name;
  };

  const todayValid = params.appointments.filter(
    (a) => a.date === dateISO && a.status !== 'Cancelado'
  );
  const sorted = sortAppointmentsByPriority(
    todayValid,
    params.customers,
    params.plans
  );

  const washing = sorted.filter((a) => a.status === 'Em lavagem');
  const waiting = sorted.filter(
    (a) => a.status === 'Confirmado' || a.status === 'Pendente'
  );
  const done = sorted.filter((a) => a.status === 'Concluído');

  const toItem = (a: Appointment, position: number): PublicQueueItem => {
    const cust = params.customers.find((c) => c.id === a.customerId);
    const effectivePlanId =
      a.priorityPlanId !== undefined ? a.priorityPlanId : (cust?.planId ?? null);
    return {
      position,
      status: a.status as PublicQueueItem['status'],
      vehicleSummary:
        a.vehicleLabel?.trim() || a.vehicleCategory?.toUpperCase() || 'Veículo',
      plateMasked: maskPlateClient(a.plate || ''),
      time: a.time || '--:--',
      vipFastTrack: Boolean(a.vipFastTrack),
      isOwnVehicle: Boolean(
        params.currentCustomerId && a.customerId === params.currentCustomerId
      ),
      planLabel: getPlanLabel(effectivePlanId),
    };
  };

  const washingItems = washing.map((a) => toItem(a, 0));
  const waitingItems = waiting.map((a, idx) => toItem(a, idx + 1));

  let myPosition: number | null = null;
  if (params.currentCustomerId) {
    if (washing.some((a) => a.customerId === params.currentCustomerId)) {
      myPosition = 0;
    } else {
      const idx = waiting.findIndex((a) => a.customerId === params.currentCustomerId);
      if (idx >= 0) myPosition = idx + 1;
    }
  }

  const activeCount = washing.length;
  const waitingCount = waiting.length;
  const doneCount = done.length;

  return {
    date: dateISO,
    updatedAt: new Date().toISOString(),
    rampFree: activeCount === 0,
    activeCount,
    waitingCount,
    doneCount,
    totalToday: activeCount + waitingCount + doneCount,
    estimatedWaitMinutes:
      activeCount === 0 && waitingCount === 0
        ? 0
        : activeCount * 20 + waitingCount * 35,
    currentWash: washingItems[0] ?? null,
    lineup: [...washingItems, ...waitingItems],
    myPosition,
  };
}

function formatHourMinute(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function formatWaitLabel(minutes: number): string {
  if (minutes <= 0) return 'Sem espera';
  if (minutes < 60) return `~${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `~${h}h` : `~${h}h${String(m).padStart(2, '0')}`;
}

interface LiveRampLineupCardProps {
  /** Pre-computed local snapshot (used in ADM Dashboard & ADM preview mode) */
  snapshot?: PublicQueueSnapshot;
  /** When true, fetches /api/public/queue every 12 seconds automatically */
  pollRemote?: boolean;
  /** Optional customer credentials for highlighting "Seu carro" on remote poll */
  publicAuth?: { phone: string; plate: string };
  variant?: 'compact' | 'full';
  /** Optional subtitle badge text (e.g. for owner dashboard preview) */
  modeLabel?: string;
}

export function LiveRampLineupCard({
  snapshot,
  pollRemote = false,
  publicAuth,
  variant = 'full',
  modeLabel,
}: LiveRampLineupCardProps) {
  const [remoteData, setRemoteData] = useState<PublicQueueSnapshot | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState(false);
  const [lastPolledAt, setLastPolledAt] = useState<string>('');
  const fetchSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const customerPhone = publicAuth?.phone ?? '';
  const customerPlate = publicAuth?.plate ?? '';

  const fetchQueue = useCallback(
    async (showSpinner = false) => {
      if (!pollRemote) return;
      const reqSeq = ++fetchSeqRef.current;
      if (showSpinner) setRefreshing(true);
      try {
        const headers: Record<string, string> = {};
        if (customerPhone && customerPlate) {
          headers['x-customer-phone'] = customerPhone;
          headers['x-customer-plate'] = customerPlate;
        }
        const dateParam = encodeURIComponent(formatTodayISO());
        const res = await fetch(`/api/public/queue?date=${dateParam}`, {
          headers,
          cache: 'no-store',
        });
        if (!res.ok) throw new Error('queue_fetch_failed');
        const json = (await res.json()) as PublicQueueSnapshot;
        if (!mountedRef.current || reqSeq !== fetchSeqRef.current) return;
        setRemoteData(json);
        setLastPolledAt(new Date().toISOString());
        setFetchError(false);
      } catch {
        if (!mountedRef.current || reqSeq !== fetchSeqRef.current) return;
        setFetchError(true);
      } finally {
        if (showSpinner && mountedRef.current && reqSeq === fetchSeqRef.current) {
          setRefreshing(false);
        }
      }
    },
    [pollRemote, customerPhone, customerPlate]
  );

  useEffect(() => {
    if (!pollRemote) return;
    void fetchQueue(false);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchQueue(false);
      }
    }, 12000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void fetchQueue(false);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [pollRemote, fetchQueue]);

  const data = pollRemote ? remoteData ?? snapshot ?? null : snapshot ?? null;

  if (!data) {
    return (
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
          <span className="flex items-center gap-2">
            <Droplets className="w-4 h-4 text-sky-600" />
            {fetchError
              ? 'Não foi possível carregar o status da rampa agora.'
              : 'Consultando fila da rampa em tempo real...'}
          </span>
          {pollRemote && (
            <button
              type="button"
              onClick={() => void fetchQueue(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Tentar
            </button>
          )}
        </div>
      </section>
    );
  }

  const timeLabel = formatHourMinute(lastPolledAt || data.updatedAt);
  const myPosition = data.myPosition;

  if (variant === 'compact') {
    return (
      <section
        className={`rounded-2xl border p-4 space-y-3 ${
          data.rampFree
            ? 'bg-emerald-50/80 border-emerald-200'
            : 'bg-amber-50/80 border-amber-200'
        }`}
        aria-live="polite"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 animate-pulse ${
                data.rampFree ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            <div className="min-w-0">
              <p
                className={`font-display text-sm font-bold leading-tight ${
                  data.rampFree ? 'text-emerald-950' : 'text-amber-950'
                }`}
              >
                {data.rampFree
                  ? 'Rampa de lavagem LIVRE agora'
                  : 'Rampa de lavagem OCUPADA agora'}
              </p>
              <p
                className={`text-[11px] mt-0.5 truncate ${
                  data.rampFree ? 'text-emerald-800' : 'text-amber-800'
                }`}
              >
                {data.rampFree
                  ? data.waitingCount === 0
                    ? 'Sem carros na vez — pode trazer o seu!'
                    : `${data.waitingCount} carro${data.waitingCount > 1 ? 's' : ''} aguardando na vez`
                  : data.currentWash
                    ? `Lavando: ${data.currentWash.vehicleSummary} (${data.currentWash.plateMasked})`
                    : `${data.activeCount} carro${data.activeCount > 1 ? 's' : ''} na rampa`}
              </p>
            </div>
          </div>

          {pollRemote && (
            <button
              type="button"
              onClick={() => void fetchQueue(true)}
              className="p-1.5 rounded-lg bg-white/80 border border-slate-200 text-slate-600 hover:bg-white shrink-0 cursor-pointer"
              title="Atualizar fila"
              aria-label="Atualizar fila"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="bg-white/90 border border-slate-200/70 rounded-xl py-2 px-1.5">
            <p className="font-display text-lg font-bold text-slate-900 tabular-nums leading-none">
              {data.waitingCount}
            </p>
            <p className="text-[10px] font-medium text-slate-500 mt-1">Na vez</p>
          </div>
          <div className="bg-white/90 border border-slate-200/70 rounded-xl py-2 px-1.5">
            <p className="font-display text-lg font-bold text-slate-900 tabular-nums leading-none">
              {data.totalToday}
            </p>
            <p className="text-[10px] font-medium text-slate-500 mt-1">Carros hoje</p>
          </div>
          <div className="bg-white/90 border border-slate-200/70 rounded-xl py-2 px-1.5">
            <p className="font-display text-sm font-bold text-slate-900 tabular-nums leading-tight">
              {formatWaitLabel(data.estimatedWaitMinutes)}
            </p>
            <p className="text-[10px] font-medium text-slate-500 mt-1">Espera est.</p>
          </div>
        </div>

        {timeLabel && (
          <p className="text-[10px] text-slate-500 text-right tabular-nums">
            Ao vivo · atualizado às {timeLabel}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
      {/* Top Status Banner */}
      <div
        className={`px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b ${
          data.rampFree
            ? 'bg-emerald-50/90 border-emerald-200'
            : 'bg-amber-50/90 border-amber-200'
        }`}
        aria-live="polite"
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              data.rampFree
                ? 'bg-emerald-600 text-white'
                : 'bg-amber-500 text-white'
            }`}
          >
            <Droplets className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide">
                <span
                  className={`w-2 h-2 rounded-full animate-pulse ${
                    data.rampFree ? 'bg-emerald-600' : 'bg-amber-600'
                  }`}
                />
                <span
                  className={data.rampFree ? 'text-emerald-900' : 'text-amber-900'}
                >
                  {modeLabel || 'Line Up ao vivo'}
                </span>
              </span>
              {timeLabel && (
                <span className="text-[11px] text-slate-500 tabular-nums">
                  · {timeLabel}
                </span>
              )}
            </div>
            <h2
              className={`font-display text-lg sm:text-xl font-semibold mt-0.5 leading-snug ${
                data.rampFree ? 'text-emerald-950' : 'text-amber-950'
              }`}
            >
              {data.rampFree
                ? 'Rampa de lavagem LIVRE no momento'
                : 'Rampa de lavagem OCUPADA no momento'}
            </h2>
            <p
              className={`text-xs mt-0.5 ${
                data.rampFree ? 'text-emerald-800' : 'text-amber-800'
              }`}
            >
              {data.rampFree
                ? data.waitingCount === 0
                  ? 'Nenhum carro lavando ou esperando. Ótima hora para trazer o seu!'
                  : `Rampa liberada para o próximo carro (${data.waitingCount} na vez).`
                : data.currentWash
                  ? `Lavando agora: ${data.currentWash.vehicleSummary} (${data.currentWash.plateMasked})`
                  : `${data.activeCount} carro${data.activeCount > 1 ? 's' : ''} em lavagem agora`}
            </p>
          </div>
        </div>

        {pollRemote && (
          <button
            type="button"
            onClick={() => void fetchQueue(true)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        )}
      </div>

      {/* 4 Live Numbers */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-slate-100 border-b border-slate-200">
        <div className="p-4 text-center sm:text-left">
          <p className="text-[11px] font-medium text-slate-500">Status da rampa</p>
          <p
            className={`font-display text-lg font-semibold mt-0.5 ${
              data.rampFree ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {data.rampFree ? 'Livre' : 'Ocupada'}
          </p>
        </div>
        <div className="p-4 text-center sm:text-left">
          <p className="text-[11px] font-medium text-slate-500">Na vez (aguardando)</p>
          <p className="font-display text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
            {data.waitingCount} {data.waitingCount === 1 ? 'carro' : 'carros'}
          </p>
        </div>
        <div className="p-4 text-center sm:text-left">
          <p className="text-[11px] font-medium text-slate-500">Total de carros hoje</p>
          <p className="font-display text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
            {data.totalToday}{' '}
            <span className="text-xs font-normal text-slate-500">
              ({data.doneCount} pronto{data.doneCount === 1 ? '' : 's'})
            </span>
          </p>
        </div>
        <div className="p-4 text-center sm:text-left">
          <p className="text-[11px] font-medium text-slate-500">Previsão de espera</p>
          <p className="font-display text-lg font-semibold text-slate-900 tabular-nums mt-0.5">
            {formatWaitLabel(data.estimatedWaitMinutes)}
          </p>
        </div>
      </div>

      {/* Logged-in customer personal position banner */}
      {myPosition !== null && (
        <div
          className={`px-5 sm:px-6 py-3 flex items-center gap-2.5 text-xs font-semibold border-b ${
            myPosition === 0
              ? 'bg-sky-50 border-sky-200 text-sky-900'
              : 'bg-slate-900 border-slate-900 text-white'
          }`}
        >
          <Car className="w-4 h-4 shrink-0" />
          <span>
            {myPosition === 0
              ? 'Seu veículo está NA RAMPA em lavagem agora!'
              : `Seu veículo está na fila — posição #${myPosition} na vez de lavar.`}
          </span>
        </div>
      )}

      {/* Ordered Line Up */}
      <div className="p-4 sm:p-5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
            Ordem de atendimento hoje
          </h3>
          {pollRemote && (
            <span className="text-[11px] text-slate-400">
              Atualiza sozinho a cada 12s
            </span>
          )}
        </div>

        {data.lineup.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-900 mt-2">
              Fila zerada no momento
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Nenhum carro lavando ou esperando agora — a rampa está livre!
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {data.lineup.map((item, idx) => {
              const isWashing = item.status === 'Em lavagem';
              return (
                <li
                  key={`${item.status}-${item.position}-${item.plateMasked}-${idx}`}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border ${
                    item.isOwnVehicle
                      ? 'bg-sky-50 border-sky-300'
                      : isWashing
                        ? 'bg-amber-50/70 border-amber-200'
                        : 'bg-slate-50/60 border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-lg flex items-center justify-center text-xs font-bold tabular-nums shrink-0 ${
                        isWashing
                          ? 'bg-amber-500 text-white'
                          : item.isOwnVehicle
                            ? 'bg-sky-700 text-white'
                            : 'bg-white border border-slate-200 text-slate-800'
                      }`}
                    >
                      {isWashing ? (
                        <Droplets className="w-4 h-4" />
                      ) : (
                        `#${item.position}`
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.vehicleSummary}
                        </p>
                        {item.isOwnVehicle && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-700 text-white text-[10px] font-semibold">
                            Seu carro
                          </span>
                        )}
                        {item.vipFastTrack && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                            <Crown className="w-2.5 h-2.5" />
                            Prioridade
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="font-mono">{item.plateMasked}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3" />
                          {item.time}
                        </span>
                        {item.planLabel && (
                          <>
                            <span>·</span>
                            <span className="font-medium text-slate-600">
                              {item.planLabel}
                            </span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg whitespace-nowrap shrink-0 ${
                      isWashing
                        ? 'bg-amber-500 text-white'
                        : 'bg-white border border-slate-200 text-slate-700'
                    }`}
                  >
                    {isWashing ? 'Na rampa' : 'Na vez'}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
