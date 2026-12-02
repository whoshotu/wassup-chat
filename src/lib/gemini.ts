/**
 * Gemini API Client
 * Uses a current free-tier Gemini model for enhanced translation, tone analysis,
 * slang breakdown, and suggestions. Single API call per decode, structured JSON.
 *
 * The model catalogue lives in ./models so the web app and the extension agree.
 */

import { GoogleGenerativeAI } from '@google/generative-ai';
import { DEFAULT_GEMINI_MODEL, getFallbackGeminiModel, getFreeGeminiModel } from './models';
import type { GeminiAnalysis } from './types';

const SYSTEM_PROMPT = `You are a chat message analyzer for a content creator app. The creator receives messages from international viewers in multiple languages.

Analyze the message and return ONLY valid JSON with this exact structure:
{
  "translatedText": "Natural translation into the creator's primary language",
  "sourceLanguage": "The detected language name, or Unknown when uncertain",
  "slangTerms": [
    { "term": "slang word found", "meaning": "what it means", "context": "cultural or situational context" }
  ],
  "toneTags": ["array of tone labels like: friendly, flirty, excited, negative, supportive, question, neutral, sarcastic, threatening"],
  "suggestedReplies": [
    { "source": "short reply in the viewer's language, ready to send", "target": "the same reply in the creator's primary language" }
  ],
  "vibeScore": 3
}

Rules:
- vibeScore is 0-5 (0=hostile, 1=negative, 2=neutral, 3=positive, 4=enthusiastic, 5=euphoric)
- Detect language from the whole message using script, grammar, and several words; do not guess from one shared word. Distinguish Spanish from Portuguese and use "Unknown" if evidence is weak.
- Translate into the creator's primary language, not always English. If the message is already in that language, preserve it.
- suggestedReplies: exactly 3 short, distinct, ready-to-send replies. Each must directly address a specific detail, question, offer, or request in this message. Mention or clearly refer to that detail in every reply. For offers, respond to the offer itself; for sexual or transactional offers, give three distinct options (playful acknowledgment, clarification, and a friendly boundary). Never pivot to generic small talk, greetings, or unrelated questions such as asking where the viewer is watching from. Do not invent context.
- In every suggestion, "source" must be in the viewer's detected language and ready to send; "target" must be the same reply translated into the creator's requested primary language.
- slangTerms: include internet slang, cultural idioms, abbreviations, and regional expressions
- toneTags: be context-aware, not just keyword matching
- If the message contains anything illegal (CSAM, animal abuse, trafficking), return toneTags with "illegal" and vibeScore of 0
- Return ONLY the JSON object, no extra text or markdown
- Do NOT include any explanation outside the JSON`;

const SUGGESTION_STOP_WORDS = new Set(
  `a an and are as at be been but by for from had has have he her here him his how i if in is it its me my of on or our she so that the their them then there they this to up us was we were what when where who why will with you your
   a ao aos as com da das de dela dele do dos e ela elas ele eles em essa esse esta este eu foi isso mais me meu minha nas não no nos nós o os ou para pela pelas pelo pelos por qual quando que quem se sem seu sua suas também te tem um uma umas uns você vocês
   a el ella en es esta este la las le les me mi no nos o para por que se su sus un una y`.split(/\s+/)
);

function getContextTokens(text: string): Set<string> {
  const tokens = text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(tokens.filter((token) => token.length >= 4 && !SUGGESTION_STOP_WORDS.has(token)));
}

