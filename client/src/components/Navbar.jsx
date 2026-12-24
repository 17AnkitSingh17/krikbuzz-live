import {
  Wifi,
  WifiOff,
  RefreshCw,
  LogIn,
  LogOut,
  ShieldCheck,
  Radio,
  Bell,
  BellRing,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar({
  wsStatus,
  lastSeq,
  offlineCountdown,
  onSimulateDrop,
  onOpenAuth,
  wicketAlertsEnabled,
  onToggleWicketAlerts,
}) {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();

  const statusConfig = {
    live: {
      label: `LIVE · seq #${lastSeq}`,
      pill: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      dot: 'bg-emerald-400 animate-pulse',
      Icon: Wifi,
    },
    connecting: {
      label: 'Connecting...',
      pill: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      dot: 'bg-amber-400 animate-ping',
      Icon: RefreshCw,
    },
    reconnecting: {
      label: `Reconnecting (since #${lastSeq})`,
      pill: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      dot: 'bg-amber-400 animate-pulse',
      Icon: RefreshCw,
    },
    simulated_offline: {
      label: `Offline Demo · reconnecting in ${offlineCountdown}s`,
      pill: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
      dot: 'bg-rose-400',
      Icon: WifiOff,
    },
    offline: {
      label: 'Offline (Cached Scorecard)',
      pill: 'bg-slate-700/60 text-slate-300 border-slate-600',
      dot: 'bg-slate-400',
      Icon: WifiOff,
    },
  };

  const st = statusConfig[wsStatus] || statusConfig.connecting;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        {/* Brand */}
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-500/20">
            <Radio className="h-5 w-5 text-slate-950" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-extrabold tracking-tight text-white">
                Krikbuzz <span className="text-emerald-400">Live</span>
              </span>
              <span className="hidden rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 sm:inline">
                Match Centre
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Sub-second WebSocket · AI Commentary · Live Predictions
            </p>
          </div>
        </div>

        {/* Status + Wicket Alerts + Offline Catch-Up Demo + Auth */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold ${st.pill}`}
          >
            <span className={`h-2 w-2 rounded-full ${st.dot}`} />
            <span className="font-mono">{st.label}</span>
          </div>

          <button
            type="button"
            onClick={onToggleWicketAlerts}
            title="Enable or disable live Wicket push notifications"
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              wicketAlertsEnabled
                ? 'border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-rose-500/40 hover:text-rose-200'
            }`}
          >
            {wicketAlertsEnabled ? (
              <BellRing className="h-3.5 w-3.5 text-rose-400" />
            ) : (
              <Bell className="h-3.5 w-3.5" />
            )}
            <span className="hidden md:inline">
              {wicketAlertsEnabled ? 'Wicket Alerts ON' : 'Wicket Alerts'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onSimulateDrop(6)}
            disabled={wsStatus === 'simulated_offline'}
            title="Disconnect WebSocket for 6s and verify ordered ?since=seq replay"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <WifiOff className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Test Offline Catch-up</span>
            <span className="sm:hidden">Test Replay</span>
          </button>

          {isAuthenticated ? (
            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1">
              <div className="flex items-center gap-1.5 text-xs">
                {isAdmin && <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />}
                <span className="font-semibold text-white">{user?.name}</span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                    isAdmin
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  {user?.role}
                </span>
              </div>
              <button
                type="button"
                onClick={logout}
                aria-label="Log out"
                className="rounded p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In
            </button>
          )}
        </div>
      </div>
    </header>
  );
}