import { detectKeywordLanguage } from "./text-language";

/**
 * Keyword-language allowlist helpers for rank tracking.
 *
 * Each tracker stores a comma-separated allowlist in `keywordLanguages`:
 *   "en"         English only (default for English sites)
 *   "en,zh-TW"   English + Traditional Chinese (Traditional Chinese sites)
 * Every other language (Simplified Chinese, Japanese, German, ...) is blocked.
 */

export type KeywordLanguageCode = "en" | "zh-TW";
export type KeywordLanguageAllowlist = "en" | "en,zh-TW";

export const KEYWORD_LANGUAGE_OPTIONS: ReadonlyArray<{
  value: KeywordLanguageAllowlist;
  label: string;
}> = [
  { value: "en", label: "仅英文（屏蔽其他语言）" },
  { value: "en,zh-TW", label: "英文 + 繁体中文（屏蔽其他语言）" },
];

/** Parses a config's comma-separated keyword-language allowlist. */
export function parseKeywordLanguageList(
  value: string | null | undefined,
): KeywordLanguageCode[] {
  const codes: KeywordLanguageCode[] = [];
  for (const part of (value ?? "en").split(",")) {
    const code = part.trim();
    if (code === "en" || code === "zh-TW") codes.push(code);
  }
  return codes.length > 0 ? codes : ["en"];
}

/** The default allowlist for a new tracker, following its SERP language. */
export function defaultKeywordLanguagesForSerpLanguage(
  languageCode: string | null | undefined,
): KeywordLanguageAllowlist {
  return (languageCode ?? "").toLowerCase().startsWith("zh")
    ? "en,zh-TW"
    : "en";
}

/** Coerces an arbitrary stored value into one of the two allowlist options. */
export function normalizeKeywordLanguageOption(
  value: string | null | undefined,
): KeywordLanguageAllowlist {
  return parseKeywordLanguageList(value).includes("zh-TW")
    ? "en,zh-TW"
    : "en";
}

/**
 * Whether a keyword is allowed by a tracker's language allowlist. English is
 * only accepted when "en" is listed, Traditional Chinese only when "zh-TW"
 * is, and everything else is blocked.
 */
export function isKeywordAllowed(
  keyword: string,
  allowedLanguages: string | null | undefined,
): boolean {
  const allowed = parseKeywordLanguageList(allowedLanguages);
  const language = detectKeywordLanguage(keyword);
  if (language === "english") return allowed.includes("en");
  if (language === "traditional-chinese") return allowed.includes("zh-TW");
  return false;
}

/** Short label for a config's allowlist, used in filters and toasts. */
export function keywordLanguageFilterLabel(
  allowedLanguages: string | null | undefined,
): string {
  return parseKeywordLanguageList(allowedLanguages).includes("zh-TW")
    ? "英文/繁体中文"
    : "英文";
}
