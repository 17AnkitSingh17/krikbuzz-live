import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Sparkles,
  Trophy,
  MessageSquare,
  Target,
  Flame,
} from 'lucide-react';
import { AuthProvider } from './context/AuthContext';
import { useMatchLive } from './hooks/useMatchLive';
import Navbar from './components/Navbar';
import AuthModal from './components/AuthModal';
import ScoreboardCard from './components/ScoreboardCard';
import BallFeed from './components/BallFeed';
import InningsSummaryCard from './components/InningsSummaryCard';
import AdminDirectorBar from './components/AdminDirectorBar';
import PredictionsPanel from './components/PredictionsPanel';
import LeaderboardPanel from './components/LeaderboardPanel';
import ChatPanel from './components/ChatPanel';
import AskMatchPanel from './components/AskMatchPanel';

const WICKET_ALERTS_KEY = 'krikbuzz_wicket_alerts';

function MatchCentre() {
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('predict');
  const [wicketAlertsEnabled, setWicketAlertsEnabled] = useState(
    () => localStorage.getItem(WICKET_ALERTS_KEY) === 'true'
  );
  const [wicketToast, setWicketToast] = useState(null);
  const lastNotifiedSeqRef = useRef(0);

  const {
    match,
    scoreboard,
    balls,
    chatMessages,
    leaderboard,
    inningsSummaries,
    loading,
    error,
    wsStatus,
    offlineCountdown,
    lastSeq,
    replayBanner,
    latestWicketEvent,
    simulateOfflineDrop,
    refreshSnapshot,
  } = useMatchLive('demo');

  const handleToggleWicketAlerts = async () => {
    if (wicketAlertsEnabled) {
      setWicketAlertsEnabled(false);
      localStorage.setItem(WICKET_ALERTS_KEY, 'false');
      return;
    }

    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        try {
          await Notification.requestPermission();
        } catch {
          // Proceed with in-app wicket banner even if browser denies OS notifications
        }
      }
    }

    setWicketAlertsEnabled(true);
    localStorage.setItem(WICKET_ALERTS_KEY, 'true');
  };

  // Trigger OS Notification + In-App Wicket Banner on every new live wicket
  useEffect(() => {
    if (!latestWicketEvent || latestWicketEvent.seq <= lastNotifiedSeqRef.current) return;
    lastNotifiedSeqRef.current = latestWicketEvent.seq;

    setWicketToast(latestWicketEvent);
    const timer = setTimeout(() => setWicketToast(null), 5000);

    if (
      wicketAlertsEnabled &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      const scoreText = latestWicketEvent.score
        ? `${latestWicketEvent.score.runs}/${latestWicketEvent.score.wickets} (${latestWicketEvent.score.overs} ov)`
        : '';
      try {
        new Notification(`WICKET! ${latestWicketEvent.dismissedBatter} OUT`, {
          body: `${latestWicketEvent.wicketType} by ${latestWicketEvent.bowler} (${latestWicketEvent.overBallLabel}) · ${scoreText}`,
          icon: '/icon.svg',
          tag: `wicket-${latestWicketEvent.seq}`,
        });
      } catch {
        // Ignore notification errors in restricted contexts
      }
    }

    return () => clearTimeout(timer);
  }, [latestWicketEvent, wicketAlertsEnabled]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Navbar
        wsStatus={wsStatus}
        lastSeq={lastSeq}
        offlineCountdown={offlineCountdown}
        onSimulateDrop={simulateOfflineDrop}
        onOpenAuth={() => setAuthModalOpen(true)}
        wicketAlertsEnabled={wicketAlertsEnabled}
        onToggleWicketAlerts={handleToggleWicketAlerts}
      />

      <main className="mx-auto max-w-7xl px-4 py-5">
        {/* Live Wicket Alert Toast */}
        {wicketToast && (
          <div
            role="alert"
            aria-live="assertive"
            className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-500/50 bg-rose-500/20 px-4 py-3 text-xs font-bold text-rose-100 shadow-lg shadow-rose-500/10"
          >
            <div className="flex items-center gap-2.5">
              <Flame className="h-4 w-4 shrink-0 text-rose-400" />
              <span>
                WICKET! <strong>{wicketToast.dismissedBatter}</strong> ({wicketToast.wicketType}) b{' '}
                <strong>{wicketToast.bowler}</strong> · Over {wicketToast.overBallLabel}
                {wicketToast.score
                  ? ` · Score ${wicketToast.score.runs}/${wicketToast.score.wickets}`
                  : ''}
              </span>
            </div>
            <span className="rounded bg-rose-500 px-2 py-0.5 font-mono text-[10px] uppercase text-white">
              OUT
            </span>
          </div>
        )}

        {/* Reconnect Replay Verification Toast */}
        {replayBanner && (
          <div
            role="status"
            aria-live="polite"
            className="mb-4 flex items-center gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-xs font-semibold text-emerald-200 shadow-lg"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              Ordered Catch-up Complete: Replayed <strong>{replayBanner.count}</strong> missed ball
              {replayBanner.count > 1 ? 's' : ''} via <code className="font-mono">/ws?since=</code>{' '}
              up to seq #{replayBanner.latestSeq}.
            </span>
          </div>
        )}

        {/* Admin-only Match Director Strip */}
        <AdminDirectorBar matchId="demo" />

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-slate-400">
            <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
            <p className="text-sm font-medium">Connecting to Krikbuzz Live feed...</p>
          </div>
        ) : error && !scoreboard ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
            <AlertTriangle className="mx-auto mb-2 h-7 w-7 text-rose-400" />
            <h2 className="text-base font-bold text-white">Cannot reach live match server</h2>
            <p className="mt-1 text-xs text-rose-200">{error}</p>
            <button
              type="button"
              onClick={refreshSnapshot}
              className="mt-4 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              Retry Connection
            </button>
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Left / Primary Column: Scoreboard + AI Innings Highlights + Ball Feed */}
            <div className="space-y-5 lg:col-span-7">
              <ScoreboardCard match={match} scoreboard={scoreboard} />
              <InningsSummaryCard summaries={inningsSummaries} />
              <BallFeed balls={balls} />
            </div>

            {/* Right Column: Interactive Hub */}
            <aside className="lg:col-span-5">
              <div className="sticky top-20 rounded-2xl border border-slate-800 bg-slate-900/70 p-4 shadow-xl">
                <div
                  role="tablist"
                  aria-label="Match interactive tabs"
                  className="mb-4 grid grid-cols-4 gap-1 rounded-xl bg-slate-950 p-1 text-xs font-semibold"
                >
                  {[
                    { id: 'predict', label: 'Predict', Icon: Target },
                    { id: 'board', label: `Rank (${leaderboard.length})`, Icon: Trophy },
                    { id: 'chat', label: `Chat (${chatMessages.length})`, Icon: MessageSquare },
                    { id: 'ask', label: 'Ask AI', Icon: Sparkles },
                  ].map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === id}
                      onClick={() => setActiveTab(id)}
                      className={`flex items-center justify-center gap-1 rounded-lg py-2 transition ${
                        activeTab === id
                          ? 'bg-emerald-500 text-slate-950 font-bold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{label}</span>
                    </button>
                  ))}
                </div>

                {activeTab === 'predict' && (
                  <PredictionsPanel
                    matchId="demo"
                    scoreboard={scoreboard}
                    balls={balls}
                    leaderboard={leaderboard}
                    onOpenAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeTab === 'board' && (
                  <LeaderboardPanel leaderboard={leaderboard} onRefresh={refreshSnapshot} />
                )}

                {activeTab === 'chat' && (
                  <ChatPanel
                    matchId="demo"
                    messages={chatMessages}
                    onOpenAuth={() => setAuthModalOpen(true)}
                  />
                )}

                {activeTab === 'ask' && <AskMatchPanel matchId="demo" />}
              </div>
            </aside>
          </div>
        )}
      </main>

      <AuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MatchCentre />
    </AuthProvider>
  );
}