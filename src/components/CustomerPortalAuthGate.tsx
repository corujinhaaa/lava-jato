import { useState } from 'react';
import { Car, Phone, ShieldCheck } from 'lucide-react';
import { LiveRampLineupCard } from './LiveRampLineupCard';
import { AnimatedOwlLogo } from './ui/AnimatedOwlLogo';
import { PWAInstallButton } from './ui/PWAInstallButton';
import type {
  Appointment,
  Customer,
  CustomerRadarPosition,
  NotificationLog,
  ServiceReceipt,
} from '../types/lavajato';

export interface PublicCustomerSession {
  phone: string;
  plate: string;
  customer: Customer;
  appointments: Appointment[];
  receipts: ServiceReceipt[];
  notifications: NotificationLog[];
  radarPosition: CustomerRadarPosition | null;
}

interface CustomerPortalAuthGateProps {
  shopName: string;
  onVerified: (session: PublicCustomerSession) => void;
  onGoToAdmin: () => void;
}

export function CustomerPortalAuthGate({
  shopName,
  onVerified,
  onGoToAdmin,
}: CustomerPortalAuthGateProps) {
  const [phone, setPhone] = useState('');
  const [plate, setPlate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const digits = phone.replace(/\D/g, '');
    const cleanPlate = plate.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (digits.length < 8) {
      setError('Digite seu número de WhatsApp com DDD.');
      return;
    }
    if (cleanPlate.length < 5) {
      setError('Digite a placa do seu veículo.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/public/customer-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, plate: cleanPlate }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        error?: string;
        customer?: Customer;
        appointments?: Appointment[];
        receipts?: ServiceReceipt[];
        notifications?: NotificationLog[];
        radarPosition?: CustomerRadarPosition | null;
      };
      if (!res.ok || !body.customer) {
        setError(
          body.error ??
            'Não encontramos um cadastro com esse telefone e placa. Confira os dados ou fale com o lava jato.'
        );
        return;
      }
      onVerified({
        phone,
        plate: cleanPlate,
        customer: body.customer,
        appointments: Array.isArray(body.appointments) ? body.appointments : [],
        receipts: Array.isArray(body.receipts) ? body.receipts : [],
        notifications: Array.isArray(body.notifications) ? body.notifications : [],
        radarPosition: body.radarPosition ?? null,
      });
    } catch {
      setError('Sem conexão no momento. Tente novamente em instantes.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden">
        <div className="bg-gradient-to-br from-sky-700 via-sky-800 to-slate-900 px-6 py-7 text-white text-center">
          <div className="inline-flex items-center justify-center p-2 rounded-2xl bg-white/10 border border-white/15 mb-3">
            <AnimatedOwlLogo size={56} tone="light" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight">{shopName}</h1>
          <p className="text-xs sm:text-sm text-sky-100/90 mt-1">
            Área do Cliente · Cartão fidelidade, agendamentos e recibos
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <LiveRampLineupCard pollRemote variant="compact" />

          <p className="text-xs text-slate-600 leading-relaxed">
            Informe seu <strong>WhatsApp</strong> e a <strong>placa do veículo</strong> para
            acessar sua conta com segurança.
          </p>

          <label className="block">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
              <Phone className="w-3.5 h-3.5 text-slate-500" />
              WhatsApp com DDD
            </span>
            <input
              type="tel"
              required
              autoFocus
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                if (error) setError(null);
              }}
              placeholder="(81) 99999-9999"
              className="w-full min-h-[50px] px-4 py-3 rounded-xl border border-slate-300 text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
            />
          </label>

          <label className="block">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5">
              <Car className="w-3.5 h-3.5 text-slate-500" />
              Placa do veículo
            </span>
            <input
              type="text"
              required
              value={plate}
              onChange={(e) => {
                setPlate(e.target.value.toUpperCase());
                if (error) setError(null);
              }}
              placeholder="ABC1D23"
              className="w-full min-h-[50px] px-4 py-3 rounded-xl border border-slate-300 text-base font-mono uppercase tracking-wider text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
            />
          </label>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[52px] rounded-xl bg-sky-700 text-white text-sm font-bold hover:bg-sky-800 active:scale-[0.99] transition disabled:opacity-60 cursor-pointer"
          >
            {busy ? 'Buscando seu cadastro...' : 'Acessar Minha Conta'}
          </button>

          <PWAInstallButton variant="banner" />

          <div className="pt-3 border-t border-slate-100 text-center">
            <button
              type="button"
              onClick={onGoToAdmin}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer py-1"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Sou dono / funcionário (Área Admin)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
