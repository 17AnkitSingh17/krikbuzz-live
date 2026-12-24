import { useState } from 'react';
import {
  Sparkles,
  Send,
  ShieldCheck,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Loader2,
  Database,
} from 'lucide-react';
import { apiRequest } from '../lib/api';

const QUICK_QUESTIONS = [
  { label: 'Top scorer?', q: 'Who is the top scorer so far and what is the current score?' },
  { label: 'Top bowler?', q: 'Who has taken the most wickets so far?' },
  { label: 'Run rate & chase?', q: 'What is the current score, run rate, and target?' },
  { label: 'Test: Toss/Weather', q: 'Who won the toss and what is the weather?', isGuardrailTest: true },
  { label: 'Test: MS Dhoni', q: 'How many runs has MS Dhoni scored in this match?', isGuardrailTest: true },
];

export default function AskMatchPanel({ matchId = 'demo', extraInputSlot = null }) {
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [history, setHistory] = useState([]);
  const [expandedEvidenceId, setExpandedEvidenceId] = useState(null);
  const [error, setError] = useState('');

  const submitQuestion = async (qText) => {
    const trimmed = qText.trim();
    if (!trimmed || asking) return;

    setAsking(true);
    setError('');
    setQuestion('');

    try {
      const res = await apiRequest(`/api/matches/${matchId}/ask`, {
        method: 'POST',
        body: { question: trimmed },
      });

      const entry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        question: trimmed,
        answer: res.answer,
        grounded: Boolean(res.grounded),
        refused: Boolean(res.refused),
        provider: res.provider || 'guardrail',
        evidence: res.evidence || null,
      };

      setHistory((prev) => [entry, ...prev].slice(0, 12));
    } catch (err) {
      setError(err.message || 'Unable to reach AI analyst right now.');
    } finally {
      setAsking(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitQuestion(question);
  };

  return (
    <div className="flex h-[480px] flex-col">
      {/* Grounded Header */}
      <div className="mb-2 flex items-center justify-between text-[11px]">
        <span className="inline-flex items-center gap-1 font-semibold text-violet-300">
          <Sparkles className="h-3.5 w-3.5" />
          Grounded AI Analyst
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
          <Database className="h-3 w-3" />
          Zero-Hallucination Guardrail
        </span>
      </div>

      {/* Quick Prompt Chips */}
      <div className="mb-2.5 flex flex-wrap gap-1.5">
        {QUICK_QUESTIONS.map((item) => (
          <button
            key={item.label}
            type="button"
            disabled={asking}
            onClick={() => submitQuestion(item.q)}
            className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold transition disabled:opacity-50 ${
              item.isGuardrailTest
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20'
                : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Q&A History */}
      <div className="flex-1 space-y-2.5 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        {asking && (
          <div className="flex items-center gap-2 rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2.5 text-xs text-violet-200">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-400" />
            Computing live match facts & verifying numbers...
          </div>
        )}

        {history.length === 0 && !asking ? (
          <div className="flex h-full flex-col items-center justify-center px-3 text-center text-xs text-slate-500">
            <Sparkles className="mb-2 h-6 w-6 text-violet-400/70" />
            <p className="font-semibold text-slate-300">Ask anything about this live match</p>
            <p className="mt-1 text-[11px]">
              Every number is verified against stored MongoDB balls. Try an amber{' '}
              <span className="text-amber-300">Test</span> chip above to see the anti-hallucination
              refusal in action.
            </p>
          </div>
        ) : (
          history.map((item) => {
            const isOpen = expandedEvidenceId === item.id;
            return (
              <div
                key={item.id}
                className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 text-xs"
              >
                <div className="mb-1.5 font-semibold text-slate-300">Q: {item.question}</div>

                <p className="leading-relaxed text-white">{item.answer}</p>

                {/* Grounding Badge + Evidence Drawer Toggle */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.refused ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                        <AlertTriangle className="h-3 w-3" />
                        Guardrail Refusal (No Invented Stats)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        <ShieldCheck className="h-3 w-3" />
                        Grounded in Live Data
                      </span>
                    )}
                    <span className="font-mono text-[9px] text-slate-500">{item.provider}</span>
                  </div>

                  {item.evidence && (
                    <button
                      type="button"
                      onClick={() => setExpandedEvidenceId(isOpen ? null : item.id)}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-400 hover:text-emerald-300"
                    >
                      Evidence
                      {isOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </button>
                  )}
                </div>

                {isOpen && item.evidence && (
                  <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-lg border border-slate-800 bg-slate-950 p-2 font-mono text-[10px] text-slate-300">
                    <div>
                      <span className="text-slate-500">Score:</span> {item.evidence.score}
                    </div>
                    <div>
                      <span className="text-slate-500">RR:</span> {item.evidence.runRate}
                    </div>
                    <div>
                      <span className="text-slate-500">Top Bat:</span> {item.evidence.topScorer}
                    </div>
                    <div>
                      <span className="text-slate-500">Top Bowl:</span> {item.evidence.topBowler}
                    </div>
                    <div className="col-span-2 text-slate-500">
                      Cycle #{item.evidence.cycle} · {item.evidence.ballsAnalyzed} balls verified
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {error && (
        <p className="mt-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300">
          {error}
        </p>
      )}

      {/* Ask Input */}
      <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
        <input
          type="text"
          maxLength={300}
          value={question}
          disabled={asking}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about score, top scorer, wickets..."
          className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-violet-500 focus:outline-none disabled:opacity-50"
        />
        {extraInputSlot}
        <button
          type="submit"
          disabled={asking || !question.trim()}
          aria-label="Ask AI"
          className="inline-flex items-center gap-1 rounded-xl bg-violet-500 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-violet-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {asking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          Ask
        </button>
      </form>
    </div>
  );
}