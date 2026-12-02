# Wassup Decoder - Handoff Report

**Date:** October 28, 2026
**Branch:** `fix/project-review-defects`

---

## 1. What changed in this session

The project review found a set of defects; this branch fixes them. No Learning Brain
features were added (see section 5 for what is still open).

- **AI path uses stable models.** Both builds use `src/lib/models.ts`: `gemini-2.5-flash-lite`
  by default and `gemini-2.5-flash` as the fallback, retried automatically when one is unavailable.
- **AI failures are visible.** `DecodeResult.aiError` is set when a key is supplied
  but the AI path cannot run (rate limit, rejected key, missing model). The decoder
  page shows an amber notice and the extension popup shows the same status instead
  of looking like AI was never enabled.
- **Personal Dictionary actually applies.** `decodeMessage` takes an optional
  dictionary, replaces entries (longest first, unicode word boundaries) before
  detection, translation, and AI analysis, and reports `dictionaryNote`. The web app
  gained a Settings card stored in `wassup_custom_dict`; the extension's existing
  dictionary UI now feeds `background.ts` and the AI prompt instead of going nowhere.
- **One shared library.** `src/lib` is canonical. `scripts/sync-extension-lib.mjs`
  generates the extension's copies, wired into its `predev`/`prebuild`. The drifted
  extension copy and its duplicate `geminiModels.ts` are gone.
- **Extension dependency declared.** It imported `@google/generative-ai` without
  listing it and only typechecked by resolving through the root `node_modules`.
- **Types consolidated.** `DecodeResult` and friends live in `src/lib/types.ts`;
  `src/types/index.ts` re-exports them. The three hand-maintained copies are gone.
- **Builds fail on type errors.** Root `build` is now `tsc --noEmit && vite build`;
  both packages gained a `typecheck` script. The stray `extensionerror.txt` bundle
  was deleted.
- **The extension has no license check.** The key prompt, the activation screen and
  the expiry are gone: the popup opens straight into the settings and the
  background worker translates without asking for a pass. It is sold as a one-time
  payment, so there is nothing to enforce after the purchase. The build ships the
  GPL-3.0 text and `TERMS.txt`, so sharing a copy is allowed by the licence rather
  than a leak to close.
- **Old gating code removed.** The unused license Worker and the pre-fix extension
  snapshot were deleted; both existed only for the removed gating model.

---

## 2. Current architecture

| Piece | Location | Notes |
| --- | --- | --- |
| Web app | `src/` + root config | React 18, Vite 7, Tailwind, shadcn/ui, PWA. Static deploy (`render.yaml`). |
| Shared logic | `src/lib/` | decoder, translation (on-device engine), gemini, models, rate limit, idiom helper, types. Canonical. |
| Extension | `wassup-extension/` (gitignored) | MV3 + crxjs. Local only; see section 4. |

Decode flow: `decodeMessage(text, targetLang, geminiKey?, customDict?)` applies the
dictionary, tries Gemini when a key exists and the rate limit allows, otherwise runs
the free path (on-device language detection, idiom disambiguation, on-device
translation with a dictionary fallback, tone and vibe heuristics, template replies).
Every result names the engine that produced it. Safety scanning runs on the original
and the translation, independent of which path produced it.

`src/lib/translation.ts` owns the browser Translator and LanguageDetector APIs: it
caches one translator per language pair, chunks long messages, and returns typed
failures (`unsupported`, `needs-activation`) so the decoder falls back deliberately.

All user state is client-side. The web app uses `wassup_history`,
`wassup_preferred_lang`, `wassup_custom_dict`, `wassup-theme`,
`wassup_gemini_api_key`, `wassup_gemini_usage`. The extension uses
`chrome.storage.local` (`wassupTargetLanguage`, `wassupUniversalToggle`, `wassupCustomDict`,
`wassupGeminiKey`, `wassupGeminiModel`, `wassupDeepAI`, `wassupAiVerified`,
`wassupReplyLang`, `wassupLastAiError`).

### Personal Dictionary ownership

- `src/hooks/usePersonalDictionary.ts` owns the entries and the `wassup_custom_dict` key. Nothing else reads or writes that key.
- `src/components/PersonalDictionaryCard.tsx` is the settings UI. It holds only its two draft inputs and calls `onAdd` / `onRemove`.
- `src/pages/DecoderPage.tsx` calls the hook, passes `entries` into `decodeMessage`, and renders the card with three props.
- The decode-side logic stays in `src/lib/decoder.ts` (`applyCustomDictionary`), which the extension receives through the sync script.

Storage, presentation, and decode behavior therefore each have one place to change.

---

## 3. How to work on it

```bash
npm install            # web app
npm run dev            # web app dev server
npm run typecheck      # tsc --noEmit
npm run sync:lib       # regenerate wassup-extension/src/lib from src/lib
npm run build          # typecheck + production build

cd wassup-extension
npm install            # its own deps, including @google/generative-ai
npm run build          # syncs the shared lib first, then tsc + vite
zip -r wassup-extension.zip dist/
```

Edit `src/lib` only; the extension copies are generated and carry a banner. Running
the sync twice must produce no diff (it is idempotent).

---

## 4. The extension is intentionally not tracked

`wassup-extension/` stays in `.gitignore` so the extension is not published from
this public repository. No tracked copy of the extension exists; earlier snapshots
were removed from the working tree and remain reachable only through git history.

Consequences to keep in mind:

- Fixes made inside `wassup-extension/` on this branch are local only. The extension
  work in this session (dictionary wiring, AI error reporting, dependency
  declaration, generated lib) exists on the maintainer's machine.
- `wassup-extension/dist.pem` is the CRX signing key. It is gitignored and excluded
  from the baseline. Never commit it; rotate it if it ever leaks.
- If real history is wanted later, give the extension its own private remote.

---

## 5. What is still open

1. **Distribution is the Ko-fi ZIP.** The landing page CTAs point at the shop item, so
   that entry has to stay in step with the build you ship. The price buys the packaged
   build and install support, not exclusivity: the code is public GPL-3.0 and the ZIP
   says so, so a shared copy is permitted by design.
2. **Learning Brain is still unstarted** apart from the dictionary, which is now live.
   Remaining items from `LEARNING_BRAIN_PLAN.md`: context memory (last ~15 messages),
   the feedback loop plus `feedbackService.ts`, and the suggested-reply / non-English
   translation prompt overhaul.
3. **Auth remains a mock.** `AuthPage.tsx` just navigates after a timeout; there is
   no backend, no accounts, and history is per-device.
4. **The free decoder is still best-effort.** On-device translation needs Chrome or
   Edge 138+ and a one-time model download per language pair; everywhere else the
   fallback dictionary is tiny. The safety scanner is regex-based and only aims at
   illegal content, not general moderation.

---

## 6. Verification performed

- `npx tsc --noEmit` in the root and in `wassup-extension/`.
- `npm run build` in the root; the extension build with its sync prebuild.
- `node scripts/sync-extension-lib.mjs` run twice, no diff on the second run.
- Manual web-app smoke test of a decode with and without a Personal Dictionary entry,
  plus a browser check that an unsupported engine shows the word-lookup notice.

---

## 7. Style rules to keep

- No em dashes or `---` separators in user-facing copy or generated text.
- Keep API keys out of anything but local storage; the Gemini key is user-supplied.
- New copy should stay casual and short, matching the existing UI voice.
