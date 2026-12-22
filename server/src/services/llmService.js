const DEFAULT_GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-20b';
const DEFAULT_GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

function cleanModelOutput(raw) {
  if (!raw) return null;
  // Strip any <think>...</think> reasoning tags if emitted by a reasoning model
  const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  return cleaned || null;
}

async function callGroq({ systemPrompt, userPrompt, maxTokens, temperature, timeoutMs }) {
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
        model: DEFAULT_GROQ_MODEL,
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
      throw new Error(`Groq HTTP ${res.status}: ${errBody.slice(0, 180)}`);
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    return cleanModelOutput(content);
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini({ systemPrompt, userPrompt, maxTokens, temperature, timeoutMs }) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          maxOutputTokens: Math.max(maxTokens, 250),
          temperature,
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Gemini HTTP ${res.status}: ${errBody.slice(0, 180)}`);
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
  const order = preferred === 'gemini' ? ['gemini', 'groq'] : ['groq', 'gemini'];

  for (const provider of order) {
    try {
      const text =
        provider === 'groq'
          ? await callGroq({ systemPrompt, userPrompt, maxTokens, temperature, timeoutMs })
          : await callGemini({ systemPrompt, userPrompt, maxTokens, temperature, timeoutMs });

      if (text) {
        return { text, provider };
      }
    } catch (err) {
      console.warn(`LLM (${provider}) failed: ${err.message}`);
    }
  }

  return { text: null, provider: 'fallback' };
}