import { useEffect, useState } from 'react';
import {
  Bike,
  Car,
  Check,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { DEFAULT_SERVICE_PRICING } from '../data/seed';
import type {
  MotoSizeId,
  ServiceOption,
  ServicePricingConfig,
  UberTierId,
  VehicleCategory,
} from '../types/lavajato';
import { formatCurrencyBRL } from '../utils/geo';

export type PricingEditorTab = 'carros' | 'uber' | 'motos';

interface ServicePricingEditorProps {
  value: ServicePricingConfig;
  onSave: (next: ServicePricingConfig) => void;
  initialTab?: PricingEditorTab;
}

const VEHICLE_CATEGORY_LABELS: Array<{ id: VehicleCategory; label: string }> = [
  { id: 'hatch', label: 'Hatch' },
  { id: 'seda', label: 'Sedã' },
  { id: 'suv', label: 'SUV' },
  { id: 'picape', label: 'Picape' },
  { id: 'grande', label: 'Grande' },
];

const UBER_TIER_LABELS: Array<{ id: UberTierId; label: string }> = [
  { id: 'uberx', label: 'UberX (mensal)' },
  { id: 'comfort', label: 'Uber Comfort (mensal)' },
  { id: 'black', label: 'Uber Black (mensal)' },
];

const MOTO_SIZE_LABELS: Array<{ id: MotoSizeId; label: string }> = [
  { id: 'baixa', label: 'Até 250cc' },
  { id: 'media', label: '300–650cc' },
  { id: 'alta', label: '700cc+' },
];

function clonePricing(src: ServicePricingConfig): ServicePricingConfig {
  return {
    carWashes: src.carWashes.map((w) => ({ ...w })),
    uberStandardPrices: { ...src.uberStandardPrices },
    uberServices: src.uberServices.map((s) => ({ ...s })),
    uberTierPrices: { ...src.uberTierPrices },
    motoWashes: src.motoWashes.map((m) => ({ ...m, highlights: [...m.highlights] })),
    motoSizeMultipliers: { ...src.motoSizeMultipliers },
  };
}

function toSafeNumber(raw: string, fallback: number, min = 0): number {
  const normalized = raw.replace(',', '.').trim();
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Number(parsed.toFixed(2));
}

export function ServicePricingEditor({
  value,
  onSave,
  initialTab = 'carros',
}: ServicePricingEditorProps) {
  const [tab, setTab] = useState<PricingEditorTab>(initialTab);
  const [draft, setDraft] = useState<ServicePricingConfig>(() => clonePricing(value));
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(clonePricing(value));
  }, [value]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const handleSave = () => {
    const cleanedCarWashes: ServiceOption[] = draft.carWashes
      .map((w) => ({
        ...w,
        name: w.name.trim() || 'Serviço de Lavagem',
        durationMinutes: Math.max(5, Math.round(w.durationMinutes || 30)),
        price: Math.max(0, Number((w.price || 0).toFixed(2))),
      }));

    const cleaned: ServicePricingConfig = {
      carWashes:
        cleanedCarWashes.length > 0
          ? cleanedCarWashes
          : DEFAULT_SERVICE_PRICING.carWashes.map((w) => ({ ...w })),
      uberStandardPrices: {
        hatch: Math.max(0, Number(draft.uberStandardPrices.hatch.toFixed(2))),
        seda: Math.max(0, Number(draft.uberStandardPrices.seda.toFixed(2))),
        suv: Math.max(0, Number(draft.uberStandardPrices.suv.toFixed(2))),
        picape: Math.max(0, Number(draft.uberStandardPrices.picape.toFixed(2))),
        grande: Math.max(0, Number(draft.uberStandardPrices.grande.toFixed(2))),
      },
      uberServices: draft.uberServices.map((s) => ({
        ...s,
        name: s.name.trim() || 'Pacote Uber',
        description: s.description.trim(),
        durationMinutes: Math.max(5, Math.round(s.durationMinutes || 30)),
        basePrice: Math.max(0, Number((s.basePrice || 0).toFixed(2))),
      })),
      uberTierPrices: {
        uberx: Math.max(0, Number(draft.uberTierPrices.uberx.toFixed(2))),
        comfort: Math.max(0, Number(draft.uberTierPrices.comfort.toFixed(2))),
        black: Math.max(0, Number(draft.uberTierPrices.black.toFixed(2))),
      },
      motoWashes: draft.motoWashes.map((m) => ({
        ...m,
        name: m.name.trim() || 'Lavagem Moto',
        tagline: m.tagline.trim(),
        durationMinutes: Math.max(5, Math.round(m.durationMinutes || 30)),
        basePrice: Math.max(0, Number((m.basePrice || 0).toFixed(2))),
      })),
      motoSizeMultipliers: {
        baixa: Math.max(0.5, Number(draft.motoSizeMultipliers.baixa.toFixed(2))),
        media: Math.max(0.5, Number(draft.motoSizeMultipliers.media.toFixed(2))),
        alta: Math.max(0.5, Number(draft.motoSizeMultipliers.alta.toFixed(2))),
      },
    };

    onSave(cleaned);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleRestoreDefaults = () => {
    setDraft(clonePricing(DEFAULT_SERVICE_PRICING));
  };

  const addCarWash = () => {
    setDraft((prev) => ({
      ...prev,
      carWashes: [
        ...prev.carWashes,
        {
          id: `lav-${Date.now().toString(36)}`,
          name: 'Novo Serviço de Lavagem',
          durationMinutes: 45,
          price: 80,
        },
      ],
    }));
  };

  const removeCarWash = (id: string) => {
    if (draft.carWashes.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      carWashes: prev.carWashes.filter((w) => w.id !== id),
    }));
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Tabela de Preços Editável
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Ajuste todos os valores de carros (avulso e agenda), Uber e motos. As mudanças
            valem imediatamente no painel e no aplicativo do cliente.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Padrão
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
          >
            {savedNotice ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            {savedNotice ? 'Preços salvos' : 'Salvar preços'}
          </button>
        </div>
      </div>

      {/* Category sub-tabs */}
      <div className="inline-flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl">
        {(
          [
            { id: 'carros', label: 'Carros (Avulso & Agenda)', icon: Sparkles },
            { id: 'uber', label: 'Uber', icon: Car },
            { id: 'motos', label: 'Motos', icon: Bike },
          ] as Array<{ id: PricingEditorTab; label: string; icon: typeof Sparkles }>
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* CARROS */}
      {tab === 'carros' && (
        <div className="space-y-3">
          <p className="text-xs text-slate-500">
            Valores base (Hatch). Os demais portes aplicam o multiplicador automático de
            cada categoria.
          </p>
          <div className="space-y-2.5">
            {draft.carWashes.map((item) => (
              <div
                key={item.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-slate-50 border border-slate-200 rounded-xl p-3"
              >
                <label className="sm:col-span-6 block">
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    Serviço
                  </span>
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        carWashes: prev.carWashes.map((w) =>
                          w.id === item.id ? { ...w, name: e.target.value } : w
                        ),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </label>

                <label className="sm:col-span-2 block">
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    Tempo (min)
                  </span>
                  <input
                    type="number"
                    min={5}
                    step={5}
                    value={item.durationMinutes}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        carWashes: prev.carWashes.map((w) =>
                          w.id === item.id
                            ? {
                                ...w,
                                durationMinutes: toSafeNumber(
                                  e.target.value,
                                  w.durationMinutes,
                                  5
                                ),
                              }
                            : w
                        ),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
                  />
                </label>

                <label className="sm:col-span-3 block">
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    Preço base (R$)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={item.price}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        carWashes: prev.carWashes.map((w) =>
                          w.id === item.id
                            ? { ...w, price: toSafeNumber(e.target.value, w.price, 0) }
                            : w
                        ),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
                  />
                </label>

                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    disabled={draft.carWashes.length <= 1}
                    onClick={() => removeCarWash(item.id)}
                    title="Remover serviço"
                    className="p-2 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-rose-600 hover:border-rose-200 disabled:opacity-40 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addCarWash}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Adicionar serviço de carro
          </button>
        </div>
      )}

      {/* UBER */}
      {tab === 'uber' && (
        <div className="space-y-5">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2.5">
              Tabela padrão Uber por porte (R$)
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {VEHICLE_CATEGORY_LABELS.map((cat) => (
                <label
                  key={cat.id}
                  className="block bg-slate-50 border border-slate-200 rounded-xl p-3"
                >
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    {cat.label}
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={draft.uberStandardPrices[cat.id]}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        uberStandardPrices: {
                          ...prev.uberStandardPrices,
                          [cat.id]: toSafeNumber(
                            e.target.value,
                            prev.uberStandardPrices[cat.id],
                            0
                          ),
                        },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
                  />
                </label>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2.5">
              Mensalidades exibidas nos cartões Uber (R$)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {UBER_TIER_LABELS.map((tier) => (
                <label
                  key={tier.id}
                  className="block bg-slate-50 border border-slate-200 rounded-xl p-3"
                >
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    {tier.label}
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={draft.uberTierPrices[tier.id]}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        uberTierPrices: {
                          ...prev.uberTierPrices,
                          [tier.id]: toSafeNumber(
                            e.target.value,
                            prev.uberTierPrices[tier.id],
                            0
                          ),
                        },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
                  />
                </label>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2.5">
              Pacotes Uber (valor adicional sobre a tabela padrão)
            </h3>
            <div className="space-y-2.5">
              {draft.uberServices.map((svc) => (
                <div
                  key={svc.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-slate-50 border border-slate-200 rounded-xl p-3"
                >
                  <label className="sm:col-span-4 block">
                    <span className="block text-[11px] font-medium text-slate-600 mb-1">
                      Pacote
                    </span>
                    <input
                      type="text"
                      value={svc.name}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          uberServices: prev.uberServices.map((s) =>
                            s.id === svc.id ? { ...s, name: e.target.value } : s
                          ),
                        }))
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                    />
                  </label>

                  <label className="sm:col-span-4 block">
                    <span className="block text-[11px] font-medium text-slate-600 mb-1">
                      Descrição
                    </span>
                    <input
                      type="text"
                      value={svc.description}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          uberServices: prev.uberServices.map((s) =>
                            s.id === svc.id ? { ...s, description: e.target.value } : s
                          ),
                        }))
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                    />
                  </label>

                  <label className="sm:col-span-2 block">
                    <span className="block text-[11px] font-medium text-slate-600 mb-1">
                      Tempo (min)
                    </span>
                    <input
                      type="number"
                      min={5}
                      step={5}
                      value={svc.durationMinutes}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          uberServices: prev.uberServices.map((s) =>
                            s.id === svc.id
                              ? {
                                  ...s,
                                  durationMinutes: toSafeNumber(
                                    e.target.value,
                                    s.durationMinutes,
                                    5
                                  ),
                                }
                              : s
                          ),
                        }))
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
                    />
                  </label>

                  <label className="sm:col-span-2 block">
                    <span className="block text-[11px] font-medium text-slate-600 mb-1">
                      Adicional (R$)
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={svc.basePrice}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          uberServices: prev.uberServices.map((s) =>
                            s.id === svc.id
                              ? { ...s, basePrice: toSafeNumber(e.target.value, s.basePrice, 0) }
                              : s
                          ),
                        }))
                      }
                      className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
                    />
                  </label>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MOTOS */}
      {tab === 'motos' && (
        <div className="space-y-5">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2.5">
              Multiplicador por cilindrada
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {MOTO_SIZE_LABELS.map((sz) => (
                <label
                  key={sz.id}
                  className="block bg-slate-50 border border-slate-200 rounded-xl p-3"
                >
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    {sz.label} (x)
                  </span>
                  <input
                    type="number"
                    min={0.5}
                    step="0.05"
                    value={draft.motoSizeMultipliers[sz.id]}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        motoSizeMultipliers: {
                          ...prev.motoSizeMultipliers,
                          [sz.id]: toSafeNumber(
                            e.target.value,
                            prev.motoSizeMultipliers[sz.id],
                            0.5
                          ),
                        },
                      }))
                    }
                    className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            {draft.motoWashes.map((moto) => (
              <div
                key={moto.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-slate-50 border border-slate-200 rounded-xl p-3"
              >
                <label className="sm:col-span-3 block">
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    Lavagem
                  </span>
                  <input
                    type="text"
                    value={moto.name}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        motoWashes: prev.motoWashes.map((m) =>
                          m.id === moto.id ? { ...m, name: e.target.value } : m
                        ),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </label>

                <label className="sm:col-span-5 block">
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    Descrição curta
                  </span>
                  <input
                    type="text"
                    value={moto.tagline}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        motoWashes: prev.motoWashes.map((m) =>
                          m.id === moto.id ? { ...m, tagline: e.target.value } : m
                        ),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg"
                  />
                </label>

                <label className="sm:col-span-2 block">
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    Tempo (min)
                  </span>
                  <input
                    type="number"
                    min={5}
                    step={5}
                    value={moto.durationMinutes}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        motoWashes: prev.motoWashes.map((m) =>
                          m.id === moto.id
                            ? {
                                ...m,
                                durationMinutes: toSafeNumber(
                                  e.target.value,
                                  m.durationMinutes,
                                  5
                                ),
                              }
                            : m
                        ),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
                  />
                </label>

                <label className="sm:col-span-2 block">
                  <span className="block text-[11px] font-medium text-slate-600 mb-1">
                    Base até 250cc (R$)
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={moto.basePrice}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        motoWashes: prev.motoWashes.map((m) =>
                          m.id === moto.id
                            ? { ...m, basePrice: toSafeNumber(e.target.value, m.basePrice, 0) }
                            : m
                        ),
                      }))
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg tabular-nums"
                  />
                </label>

                <div className="sm:col-span-12 text-[11px] text-slate-500">
                  Prévia: Até 250cc{' '}
                  <strong className="text-slate-800">
                    {formatCurrencyBRL(
                      Math.round(moto.basePrice * draft.motoSizeMultipliers.baixa)
                    )}
                  </strong>{' '}
                  · 300–650cc{' '}
                  <strong className="text-slate-800">
                    {formatCurrencyBRL(
                      Math.round(moto.basePrice * draft.motoSizeMultipliers.media)
                    )}
                  </strong>{' '}
                  · 700cc+{' '}
                  <strong className="text-slate-800">
                    {formatCurrencyBRL(
                      Math.round(moto.basePrice * draft.motoSizeMultipliers.alta)
                    )}
                  </strong>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