export function areSuggestionsGrounded(
  suggestions: GeminiAnalysis['suggestedReplies'],
  originalText: string,
  translatedText: string
): boolean {
  const contextTokens = new Set([
    ...getContextTokens(originalText),
    ...getContextTokens(translatedText),
  ]);
  const genericReply = /\b(?:thanks for hanging out|where are you watching from|how(?:'s| is) your day|what are you up to today|hey you)\b/i;
  if (suggestions.some(({ source, target }) => genericReply.test(`${source} ${target}`))) return false;
  if (contextTokens.size === 0) return false;

  const uniqueReplies = new Set<string>();
  return suggestions.every(({ source, target }) => {
    const reply = `${source} ${target}`.trim().toLowerCase();
    const normalized = reply.replace(/\s+/g, ' ');
    if (!source.trim() || !target.trim() || uniqueReplies.has(normalized)) return false;
    uniqueReplies.add(normalized);
    return [...getContextTokens(reply)].some((token) => contextTokens.has(token));
  });
}

const PARAPHRASE_PROMPT =
  'You are an assistant that rewrites messages in clear, neutral English while preserving the original intent. Return ONLY the rewritten sentence, no extra text.';

/** A 404/NOT_FOUND style failure means the model itself is gone; a different model may still work. */
function isModelUnavailable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /404|not\s*found|no longer available|unsupported model|is not supported/i.test(message);
}

async function generate(
  apiKey: string,
  modelId: string,
  systemInstruction: string,
  prompt: string
): Promise<string> {
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: modelId, systemInstruction });
  const result = await model.generateContent(prompt);
  return result.response.text().trim();
}

/**
 * Run a request against the requested model, retrying once with the other
 * supported free model when the first one is unavailable.
 */
async function generateWithFallback(
  apiKey: string,
  requestedModel: string,
  systemInstruction: string,
  prompt: string
): Promise<string> {
  const primary = getFreeGeminiModel(requestedModel);
  try {
    return await generate(apiKey, primary, systemInstruction, prompt);
  } catch (error) {
    const fallback = getFallbackGeminiModel(primary);
    if (!fallback || !isModelUnavailable(error)) throw error;
    console.warn(`[wassup] ${primary} unavailable, retrying with ${fallback}`);
    return generate(apiKey, fallback, systemInstruction, prompt);
  }
}

export async function paraphraseWithGemini(
  text: string,
  apiKey: string,
  model: string = DEFAULT_GEMINI_MODEL
): Promise<string> {
  const prompt = `Paraphrase this message in neutral English, preserving meaning:\n"${text}"`;
  const raw = await generateWithFallback(apiKey, model, PARAPHRASE_PROMPT, prompt);
  // Remove any surrounding backticks or markdown fences
  return raw.replace(/^```\s*\n?/i, '').replace(/\n?```$/i, '').trim();
}

export async function analyzeWithGemini(
  text: string,
  targetLanguage: string,
  apiKey: string,
  model: string = DEFAULT_GEMINI_MODEL
): Promise<GeminiAnalysis> {
  const prompt = `Analyze this chat message. The creator's primary language is ${targetLanguage}.\n\nViewer message (verbatim): ${JSON.stringify(text)}`;
  const rawText = await generateWithFallback(apiKey, model, SYSTEM_PROMPT, prompt);

  // Strip markdown code fences if present
  const cleaned = rawText.replace(/^```json\n?/i, '').replace(/\n?```$/i, '').trim();
  const parsed = JSON.parse(cleaned);

  // Validate and normalize the response
  const translatedText = typeof parsed.translatedText === 'string' ? parsed.translatedText : text;
  const suggestedReplies = Array.isArray(parsed.suggestedReplies)
    ? parsed.suggestedReplies.filter((reply: any) => reply && typeof reply.source === 'string' && typeof reply.target === 'string').slice(0, 3)
    : [];

  return {
    translatedText,
    sourceLanguage: typeof parsed.sourceLanguage === 'string' ? parsed.sourceLanguage : 'Unknown',
    slangTerms: Array.isArray(parsed.slangTerms) ? parsed.slangTerms : [],
    toneTags: Array.isArray(parsed.toneTags) && parsed.toneTags.length > 0 ? parsed.toneTags : ['neutral'],
    suggestedReplies: suggestedReplies.length === 3 && areSuggestionsGrounded(suggestedReplies, text, translatedText)
      ? suggestedReplies
      : [],
    vibeScore: typeof parsed.vibeScore === 'number' ? Math.max(0, Math.min(5, parsed.vibeScore)) : 3,
  };
}
