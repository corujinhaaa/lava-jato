import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      className="fixed bottom-20 lg:bottom-5 left-4 z-40 inline-flex items-center gap-2 rounded-xl bg-amber-600 text-white px-4 py-2.5 text-xs sm:text-sm font-semibold shadow-lg border border-amber-500"
      role="status"
      aria-live="polite"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>Modo offline — exibindo dados salvos</span>
    </div>
  );
}
