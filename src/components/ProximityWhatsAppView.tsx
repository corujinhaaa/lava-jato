import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  Crosshair,
  LocateFixed,
  MessageCircle,
  Navigation,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  Customer,
  CustomerRadarPosition,
  LoyaltySettings,
  NotificationLog,
  NotificationTemplate,
  NotificationType,
  PartnerOffer,
  ProximityConfig,
  SubscriptionPlan,
} from '../types/lavajato';
import {
  buildWhatsAppUrl,
  formatDateTimeBR,
  haversineDistanceMeters,
  interpolateTemplate,
  isCooldownActive,
  offsetMetersToLatLng,
  vectorDistanceMeters,
} from '../utils/geo';

interface ProximityWhatsAppViewProps {
  customers: Customer[];
  plans: SubscriptionPlan[];
  partners: PartnerOffer[];
  templates: NotificationTemplate[];
  notifications: NotificationLog[];
  proximityConfig: ProximityConfig;
  radarPositions: Record<string, CustomerRadarPosition>;
  loyaltySettings: LoyaltySettings;
  onUpdateProximityConfig: (next: ProximityConfig) => void;
  onMoveCustomerOnRadar: (
    customerId: string,
    dxMeters: number,
    dyMeters: number,
    bypassCooldown?: boolean
  ) => void;
  onUpdateTemplate: (id: string, body: string) => void;
  onLogWhatsApp: (
    customer: Customer,
    message: string,
    type: NotificationType,
    distanceMeters?: number
  ) => void;
  onMarkNotificationSent: (id: string) => void;
  onResetCustomerCooldown: (customerId: string) => void;
}

const RADAR_VIEW_SIZE = 440;
const RADAR_CENTER = RADAR_VIEW_SIZE / 2;
const RADAR_MAX_METERS = 1600;
const RADAR_SCALE = (RADAR_VIEW_SIZE / 2 - 28) / RADAR_MAX_METERS;

