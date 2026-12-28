import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import {
  changeAdminPassword,
  createServerBackupSnapshot,
  downloadAuthenticatedBackup,
  fetchServerBackups,
  restoreBackupPayload,
  type ServerBackupStats,
} from '../utils/adminAuth';

interface BackupPreview {
  raw: unknown;
  customers: number;
  appointments: number;
  receipts: number;
  financialEntries: number;
  fileName: string;
}

interface BackupSecurityModalProps {
  open: boolean;
  onClose: () => void;
  adminToken: string;
  authMode: 'env' | 'file' | 'unset';
  customersCount: number;
  appointmentsCount: number;
  receiptsCount: number;
  financialCount: number;
  pendingOpsCount: number;
  lastSavedAt: string | null;
  onSyncNow: () => Promise<void>;
  onRestored: (
    data: Record<string, unknown>,
    updatedAt: string,
    counts: { customers: number; appointments: number; receipts: number; financialEntries: number }
  ) => void;
  onLogout: () => void;
  onOpenShareApp?: () => void;
}

export function BackupSecurityModal({
  open,
  onClose,
  adminToken,
  authMode,
  customersCount,
  appointmentsCount,
  receiptsCount,
  financialCount,
  pendingOpsCount,
  lastSavedAt,
  onSyncNow,
  onRestored,
  onLogout,
  onOpenShareApp,
}: BackupSecurityModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [restorePreview, setRestorePreview] = useState<BackupPreview | null>(null);
  const [serverStats, setServerStats] = useState<ServerBackupStats | null>(null);

  // Change password state
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');

  useEffect(() => {
    if (!open || !adminToken) return;
    let active = true;
    fetchServerBackups(adminToken)
      .then((res) => {
        if (active) setServerStats(res.stats);
      })
      .catch(() => {
        if (active) setServerStats(null);
      });
    return () => {
      active = false;
    };
  }, [open, adminToken]);

  if (!open) return null;

  const clientPortalUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/cliente` : '/cliente';

  const handleCopyClientLink = async () => {
    try {
      await navigator.clipboard.writeText(clientPortalUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setFeedback({ type: 'err', text: 'Copie manualmente: ' + clientPortalUrl });
    }
  };

  const handleDownloadBackup = async () => {
    setFeedback(null);
    setBusyAction('download');
    try {
      await downloadAuthenticatedBackup(adminToken);
      setFeedback({ type: 'ok', text: 'Backup baixado com sucesso!' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao baixar backup.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFeedback(null);
    setRestorePreview(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const dataObj =
        parsed && typeof parsed.data === 'object' && parsed.data && !Array.isArray(parsed.data)
          ? (parsed.data as Record<string, unknown>)
          : parsed;
      if (!Array.isArray(dataObj.customers) || !Array.isArray(dataObj.plans)) {
        setFeedback({
          type: 'err',
          text: 'Arquivo inválido: precisa ser um backup gerado pelo Coruja Lava Jato.',
        });
        return;
      }
      setRestorePreview({
        raw: parsed,
        fileName: file.name,
        customers: dataObj.customers.length,
        appointments: Array.isArray(dataObj.appointments) ? dataObj.appointments.length : 0,
        receipts: Array.isArray(dataObj.receipts) ? dataObj.receipts.length : 0,
        financialEntries: Array.isArray(dataObj.financialEntries)
          ? dataObj.financialEntries.length
          : 0,
      });
    } catch {
      setFeedback({ type: 'err', text: 'Não foi possível ler o arquivo JSON selecionado.' });
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview) return;
    setFeedback(null);
    setBusyAction('restore');
    try {
      const result = await restoreBackupPayload(adminToken, restorePreview.raw);
      onRestored(result.data, result.updatedAt, result.counts);
      setRestorePreview(null);
      setFeedback({
        type: 'ok',
        text: `Backup restaurado! (${result.counts.customers} clientes e ${result.counts.appointments} agendamentos.)`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao restaurar backup.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncClick = async () => {
    setFeedback(null);
    setBusyAction('sync');
    try {
      await onSyncNow();
      setFeedback({ type: 'ok', text: 'Dados sincronizados com o servidor!' });
    } catch {
      setFeedback({ type: 'err', text: 'Sem conexão com o servidor no momento.' });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateServerSnapshot = async () => {
    setFeedback(null);
    setBusyAction('snapshot');
    try {
      const res = await createServerBackupSnapshot(adminToken);
      setServerStats(res.stats);
      setFeedback({
        type: 'ok',
        text: `Cópia de segurança salva no servidor (${res.backup.fileName}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao criar cópia no servidor.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (newPass.trim().length < 6) {
      setFeedback({ type: 'err', text: 'A nova senha precisa ter pelo menos 6 caracteres.' });
      return;
    }
    if (newPass !== confirmPass) {
      setFeedback({ type: 'err', text: 'A confirmação da nova senha não confere.' });
      return;
    }
    setBusyAction('password');
    try {
      await changeAdminPassword(adminToken, currentPass, newPass);
      setCurrentPass('');
      setNewPass('');
      setConfirmPass('');
      setFeedback({
        type: 'ok',
        text: 'Senha atualizada! Outros aparelhos conectados foram desconectados por segurança.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao trocar a senha.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-security-title"
    >
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2
                id="backup-security-title"
                className="font-display text-base sm:text-lg font-bold text-slate-900 truncate"
              >
                Backup, Sincronização e Segurança
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {customersCount} clientes · {appointmentsCount} agend. · {receiptsCount} recibos ·{' '}
                {financialCount} lanç.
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
          {feedback && (
            <div
              role="status"
              className={`px-3.5 py-2.5 rounded-xl text-xs font-medium border ${
                feedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Link exclusivo do cliente */}
          <section className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wide text-sky-900">
              Link exclusivo para clientes
            </h3>
            <p className="text-xs text-sky-800 leading-relaxed">
              Envie este link no WhatsApp dos seus clientes. Eles acessam só os próprios dados
              (com telefone + placa), sem ver a Área do Dono.
            </p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={clientPortalUrl}
                className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-white border border-sky-200 text-xs font-mono text-slate-700"
              />
              <button
                type="button"
                onClick={handleCopyClientLink}
                className="min-h-[38px] px-3.5 py-2 rounded-lg bg-sky-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-sky-800 cursor-pointer shrink-0"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedLink ? 'Copiado!' : 'Copiar'}
              </button>
            </div>
            {onOpenShareApp && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenShareApp();
                }}
                className="w-full min-h-[40px] px-3.5 py-2 rounded-lg bg-white border border-sky-200 text-sky-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-sky-100/70 cursor-pointer"
              >
                <Smartphone className="w-4 h-4" />
                Abrir QR Code e envio fácil p/ celulares
              </button>
            )}
          </section>

          {/* Sincronização */}
          <section className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <p className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Database className="w-4 h-4 text-slate-600" />
                Sincronização PC ↔ Celular
              </p>
              <p className="text-xs text-slate-500">
                {pendingOpsCount > 0
                  ? `${pendingOpsCount} alteração(ões) na fila para enviar.`
                  : lastSavedAt
                    ? `Atualizado em ${new Date(lastSavedAt).toLocaleString('pt-BR')}`
                    : 'Tudo sincronizado.'}
              </p>
            </div>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleSyncClick}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-1.5 hover:bg-slate-50 disabled:opacity-60 cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${busyAction === 'sync' ? 'animate-spin' : ''}`} />
              Atualizar agora
            </button>
          </section>

          {/* Backup & Restaurar */}
          <section className="rounded-xl border border-slate-200 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Backup e Restauração</h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Baixe uma cópia completa dos clientes, agendamentos, recibos e caixa para guardar no
              celular ou no Google Drive.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleDownloadBackup}
                className="min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                {busyAction === 'download' ? 'Baixando...' : 'Baixar Backup'}
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Restaurar Backup
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="text-xs text-slate-600">
                <p className="font-semibold text-slate-800">
                  Cópias automáticas no servidor (SQLite)
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                  {serverStats
                    ? `${serverStats.backupsCount} cópia(s) guardada(s) · Banco ${Math.max(1, Math.round(serverStats.dbSizeBytes / 1024))} KB`
                    : 'Backup diário automático ativo (últimos 7 dias).'}
                </p>
              </div>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleCreateServerSnapshot}
                className="min-h-[38px] px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {busyAction === 'snapshot' ? 'Salvando...' : 'Salvar cópia agora'}
              </button>
            </div>

            {restorePreview && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-2.5">
                <p className="text-xs font-semibold text-amber-900">
                  Confirmar restauração de "{restorePreview.fileName}"?
                </p>
                <p className="text-xs text-amber-800">
                  Contém: {restorePreview.customers} clientes, {restorePreview.appointments}{' '}
                  agendamentos, {restorePreview.receipts} recibos e{' '}
                  {restorePreview.financialEntries} lançamentos no caixa. Isso substituirá os dados
                  atuais no servidor.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction === 'restore'}
                    onClick={handleConfirmRestore}
                    className="min-h-[40px] px-4 py-2 rounded-lg bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800 cursor-pointer disabled:opacity-60"
                  >
                    {busyAction === 'restore' ? 'Restaurando...' : 'Sim, restaurar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestorePreview(null)}
                    className="min-h-[40px] px-3 py-2 rounded-lg bg-white border border-amber-200 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Trocar senha do dono */}
          <section className="rounded-xl border border-slate-200 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <KeyRound className="w-4 h-4 text-slate-600" />
              Senha da Área do Dono
            </h3>
            {authMode === 'env' ? (
              <p className="text-xs text-slate-500">
                A senha está configurada pela variável{' '}
                <span className="font-mono">ADMIN_PASSCODE</span> nas configurações do servidor.
              </p>
            ) : (
              <form onSubmit={handleChangePassword} className="space-y-2.5">
                <input
                  type="password"
                  required
                  value={currentPass}
                  onChange={(e) => setCurrentPass(e.target.value)}
                  placeholder="Senha atual"
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="password"
                    required
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    placeholder="Nova senha (mín. 6)"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <input
                    type="password"
                    required
                    value={confirmPass}
                    onChange={(e) => setConfirmPass(e.target.value)}
                    placeholder="Confirmar nova senha"
                    className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busyAction !== null}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  {busyAction === 'password' ? 'Salvando...' : 'Atualizar senha'}
                </button>
              </form>
            )}
          </section>

          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold inline-flex items-center justify-center gap-2 hover:bg-rose-100 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sair da Área do Dono
          </button>
        </div>
      </div>
    </div>
  );
}
