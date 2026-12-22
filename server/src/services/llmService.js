const GROQ_MODEL_CHAIN = (
  process.env.GROQ_MODELS ||
  process.env.GROQ_MODEL ||
  'qwen/qwen3.8-27b,openai/gpt-oss-20b,openai/gpt-oss-120b,allam-2-7b'
)
  .split(',')
  .map((m) => m.trim())
  .filter(Boolean);

const GEMINI_MODEL_CHAIN = (
  process.env.GEMINI_MODELS ||
  process.env.GEMINI_MODEL ||
  'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.5-flash,gemma-4-31b-it,gemma-4-26b-a4b-it'
)
  .split(',')
  .map((m) => m.trim())
  .filter(Boolean);

// Circuit breaker: Map<provider:model, cooldownUntilTimestamp>
const modelCooldowns = new Map();

function isCoolingDown(key) {
  const until = modelCooldowns.get(key);
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldowns.delete(key);
    return false;
  }
  return true;
}

function setCooldown(key, errMsg) {
  const isDailyLimit = /per day|RPD|daily|exceeded your current quota/i.test(errMsg);
  const durationMs = isDailyLimit ? 10 * 60_000 : 60_000;
  modelCooldowns.set(key, Date.now() + durationMs);
}

function cleanModelOutput(raw) {
  if (!raw) return null;
  const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  return cleaned || null;
}

async function callGroq({ model, systemPrompt, userPrompt, maxTokens, temperature, timeoutMs }) {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        max_tokens: Math.max(maxTokens, 300),
        temperature,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      const err = new Error(`Groq (${model}) HTTP ${res.status}: ${errBody.slice(0, 160)}`);
      err.status = res.status;
      throw err;
    }

    const data = await res.json();
    return cleanModelOutput(data?.choices?.[0]?.message?.content);
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini({ model, systemPrompt, userPrompt, maxTokens, temperature, timeoutMs }) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const isGemma = model.startsWith('gemma-');

    const body = isGemma
      ? {
          contents: [
            {
              role: 'user',
              parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
            },
          ],
          generationConfig: {
            maxOutputTokens: Math.max(maxTokens, 250),
            temperature,
          },
        }
      : {
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            maxOutputTokens: Math.max(maxTokens, 250),
            temperature,
          },
        };

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      const err = new Error(`Gemini (${model}) HTTP ${res.status}: ${errBody.slice(0, 160)}`);
      err.status = res.status;
      throw err;
    }

    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('')
      .trim();

    return cleanModelOutput(text);
  } finally {
    clearTimeout(timer);
  }
}

export function hasConfiguredLLM() {
  return Boolean(process.env.GROQ_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim());
}

export async function generateLLMText({
  systemPrompt,
  userPrompt,
  maxTokens = 160,
  temperature = 0.2,
  timeoutMs = 6000,
}) {
  const preferred = (process.env.LLM_PROVIDER || 'groq').toLowerCase();
  const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());

  const groqCandidates = hasGroq
    ? GROQ_MODEL_CHAIN.map((model) => ({ provider: 'groq', model }))
    : [];
  const geminiCandidates = hasGemini
    ? GEMINI_MODEL_CHAIN.map((model) => ({ provider: 'gemini', model }))
    : [];

  const candidates =
    preferred === 'gemini'
      ? [...geminiCandidates, ...groqCandidates]
      : [...groqCandidates, ...geminiCandidates];

  for (const { provider, model } of candidates) {
    const key = `${provider}:${model}`;
    if (isCoolingDown(key)) continue;

    try {
      const text =
        provider === 'groq'
          ? await callGroq({ model, systemPrompt, userPrompt, maxTokens, temperature, timeoutMs })
          : await callGemini({ model, systemPrompt, userPrompt, maxTokens, temperature, timeoutMs });

      if (text) {
        return { text, provider: `${provider}/${model}` };
      }
    } catch (err) {
      if (err.status === 429 || err.status === 404) {
        setCooldown(key, err.message);
      }
      console.warn(`LLM fallback -> ${err.message}`);
    }
  }

  return { text: null, provider: 'fallback' };
}