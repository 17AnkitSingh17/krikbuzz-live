import { generateLLMText, hasConfiguredLLM } from './llmService.js';

const OBVIOUS_ABUSE_PATTERNS = [
  /\b(f+u+c+k+|f\*+k|sh+i+t+|b+i+t+c+h+|a+s+s+h+o+l+e+|b+a+s+t+a+r+d+|c+u+n+t+|d+i+c+k+h+e+a+d+|m+o+t+h+e+r+f+u+c+k+e*r*)\b/i,
  /\b(madarchod|behenchod|bhosdike|chutiya|gandu|harami|randi|kamina|kutte)\b/i,
  /\b(go\s+die|kill\s+yourself|kys|i\s+will\s+kill\s+you|die\s+you\s+idiot)\b/i,
  /\b(you\s+are\s+(an?\s+)?(idiot|moron|loser|scum|trash|stupid|pathetic|worthless))\b/i,
  /\b(shut\s+up\s+(idiot|moron|stupid|fool)|dumb\s+idiot|stupid\s+idiot)\b/i,
];

function checkLocalAbuse(text) {
  for (const pattern of OBVIOUS_ABUSE_PATTERNS) {
    if (pattern.test(text)) {
      return {
        allowed: false,
        reason: 'Message blocked for abusive or offensive language',
        source: 'rules',
      };
    }
  }
  return null;
}

function parseModerationJSON(rawText) {
  if (!rawText) return null;
  const cleaned = rawText
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();

  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) return null;

  try {
    const parsed = JSON.parse(match[0]);
    if (typeof parsed.allowed === 'boolean') {
      return {
        allowed: parsed.allowed,
        reason: typeof parsed.reason === 'string' ? parsed.reason : '',
      };
    }
  } catch {
    return null;
  }
  return null;
}

export async function moderateChatMessage(text) {
  const localBlock = checkLocalAbuse(text);
  if (localBlock) {
    return localBlock;
  }

  if (!hasConfiguredLLM()) {
    return { allowed: true, reason: '', source: 'rules' };
  }

  const systemPrompt = `You are a strict chat moderator for a live cricket fan chat room.
Decide if a user message should be ALLOWED or BLOCKED.

BLOCK if the message contains:
- Profanity, slurs, hate speech, or sexually explicit content
- Personal attacks, harassment, insults aimed at people/fans/players (including Hindi/Hinglish abuse)
- Threats of violence or self-harm

ALLOW normal sports excitement and cricket slang like:
- "What a killer six!", "Bumrah destroyed him!", "Australia will crush India!", "Terrible shot!", "Come on Kohli!"

Respond ONLY with valid JSON and nothing else:
{"allowed": true, "reason": ""} or {"allowed": false, "reason": "brief reason"}`;

  const { text: llmRaw, provider } = await generateLLMText({
    systemPrompt,
    userPrompt: `Message: "${text}"`,
    maxTokens: 60,
    temperature: 0,
    timeoutMs: 3500,
  });

  const parsed = parseModerationJSON(llmRaw);
  if (parsed) {
    return {
      allowed: parsed.allowed,
      reason: parsed.reason || (parsed.allowed ? '' : 'Message blocked by AI moderation'),
      source: provider,
    };
  }

  // If LLM timed out or returned unparseable output, fail open after local rules passed
  return { allowed: true, reason: '', source: 'fallback' };
}