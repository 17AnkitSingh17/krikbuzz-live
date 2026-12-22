import { askTheMatch } from '../services/aiMatchService.js';

// Required contract: POST /api/matches/:id/ask { question } -> { "answer": "..." }
export async function handleAskMatch(req, res) {
  const { id: matchId } = req.params;
  const rawQuestion = req.body?.question;

  if (typeof rawQuestion !== 'string' || rawQuestion.trim().length === 0) {
    return res.status(400).json({ error: 'question is required and cannot be empty' });
  }

  const question = rawQuestion.trim();
  if (question.length > 300) {
    return res.status(400).json({ error: 'question cannot exceed 300 characters' });
  }

  const result = await askTheMatch(matchId, question);
  if (result.notFound) {
    return res.status(404).json({ error: 'Match not found' });
  }

  return res.status(200).json({
    answer: result.answer,
    grounded: result.grounded,
    refused: result.refused,
    provider: result.provider,
    evidence: result.evidence,
  });
}