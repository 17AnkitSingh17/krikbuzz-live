import { useEffect, useRef, useState } from 'react';
import {
  Sparkles,
  Send,
  ShieldCheck,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Loader2,
  Database,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { apiRequest } from '../lib/api';

const QUICK_QUESTIONS = [
  { label: 'Top scorer?', q: 'Who is the top scorer so far and what is the current score?' },
  { label: 'Top bowler?', q: 'Who has taken the most wickets so far?' },
  { label: 'Run rate & chase?', q: 'What is the current score, run rate, and target?' },
  { label: 'Test: Toss/Weather', q: 'Who won the toss and what is the weather?', isGuardrailTest: true },
  { label: 'Test: MS Dhoni', q: 'How many runs has MS Dhoni scored in this match?', isGuardrailTest: true },
];

export default function AskMatchPanel({ matchId = 'demo' }) {
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [history, setHistory] = useState([]);
  const [expandedEvidenceId, setExpandedEvidenceId] = useState(null);
  const [error, setError] = useState('');

  // Voice Ask AI state
  const [listening, setListening] = useState(false);
  const [speakAnswers, setSpeakAnswers] = useState(false);
  const recognitionRef = useRef(null);

  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition
      : null;
  const speechSupported = Boolean(SpeechRecognitionCtor);
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
        if (ttsSupported) window.speechSynthesis.cancel();
      } catch {
        // Ignore cleanup error
      }
    };
  }, [ttsSupported]);

  const speakText = (text) => {
    if (!ttsSupported || !text) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-IN';
      utter.rate = 1.05;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore TTS error
    }
  };

  const submitQuestion = async (qText, { viaVoice = false } = {}) => {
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
        viaVoice,
      };

      setHistory((prev) => [entry, ...prev].slice(0, 12));

      if (speakAnswers || viaVoice) {
        speakText(res.answer);
      }
    } catch (err) {
      setError(err.message || 'Unable to reach AI analyst right now.');
    } finally {
      setAsking(false);
    }
  };

  const toggleVoiceInput = () => {
    if (!speechSupported) {
      setError('Voice input requires Chrome or Edge browser with microphone access.');
      return;
    }

    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setListening(false);
      return;
    }

    setError('');
    try {
      const rec = new SpeechRecognitionCtor();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;

      rec.onstart = () => setListening(true);
      rec.onend = () => setListening(false);
      rec.onerror = (evt) => {
        setListening(false);
        if (evt.error !== 'no-speech' && evt.error !== 'aborted') {
          setError(`Mic error (${evt.error}). Check browser microphone permission.`);
        }
      };
      rec.onresult = (evt) => {
        const transcript = evt.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setQuestion(transcript);
          submitQuestion(transcript, { viaVoice: true });
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setListening(false);
      setError('Could not start voice recognition.');
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    submitQuestion(question);
  };

  return (
    <div className="flex h-[480px] flex-col">
      {/* Grounded Header + Read Aloud Toggle */}
      <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1 font-semibold text-violet-300">
          <Sparkles className="h-3.5 w-3.5" />
          Grounded AI Analyst
        </span>
        <div className="flex items-center gap-1.5">
          {ttsSupported && (
            <button
              type="button"
              onClick={() => {
                if (speakAnswers) window.speechSynthesis.cancel();
                setSpeakAnswers((v) => !v);
              }}
              title="Toggle voice read-aloud for AI answers"
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                speakAnswers
                  ? 'border-violet-400/50 bg-violet-500/20 text-violet-200'
                  : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-slate-200'
              }`}
            >
              {speakAnswers ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
              Voice
            </button>
          )}
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
            <Database className="h-3 w-3" />
            Grounded
          </span>
        </div>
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
        {listening && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2.5 text-xs font-semibold text-rose-200">
            <span className="h-2 w-2 rounded-full bg-rose-400 animate-ping" />
            Listening... Ask &ldquo;Who is the top scorer?&rdquo; or &ldquo;What is the score?&rdquo;
          </div>
        )}

        {asking && (
          <div className="flex items-center gap-2 rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2.5 text-xs text-violet-200">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-400" />
            Computing live match facts & verifying numbers...
          </div>
        )}

        {history.length === 0 && !asking && !listening ? (
          <div className="flex h-full flex-col items-center justify-center px-3 text-center text-xs text-slate-500">
            <Sparkles className="mb-2 h-6 w-6 text-violet-400/70" />
            <p className="font-semibold text-slate-300">Type or tap the Mic to ask live stats</p>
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
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-300">Q: {item.question}</span>
                  {ttsSupported && (
                    <button
                      type="button"
                      onClick={() => speakText(item.answer)}
                      aria-label="Read answer aloud"
                      className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-violet-300"
                    >
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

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

      {/* Ask Input + Mic Button */}
      <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
        <input
          type="text"
          maxLength={300}
          value={question}
          disabled={asking}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={listening ? 'Speak your question...' : 'Ask about score, top scorer, wickets...'}
          className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-violet-500 focus:outline-none disabled:opacity-50"
        />

        <button
          type="button"
          onClick={toggleVoiceInput}
          disabled={asking}
          title={
            speechSupported
              ? listening
                ? 'Stop listening'
                : 'Voice Ask the Match (speak your question)'
              : 'Voice input not supported in this browser'
          }
          aria-label={listening ? 'Stop voice input' : 'Start voice input'}
          className={`inline-flex items-center justify-center rounded-xl border p-2 transition disabled:opacity-50 ${
            listening
              ? 'border-rose-400 bg-rose-500 text-white animate-pulse'
              : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-violet-400 hover:text-violet-300'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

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