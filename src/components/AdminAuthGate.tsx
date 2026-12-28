import { useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, UserCircle2 } from 'lucide-react';
import { loginAdminPassword, setupAdminPassword } from '../utils/adminAuth';
import { AnimatedOwlLogo } from './ui/AnimatedOwlLogo';

interface AdminAuthGateProps {
  configured: boolean;
  mode: 'env' | 'file' | 'unset';
  onAuthenticated: (token: string, mode: 'env' | 'file') => void;
  onGoToCustomerPortal: () => void;
}

export function AdminAuthGate({
  configured,
  mode,
  onAuthenticated,
  onGoToCustomerPortal,
}: AdminAuthGateProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!configured) {
      if (password.trim().length < 6) {
        setError('A senha precisa ter pelo menos 6 caracteres ou dígitos.');
        return;
      }
      if (password !== confirmPassword) {
        setError('As senhas não conferem. Digite novamente.');
        return;
      }
      setBusy(true);
      try {
        const result = await setupAdminPassword(password);
        onAuthenticated(result.token, result.mode);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Não foi possível criar a senha.');
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!password) {
      setError('Digite a senha do dono.');
      return;
    }
    setBusy(true);
    try {
      const result = await loginAdminPassword(password);
      onAuthenticated(result.token, result.mode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Senha incorreta.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-900 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200/80">
        <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-sky-900 px-6 py-7 text-white text-center">
          <div className="inline-flex items-center justify-center p-2 rounded-2xl bg-white/10 border border-white/15 mb-3">
            <AnimatedOwlLogo size={58} tone="light" />
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Coruja Lava Jato</h1>
          <p className="text-xs sm:text-sm text-sky-100/90 mt-1">
            {configured
              ? 'Área restrita do dono e da gestão'
              : 'Primeiro acesso: crie a senha do dono'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {!configured && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed">
              Esta senha protege clientes, agendamentos, preços, backup e o painel administrativo.
              Guarde em lugar seguro.
            </div>
          )}

          <label className="block">
            <span className="block text-xs font-semibold text-slate-700 mb-1.5">
              {configured ? 'Senha do dono' : 'Nova senha do dono'}
            </span>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                required
                autoFocus
                autoComplete={configured ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder={configured ? 'Digite sua senha' : 'Mínimo de 6 dígitos ou letras'}
                className="w-full min-h-[50px] pl-4 pr-12 py-3 rounded-xl border border-slate-300 text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Ocultar senha' : 'Mostrar senha'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </label>

          {!configured && (
            <label className="block">
              <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                Confirmar nova senha
              </span>
              <input
                type={showPass ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Repita a senha"
                className="w-full min-h-[50px] px-4 py-3 rounded-xl border border-slate-300 text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500"
              />
            </label>
          )}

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
            className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 text-white text-sm font-bold hover:bg-slate-800 active:scale-[0.99] transition disabled:opacity-60 cursor-pointer"
          >
            {configured ? <ShieldCheck className="w-5 h-5" /> : <KeyRound className="w-5 h-5" />}
            {busy
              ? 'Verificando...'
              : configured
                ? 'Entrar na Área do Dono'
                : 'Criar Senha e Entrar'}
          </button>

          {mode === 'env' && (
            <p className="text-[11px] text-center text-slate-500">
              Acesso protegido pela senha configurada no servidor.
            </p>
          )}

          <div className="pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onGoToCustomerPortal}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 text-slate-800 text-sm font-semibold hover:bg-slate-100 active:scale-[0.99] transition cursor-pointer"
            >
              <UserCircle2 className="w-5 h-5 text-sky-600" />
              Sou Cliente — Acessar Portal
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
