/**
 * Gemini model catalogue shared by the web app and the extension.
 *
 * Only stable Gemini API model IDs belong here. Do not add speculative preview
 * names: an unknown model makes the app silently fall back to generic local replies.
 */

export const FREE_GEMINI_MODELS = [
  { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (default)' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
] as const;

export const DEFAULT_GEMINI_MODEL = FREE_GEMINI_MODELS[0].id;

/** Coerce any stored value back to a model this app supports. */
export function getFreeGeminiModel(value: unknown): string {
  return FREE_GEMINI_MODELS.find((model) => model.id === value)?.id ?? DEFAULT_GEMINI_MODEL;
}

/** The other supported free model, used as a retry target when one is unavailable. */
export function getFallbackGeminiModel(value: unknown): string | undefined {
  const primary = getFreeGeminiModel(value);
  return FREE_GEMINI_MODELS.find((model) => model.id !== primary)?.id;
}