export function ProximityWhatsAppView({
  customers,
  plans,
  partners,
  templates,
  notifications,
  proximityConfig,
  radarPositions,
  loyaltySettings,
  onUpdateProximityConfig,
  onMoveCustomerOnRadar,
  onUpdateTemplate,
  onLogWhatsApp,
  onMarkNotificationSent,
  onResetCustomerCooldown,
}: ProximityWhatsAppViewProps) {
  const [selectedCustomerId, setSelectedCustomerId] = useState(customers[0]?.id ?? '');
  const [selectedTemplateId, setSelectedTemplateId] = useState(templates[0]?.id ?? '');
  const [templateDraft, setTemplateDraft] = useState(templates[0]?.body ?? '');
  const [logFilter, setLogFilter] = useState<'todos' | NotificationType>('todos');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [gpsActive, setGpsActive] = useState(false);
  const [liveDistance, setLiveDistance] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<'radar' | 'whatsapp' | 'config'>('radar');
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  // Editable shop coordinates & legal receipt info
  const [cfgAddress, setCfgAddress] = useState(proximityConfig.address);
  const [cfgRazaoSocial, setCfgRazaoSocial] = useState(
    proximityConfig.razaoSocial ?? 'Coruja Lava Jato & Estética Automotiva LTDA'
  );
  const [cfgCnpj, setCfgCnpj] = useState(proximityConfig.cnpj ?? '00.000.000/0001-00');
  const [cfgLat, setCfgLat] = useState(String(proximityConfig.latitude));
  const [cfgLng, setCfgLng] = useState(String(proximityConfig.longitude));
  const [cfgRadius, setCfgRadius] = useState(String(proximityConfig.radiusMeters));
  const [cfgCooldown, setCfgCooldown] = useState(String(proximityConfig.cooldownMinutes));

  const watchIdRef = useRef<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    const tpl = templates.find((t) => t.id === selectedTemplateId);
    if (tpl) setTemplateDraft(tpl.body);
  }, [selectedTemplateId, templates]);

  useEffect(() => {
    setCfgRazaoSocial(
      proximityConfig.razaoSocial ?? 'Coruja Lava Jato & Estética Automotiva LTDA'
    );
    setCfgCnpj(proximityConfig.cnpj ?? '00.000.000/0001-00');
  }, [proximityConfig.razaoSocial, proximityConfig.cnpj]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const selectedCustomer =
    customers.find((c) => c.id === selectedCustomerId) ?? customers[0] ?? null;

  const selectedTemplate =
    templates.find((t) => t.id === selectedTemplateId) ?? templates[0];

  const selectedPosition = selectedCustomer
    ? radarPositions[selectedCustomer.id] ?? {
        customerId: selectedCustomer.id,
        dxMeters: 1200,
        dyMeters: 300,
        wasInside: false,
      }
    : null;

  const selectedDistance = selectedPosition
    ? vectorDistanceMeters(selectedPosition.dxMeters, selectedPosition.dyMeters)
    : 0;

  const selectedLatLng = selectedPosition
    ? offsetMetersToLatLng(
        proximityConfig.latitude,
        proximityConfig.longitude,
        selectedPosition.dxMeters,
        selectedPosition.dyMeters
      )
    : null;

  const selectedInside = selectedDistance <= proximityConfig.radiusMeters;
  const selectedPlan = selectedCustomer?.planId
    ? plans.find((p) => p.id === selectedCustomer.planId) ?? null
    : null;

  const defaultPartner = partners[0];

  const previewMessage =
    selectedCustomer && selectedTemplate
      ? interpolateTemplate(templateDraft, {
          customer: selectedCustomer,
          plan: selectedPlan,
          stampsGoal: loyaltySettings.stampsGoal,
          distanceMeters: selectedDistance,
          couponCode: defaultPartner?.couponCode,
          partnerName: defaultPartner?.name,
          shopName: proximityConfig.shopName,
        })
      : '';

  const handleRadarClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!selectedCustomer || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * RADAR_VIEW_SIZE;
    const y = ((e.clientY - rect.top) / rect.height) * RADAR_VIEW_SIZE;
    const dxMeters = Math.round((x - RADAR_CENTER) / RADAR_SCALE);
    const dyMeters = Math.round((RADAR_CENTER - y) / RADAR_SCALE);
    const clampedDist = Math.hypot(dxMeters, dyMeters);
    const maxAllowed = RADAR_MAX_METERS - 60;
    const factor = clampedDist > maxAllowed ? maxAllowed / clampedDist : 1;
    onMoveCustomerOnRadar(
      selectedCustomer.id,
      Math.round(dxMeters * factor),
      Math.round(dyMeters * factor),
      false
    );
  };

  const simulateEnter1000m = () => {
    if (!selectedCustomer) return;
    // Choose a point comfortably inside the configured radius (e.g. 70% of radius)
    const targetDist = Math.max(150, Math.round(proximityConfig.radiusMeters * 0.68));
    const angle = (Math.random() * Math.PI * 2);
    const dx = Math.round(Math.cos(angle) * targetDist);
    const dy = Math.round(Math.sin(angle) * targetDist);
    onMoveCustomerOnRadar(selectedCustomer.id, dx, dy, true);
  };

  const simulateExit1000m = () => {
    if (!selectedCustomer) return;
    const targetDist = Math.min(RADAR_MAX_METERS - 120, proximityConfig.radiusMeters + 380);
    const angle = Math.PI * 0.25;
    const dx = Math.round(Math.cos(angle) * targetDist);
    const dy = Math.round(Math.sin(angle) * targetDist);
    onMoveCustomerOnRadar(selectedCustomer.id, dx, dy, false);
  };

  const startLiveGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Seu navegador não suporta geolocalização.');
      return;
    }
    if (gpsActive && watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
      setGpsActive(false);
      setGpsStatus('Monitoramento GPS pausado.');
      return;
    }
    setGpsStatus('Solicitando localização GPS do dispositivo...');
    setGpsActive(true);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const dist = haversineDistanceMeters(
          pos.coords.latitude,
          pos.coords.longitude,
          proximityConfig.latitude,
          proximityConfig.longitude
        );
        setLiveDistance(dist);
        setGpsStatus(
          `GPS ativo · distância real até o lava jato: ${dist} m (precisão ±${Math.round(pos.coords.accuracy)} m)`
        );
        if (selectedCustomer && dist <= RADAR_MAX_METERS) {
          const dy = Math.round((pos.coords.latitude - proximityConfig.latitude) * 111320);
          const dx = Math.round(
            (pos.coords.longitude - proximityConfig.longitude) *
              (111320 * Math.cos((proximityConfig.latitude * Math.PI) / 180))
          );
          onMoveCustomerOnRadar(selectedCustomer.id, dx, dy, false);
        }
      },
      (err) => {
        setGpsActive(false);
        setGpsStatus(`Não foi possível obter GPS (${err.message}). Use o radar interativo para testar.`);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );
  };

  const setShopToCurrentGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocalização não suportada neste navegador.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setCfgLat(String(lat));
        setCfgLng(String(lng));
        onUpdateProximityConfig({
          ...proximityConfig,
          latitude: lat,
          longitude: lng,
        });
        setGpsStatus(`Coordenadas do lava jato atualizadas para ${lat}, ${lng}.`);
      },
      (err) => setGpsStatus(`Falha ao ler GPS: ${err.message}`)
    );
  };

  const requestBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
    } catch {
      // Ignore permission rejection
    }
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProximityConfig({
      ...proximityConfig,
      address: cfgAddress.trim() || proximityConfig.address,
      razaoSocial:
        cfgRazaoSocial.trim() ||
        proximityConfig.razaoSocial ||
        'Coruja Lava Jato & Estética Automotiva LTDA',
      cnpj: cfgCnpj.trim() || proximityConfig.cnpj || '00.000.000/0001-00',
      latitude: Number(cfgLat) || proximityConfig.latitude,
      longitude: Number(cfgLng) || proximityConfig.longitude,
      radiusMeters: Math.max(100, Math.min(5000, Number(cfgRadius) || 1000)),
      cooldownMinutes: Math.max(1, Number(cfgCooldown) || 120),
    });
  };

  const filteredLogs = notifications.filter((n) =>
    logFilter === 'todos' ? true : n.type === logFilter
  );

  const ringRadiusPx = Math.min(
    RADAR_CENTER - 28,
    proximityConfig.radiusMeters * RADAR_SCALE
  );

  const customersInsideCount = customers.filter((c) => {
    const p = radarPositions[c.id];
    if (!p) return false;
    return vectorDistanceMeters(p.dxMeters, p.dyMeters) <= proximityConfig.radiusMeters;
  }).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight">
            Radar 1000 m & WhatsApp
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Detecta quando o cliente entra no raio de {proximityConfig.radiusMeters} metros e gera alertas personalizados via WhatsApp.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start sm:self-auto">
          {(
            [
              { id: 'radar', label: 'Radar 1000 m' },
              { id: 'whatsapp', label: 'Central WhatsApp' },
              { id: 'config', label: 'Configurações' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab 1: Interactive 1000m Proximity Radar */}
      {activeTab === 'radar' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Interactive SVG Radar */}
          <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-slate-900">
                  Perímetro de detecção ({proximityConfig.radiusMeters} m)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Clique em qualquer ponto do mapa para mover o cliente selecionado e testar o gatilho.
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-sky-700 tabular-nums shrink-0">
                {customersInsideCount} no raio
              </span>
            </div>

            <div className="w-full max-w-[460px] mx-auto aspect-square bg-slate-50 rounded-2xl border border-slate-200/80 p-2">
              <svg
                ref={svgRef}
                viewBox={`0 0 ${RADAR_VIEW_SIZE} ${RADAR_VIEW_SIZE}`}
                onClick={handleRadarClick}
                className="w-full h-full cursor-crosshair select-none"
                role="img"
                aria-label="Radar interativo de proximidade de 1000 metros"
              >
                {/* Reference rings */}
                {[500, 1000, 1500].map((m) => (
                  <g key={m}>
                    <circle
                      cx={RADAR_CENTER}
                      cy={RADAR_CENTER}
                      r={m * RADAR_SCALE}
                      fill="none"
                      stroke="#cbd5e1"
                      strokeWidth={1}
                      strokeDasharray={m === 1000 ? undefined : '4 4'}
                    />
                    <text
                      x={RADAR_CENTER + 4}
                      y={RADAR_CENTER - m * RADAR_SCALE + 12}
                      className="fill-slate-400 text-[10px] font-mono"
                    >
                      {m}m
                    </text>
                  </g>
                ))}

                {/* Active geofence radius fill & stroke */}
                <circle
                  cx={RADAR_CENTER}
                  cy={RADAR_CENTER}
                  r={ringRadiusPx}
                  fill="rgba(2, 132, 199, 0.08)"
                  stroke="#0284c7"
                  strokeWidth={2}
                />

                {/* Crosshair axes */}
                <line
                  x1={24}
                  y1={RADAR_CENTER}
                  x2={RADAR_VIEW_SIZE - 24}
                  y2={RADAR_CENTER}
                  stroke="#e2e8f0"
                  strokeWidth={1}
                />
                <line
                  x1={RADAR_CENTER}
                  y1={24}
                  x2={RADAR_CENTER}
                  y2={RADAR_VIEW_SIZE - 24}
                  stroke="#e2e8f0"
                  strokeWidth={1}
                />

                {/* Center Lava Jato marker */}
                <g transform={`translate(${RADAR_CENTER}, ${RADAR_CENTER})`}>
                  <circle r={12} fill="#0f172a" />
                  <circle r={4.5} fill="#38bdf8" />
                </g>
                <text
                  x={RADAR_CENTER}
                  y={RADAR_CENTER + 26}
                  textAnchor="middle"
                  className="fill-slate-800 text-[10px] font-semibold"
                >
                  Lava Jato
                </text>

                {/* Distance line for selected customer */}
                {selectedPosition && (
                  <line
                    x1={RADAR_CENTER}
                    y1={RADAR_CENTER}
                    x2={RADAR_CENTER + selectedPosition.dxMeters * RADAR_SCALE}
                    y2={RADAR_CENTER - selectedPosition.dyMeters * RADAR_SCALE}
                    stroke={selectedInside ? '#0284c7' : '#94a3b8'}
                    strokeWidth={1.5}
                    strokeDasharray="3 3"
                  />
                )}

                {/* Customer Nodes */}
                {customers.map((c) => {
                  const p = radarPositions[c.id];
                  if (!p) return null;
                  const x = RADAR_CENTER + p.dxMeters * RADAR_SCALE;
                  const y = RADAR_CENTER - p.dyMeters * RADAR_SCALE;
                  const dist = vectorDistanceMeters(p.dxMeters, p.dyMeters);
                  const inside = dist <= proximityConfig.radiusMeters;
                  const isSelected = c.id === selectedCustomer?.id;
                  const initials = c.name
                    .split(' ')
                    .slice(0, 2)
                    .map((n) => n[0])
                    .join('');

                  return (
                    <g
                      key={c.id}
                      transform={`translate(${x}, ${y})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedCustomerId(c.id);
                      }}
                      className="cursor-pointer"
                    >
                      {isSelected && (
                        <circle
                          r={18}
                          fill="none"
                          stroke={inside ? '#0284c7' : '#64748b'}
                          strokeWidth={1.5}
                          opacity={0.6}
                        />
                      )}
                      <circle
                        r={12}
                        fill={inside ? (c.proximityOptIn ? '#0284c7' : '#64748b') : '#334155'}
                        stroke="#ffffff"
                        strokeWidth={2}
                      />
                      <text
                        textAnchor="middle"
                        dominantBaseline="central"
                        className="fill-white text-[8.5px] font-bold"
                      >
                        {initials}
                      </text>
                      <text
                        y={21}
                        textAnchor="middle"
                        className="fill-slate-700 text-[9px] font-mono font-medium"
                      >
                        {dist}m
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>Azul = dentro de {proximityConfig.radiusMeters} m (gatilho ativo)</span>
              <span>Cinza escuro = fora do raio</span>
            </div>
          </section>

          {/* Controls & Live Trigger Panel */}
          <aside className="lg:col-span-5 space-y-5">
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Cliente monitorado / simulado
                </label>
                <select
                  value={selectedCustomer?.id ?? ''}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {customers.map((c) => {
                    const p = radarPositions[c.id];
                    const d = p ? vectorDistanceMeters(p.dxMeters, p.dyMeters) : 0;
                    return (
                      <option key={c.id} value={c.id}>
                        {c.name} — {d} m ({c.proximityOptIn ? 'opt-in' : 'pausado'})
                      </option>
                    );
                  })}
                </select>
              </div>

              {selectedCustomer && selectedLatLng && (
                <div className="py-4 border-y border-slate-100 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Distância atual (Haversine)</span>
                    <span
                      className={`font-mono text-base font-semibold tabular-nums ${
                        selectedInside ? 'text-sky-700' : 'text-slate-900'
                      }`}
                    >
                      {selectedDistance} m
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Status da cerca</span>
                    <span
                      className={`font-semibold ${
                        selectedInside ? 'text-emerald-700' : 'text-slate-600'
                      }`}
                    >
                      {selectedInside
                        ? `Dentro do raio (≤ ${proximityConfig.radiusMeters} m)`
                        : `Fora do raio (> ${proximityConfig.radiusMeters} m)`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Coordenadas simuladas</span>
                    <span className="font-mono text-slate-700 tabular-nums">
                      {selectedLatLng.lat.toFixed(5)}, {selectedLatLng.lng.toFixed(5)}
                    </span>
                  </div>
                  {selectedCustomer.lastProximityAlertAt && (
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-slate-500">
                        Último alerta ({isCooldownActive(selectedCustomer.lastProximityAlertAt, proximityConfig.cooldownMinutes) ? 'em cooldown' : 'liberado'})
                      </span>
                      <button
                        type="button"
                        onClick={() => onResetCustomerCooldown(selectedCustomer.id)}
                        className="inline-flex items-center gap-1 text-sky-700 hover:underline font-medium cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Resetar
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={simulateEnter1000m}
                  disabled={!selectedCustomer}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-500 cursor-pointer disabled:opacity-50"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  Simular entrada (&lt;{proximityConfig.radiusMeters}m)
                </button>
                <button
                  type="button"
                  onClick={simulateExit1000m}
                  disabled={!selectedCustomer}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  Afastar cliente
                </button>
              </div>

              <button
                type="button"
                onClick={startLiveGps}
                className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                  gpsActive
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                }`}
              >
                <LocateFixed className="w-4 h-4" />
                {gpsActive ? 'Pausar GPS real do dispositivo' : 'Medir distância com meu GPS real'}
              </button>

              {gpsStatus && (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 leading-relaxed">
                  {gpsStatus}
                  {liveDistance !== null && liveDistance <= proximityConfig.radiusMeters && (
                    <strong className="block text-emerald-700 mt-1">
                      Você está dentro do perímetro de {proximityConfig.radiusMeters} m!
                    </strong>
                  )}
                </p>
              )}

              {selectedCustomer && (
                <a
                  href={buildWhatsAppUrl(selectedCustomer.phone, previewMessage)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    onLogWhatsApp(
                      selectedCustomer,
                      previewMessage,
                      'proximidade',
                      selectedDistance
                    )
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-500 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  Enviar notificação de lavagem (App + WhatsApp)
                </a>
              )}
            </section>

            {/* Quick Notifications Feed */}
            <section className="bg-white border border-slate-200 rounded-2xl p-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Alertas de proximidade recentes
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('whatsapp')}
                  className="text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                >
                  Ver tudo
                </button>
              </div>
              <div className="divide-y divide-slate-100">
                {notifications
                  .filter((n) => n.type === 'proximidade')
                  .slice(0, 3)
                  .map((n) => (
                    <div key={n.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900">{n.customerName}</span>
                        <span className="font-mono text-slate-500 tabular-nums">
                          {n.distanceMeters ?? proximityConfig.radiusMeters} m ·{' '}
                          {formatDateTimeBR(n.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 line-clamp-2">{n.message}</p>
                      <div className="flex items-center gap-3 pt-1">
                        <a
                          href={buildWhatsAppUrl(n.phone, n.message)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => onMarkNotificationSent(n.id)}
                          className="text-xs font-semibold text-emerald-700 hover:underline"
                        >
                          {n.status === 'Enviado' ? 'Reenviar WhatsApp' : 'Enviar no WhatsApp'}
                        </a>
                        <span className="text-[11px] text-slate-400">{n.status}</span>
                      </div>
                    </div>
                  ))}
              </div>
            </section>
          </aside>
        </div>
      )}

      {/* Tab 2: WhatsApp Hub */}
      {activeTab === 'whatsapp' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Composer & Template Editor */}
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Modelos & Envio WhatsApp
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Destinatário
                </label>
                <select
                  value={selectedCustomer?.id ?? ''}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.plate})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Modelo de mensagem
                </label>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => setSelectedTemplateId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-700">
                  Texto editável do modelo
                </label>
                <button
                  type="button"
                  onClick={() => onUpdateTemplate(selectedTemplateId, templateDraft)}
                  className="text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                >
                  Salvar modelo
                </button>
              </div>
              <textarea
                rows={4}
                value={templateDraft}
                onChange={(e) => setTemplateDraft(e.target.value)}
                className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg resize-none"
              />
              <p className="text-[11px] text-slate-500 mt-1.5 leading-relaxed">
                Variáveis: <span className="font-mono">{'{nome}'}</span>,{' '}
                <span className="font-mono">{'{distancia}'}</span>,{' '}
                <span className="font-mono">{'{veiculo}'}</span>,{' '}
                <span className="font-mono">{'{selos}'}</span>,{' '}
                <span className="font-mono">{'{faltam}'}</span>,{' '}
                <span className="font-mono">{'{plano}'}</span>,{' '}
                <span className="font-mono">{'{cupom}'}</span>
              </p>
            </div>

            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-4">
              <p className="text-[11px] font-semibold text-emerald-800 mb-1.5">
                Prévia da mensagem para {selectedCustomer?.name}
              </p>
              <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                {previewMessage}
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {selectedCustomer && (
                <a
                  href={buildWhatsAppUrl(selectedCustomer.phone, previewMessage)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    onLogWhatsApp(
                      selectedCustomer,
                      previewMessage,
                      selectedTemplate.type,
                      selectedTemplate.type === 'proximidade' ? selectedDistance : undefined
                    )
                  }
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-500 whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  Abrir no WhatsApp
                </a>
              )}
              <button
                type="button"
                onClick={() => copyText('preview', previewMessage)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 cursor-pointer"
              >
                {copiedId === 'preview' ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                Copiar texto
              </button>
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed pt-1 border-t border-slate-100">
              Nota: nesta versão web os disparos abrem o WhatsApp diretamente com a mensagem preenchida (<span className="font-mono">wa.me</span>). Para envio 100% automático em segundo plano sem abrir o app, conecte um provedor oficial de WhatsApp Business API ao seu backend.
            </p>
          </section>

          {/* Notification History */}
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-slate-900">
                Histórico de notificações
              </h2>
              <select
                value={logFilter}
                onChange={(e) => setLogFilter(e.target.value as 'todos' | NotificationType)}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="todos">Todos os tipos</option>
                <option value="proximidade">Proximidade 1000 m</option>
                <option value="agendamento">Agendamentos</option>
                <option value="carro_pronto">Carro pronto</option>
                <option value="fidelidade">Fidelidade</option>
                <option value="parceiro">Clube de Parceiros</option>
                <option value="assinatura">Assinaturas</option>
                <option value="aniversario">Aniversário (lavagem grátis)</option>
              </select>
            </div>

            {filteredLogs.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                Nenhuma notificação registrada nesta categoria.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto pr-1">
                {filteredLogs.map((log) => (
                  <div key={log.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900">{log.customerName}</span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {formatDateTimeBR(log.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {log.type === 'proximidade'
                        ? `Proximidade (${log.distanceMeters ?? proximityConfig.radiusMeters} m)`
                        : log.type === 'carro_pronto'
                          ? 'Carro pronto'
                          : log.type === 'agendamento'
                            ? 'Agendamento'
                            : log.type === 'fidelidade'
                              ? 'Cartão fidelidade'
                              : log.type === 'parceiro'
                                ? 'Cupom de parceiro'
                                : log.type === 'aniversario'
                                  ? 'Aniversário · Lavagem grátis'
                                  : 'Plano mensal'}{' '}
                      · <span className={log.status === 'Enviado' ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>{log.status}</span>
                    </p>
                    <p className="text-xs text-slate-700 leading-relaxed">{log.message}</p>
                    <div className="flex items-center gap-3 pt-1">
                      <a
                        href={buildWhatsAppUrl(log.phone, log.message)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => onMarkNotificationSent(log.id)}
                        className="text-xs font-semibold text-emerald-700 hover:underline"
                      >
                        Abrir no WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={() => copyText(log.id, log.message)}
                        className="text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        {copiedId === log.id ? 'Copiado!' : 'Copiar'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Tab 3: Geofence Configuration */}
      {activeTab === 'config' && (
        <section className="max-w-2xl bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900">
              Configuração da cerca virtual e alertas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Defina o endereço exato do lava jato, o raio (padrão 1000 metros) e o intervalo mínimo entre alertas para o mesmo cliente.
            </p>
          </div>

          <form onSubmit={handleSaveConfig} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pb-3 border-b border-slate-100">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Razão Social (para recibos)
                </label>
                <input
                  value={cfgRazaoSocial}
                  onChange={(e) => setCfgRazaoSocial(e.target.value)}
                  placeholder="Coruja Lava Jato LTDA"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  CNPJ (impresso em todo recibo)
                </label>
                <input
                  value={cfgCnpj}
                  onChange={(e) => setCfgCnpj(e.target.value)}
                  placeholder="00.000.000/0001-00"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Endereço do lava jato
              </label>
              <input
                value={cfgAddress}
                onChange={(e) => setCfgAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Latitude
                </label>
                <input
                  value={cfgLat}
                  onChange={(e) => setCfgLat(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Longitude
                </label>
                <input
                  value={cfgLng}
                  onChange={(e) => setCfgLng(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={setShopToCurrentGps}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              Usar minha posição atual como endereço do lava jato
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Raio de notificação (metros)
                </label>
                <input
                  type="number"
                  min={100}
                  max={5000}
                  step={50}
                  value={cfgRadius}
                  onChange={(e) => setCfgRadius(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Intervalo mínimo por cliente (min)
                </label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={cfgCooldown}
                  onChange={(e) => setCfgCooldown(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={requestBrowserNotifications}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                Notificações do navegador:{' '}
                {notifPermission === 'granted'
                  ? 'Permitidas'
                  : notifPermission === 'denied'
                    ? 'Bloqueadas'
                    : 'Ativar'}
              </button>

              <button
                type="button"
                onClick={() =>
                  onUpdateProximityConfig({
                    ...proximityConfig,
                    soundAlert: !proximityConfig.soundAlert,
                  })
                }
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {proximityConfig.soundAlert ? (
                  <Volume2 className="w-3.5 h-3.5 text-sky-700" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                )}
                Som de alerta: {proximityConfig.soundAlert ? 'Ligado' : 'Mudo'}
              </button>
            </div>

            {gpsStatus && (
              <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                {gpsStatus}
              </p>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-sky-600 text-white text-sm font-semibold hover:bg-sky-500 cursor-pointer"
              >
                Salvar configurações
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
