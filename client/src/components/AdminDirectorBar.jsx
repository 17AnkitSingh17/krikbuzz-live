import { useState } from 'react';
import { ShieldCheck, Play, Zap, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';

const QUICK_ACTIONS = [
  { label: 'Next Ball', payload: {}, style: 'bg-emerald-500 text-slate-950 hover:bg-emerald-400' },
  {
    label: '4 Runs',
    payload: { runsOffBat: 4, runs: 4, isWicket: false, extraType: null },
    style: 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25',
  },
  {
    label: '6 Runs',
    payload: { runsOffBat: 6, runs: 6, isWicket: false, extraType: null },
    style: 'border border-amber-400/40 bg-amber-400/15 text-amber-200 hover:bg-amber-400/25',
  },
  {
    label: 'Wicket',
    payload: { runsOffBat: 0, runs: 0, isWicket: true, wicketType: 'bowled', extraType: null },
    style: 'border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25',
  },
  {
    label: 'Wide',
    payload: { runsOffBat: 0, runs: 1, extras: 1, isWicket: false, extraType: 'wide' },
    style: 'border border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25',
  },
];

export default function AdminDirectorBar({ matchId = 'demo' }) {
  const { isAdmin, token } = useAuth();
  const [busyAction, setBusyAction] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  if (!isAdmin) return null;

  const triggerSingle = async (label, payload) => {
    if (busyAction) return;
    setBusyAction(label);
    setStatusMsg('');
    try {
      const res = await apiRequest(`/api/matches/${matchId}/simulate`, {
        method: 'POST',
        token,
        body: payload,
      });
      const seq = res?.ball?.seq ?? res?.seq;
      setStatusMsg(seq ? `Triggered "${label}" -> seq #${seq}` : `Triggered "${label}"`);
    } catch (err) {
      setStatusMsg(`Error: ${err.message}`);
    } finally {
      setBusyAction('');
    }
  };

  const triggerBurst = async (count = 3) => {
    if (busyAction) return;
    setBusyAction('Burst');
    setStatusMsg('');
    try {
      let lastSeq = null;
      for (let i = 0; i < count; i += 1) {
        const res = await apiRequest(`/api/matches/${matchId}/simulate`, {
          method: 'POST',
          token,
          body: {},
        });
        lastSeq = res?.ball?.seq ?? res?.seq ?? lastSeq;
      }
      setStatusMsg(`Simulated ${count} balls${lastSeq ? ` (up to seq #${lastSeq})` : ''}`);
    } catch (err) {
      setStatusMsg(`Burst error: ${err.message}`);
    } finally {
      setBusyAction('');
    }
  };

  return (
    <section
      aria-label="Admin Match Director Controls"
      className="mb-4 rounded-2xl border border-amber-500/35 bg-gradient-to-r from-amber-500/10 via-slate-900 to-slate-900 px-4 py-3 shadow-lg"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-amber-400/20 text-amber-300">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div>
            <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Admin Match Director
            </div>
            <div className="text-[11px] text-slate-400">
              {statusMsg || 'POST /api/matches/demo/simulate · Instant live broadcast controls'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_ACTIONS.map((act) => (
            <button
              key={act.label}
              type="button"
              disabled={Boolean(busyAction)}
              onClick={() => triggerSingle(act.label, act.payload)}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition disabled:opacity-50 ${act.style}`}
            >
              {busyAction === act.label ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : act.label === 'Next Ball' ? (
                <Play className="h-3 w-3" />
              ) : null}
              {act.label}
            </button>
          ))}

          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => triggerBurst(3)}
            title="Simulate 3 rapid deliveries to finish an over quickly"
            className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1.5 text-xs font-bold text-violet-200 transition hover:bg-violet-500/25 disabled:opacity-50"
          >
            {busyAction === 'Burst' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Zap className="h-3 w-3" />
            )}
            Burst x3
          </button>
        </div>
      </div>
    </section>
  );
}