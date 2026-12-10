/* eslint-disable max-lines -- country data table */
/**
 * Supported keyword-data countries and their data provider.
 *
 * Default provider is DataForSEO Labs (94 countries; source:
 * https://api.dataforseo.com/v3/dataforseo_labs/locations_and_languages).
 * Countries Labs does not cover are marked `googleAdsOnly` and are served by
 * the DataForSEO Keywords Data API (Google Ads endpoints), which covers the
 * full Google geotarget list — see specs/0004-keyword-data-source-routing.md.
 * Google-Ads-only rows have no keyword difficulty or search intent.
 *
 * For countries with multiple Google-supported languages, we pick the
 * language with the largest keyword corpus (the primary search market)
 * as the default. The APIs accept a single location_code + language_code
 * pair per request, so we expose one entry per country. Language codes for
 * googleAdsOnly entries must exist in BOTH the Google Ads and SERP language
 * lists (rank tracking shares this picker and uses the SERP API).
 *
 * Entries are sorted alphabetically by country name; pick US as the
 * product-wide default via DEFAULT_LOCATION_CODE below.
 */
export const DEFAULT_LOCATION_CODE = 2840;

/**
 * Human-readable form of a canonical DataForSEO location_name, whose segments
 * are comma-separated with inconsistent spacing ("Portland-Auburn, ME,United
 * States"). Trims each segment; `maxSegments` truncates for compact display
 * ("Enid, Oklahoma").
 */
export function formatLocationLabel(
  locationName: string,
  maxSegments?: number,
): string {
  const parts = locationName.split(",").map((part) => part.trim());
  return (maxSegments ? parts.slice(0, maxSegments) : parts).join(", ");
}

/**
 * shortLabel is a *display* label; the one entry that diverges from ISO
 * 3166-1 alpha-2 is the United Kingdom ("UK" reads better, ISO is "GB").
 */
const ISO_COUNTRY_OVERRIDES: Record<string, string> = { UK: "GB" };

/**
 * The display name of a market, e.g. 2840 -> "美国".
 */
export function getLocationLabel(locationCode: number): string {
  return (
    LOCATION_OPTIONS.find((option) => option.code === locationCode)?.label ??
    "未知市场"
  );
}

/**
 * Lowercase ISO 3166-1 alpha-2 code for a country location_code — the format
 * DataForSEO's per-country endpoints (e.g. SERP locations) require.
 */
export function getIsoCountryCode(locationCode: number): string {
  const shortLabel =
    LOCATION_OPTIONS.find((option) => option.code === locationCode)
      ?.shortLabel ?? "US";
  return (ISO_COUNTRY_OVERRIDES[shortLabel] ?? shortLabel).toLowerCase();
}

type KeywordDataProvider = "labs" | "google_ads";

type LocationOption = {
  code: number;
  label: string;
  shortLabel: string;
  languageCode: string;
  /** Set when DataForSEO Labs does not support this country. */
  googleAdsOnly?: true;
};

const RAW_LOCATION_OPTIONS: readonly LocationOption[] = [
  { code: 2008, label: "阿尔巴尼亚", shortLabel: "AL", languageCode: "sq" },
  { code: 2012, label: "阿尔及利亚", shortLabel: "DZ", languageCode: "fr" },
  {
    code: 2020,
    label: "安道尔",
    shortLabel: "AD",
    languageCode: "ca",
    googleAdsOnly: true,
  },
  { code: 2024, label: "安哥拉", shortLabel: "AO", languageCode: "pt" },
  { code: 2032, label: "阿根廷", shortLabel: "AR", languageCode: "es" },
  { code: 2051, label: "亚美尼亚", shortLabel: "AM", languageCode: "hy" },
  { code: 2036, label: "澳大利亚", shortLabel: "AU", languageCode: "en" },
  { code: 2040, label: "奥地利", shortLabel: "AT", languageCode: "de" },
  { code: 2031, label: "阿塞拜疆", shortLabel: "AZ", languageCode: "az" },
  {
    code: 2044,
    label: "巴哈马",
    shortLabel: "BS",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2048, label: "巴林", shortLabel: "BH", languageCode: "ar" },
  { code: 2050, label: "孟加拉国", shortLabel: "BD", languageCode: "bn" },
  {
    code: 2052,
    label: "巴巴多斯",
    shortLabel: "BB",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2056, label: "比利时", shortLabel: "BE", languageCode: "nl" },
  {
    code: 2084,
    label: "伯利兹",
    shortLabel: "BZ",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2068, label: "玻利维亚", shortLabel: "BO", languageCode: "es" },
  { code: 2070, label: "波黑", shortLabel: "BA", languageCode: "bs" },
  {
    code: 2072,
    label: "博茨瓦纳",
    shortLabel: "BW",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2076, label: "巴西", shortLabel: "BR", languageCode: "pt" },
  {
    code: 2096,
    label: "文莱",
    shortLabel: "BN",
    languageCode: "ms",
    googleAdsOnly: true,
  },
  { code: 2100, label: "保加利亚", shortLabel: "BG", languageCode: "bg" },
  { code: 2854, label: "布基纳法索", shortLabel: "BF", languageCode: "fr" },
  { code: 2116, label: "柬埔寨", shortLabel: "KH", languageCode: "en" },
  { code: 2120, label: "喀麦隆", shortLabel: "CM", languageCode: "fr" },
  { code: 2124, label: "加拿大", shortLabel: "CA", languageCode: "en" },
  { code: 2152, label: "智利", shortLabel: "CL", languageCode: "es" },
  { code: 2170, label: "哥伦比亚", shortLabel: "CO", languageCode: "es" },
  { code: 2188, label: "哥斯达黎加", shortLabel: "CR", languageCode: "es" },
  { code: 2384, label: "科特迪瓦", shortLabel: "CI", languageCode: "fr" },
  { code: 2191, label: "克罗地亚", shortLabel: "HR", languageCode: "hr" },
  { code: 2196, label: "塞浦路斯", shortLabel: "CY", languageCode: "el" },
  { code: 2203, label: "捷克", shortLabel: "CZ", languageCode: "cs" },
  { code: 2208, label: "丹麦", shortLabel: "DK", languageCode: "da" },
  {
    code: 2214,
    label: "多米尼加",
    shortLabel: "DO",
    languageCode: "es",
    googleAdsOnly: true,
  },
  { code: 2218, label: "厄瓜多尔", shortLabel: "EC", languageCode: "es" },
  { code: 2818, label: "埃及", shortLabel: "EG", languageCode: "ar" },
  { code: 2222, label: "萨尔瓦多", shortLabel: "SV", languageCode: "es" },
  { code: 2233, label: "爱沙尼亚", shortLabel: "EE", languageCode: "et" },
  {
    code: 2231,
    label: "埃塞俄比亚",
    shortLabel: "ET",
    languageCode: "en",
    googleAdsOnly: true,
  },
  {
    code: 2242,
    label: "斐济",
    shortLabel: "FJ",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2246, label: "芬兰", shortLabel: "FI", languageCode: "fi" },
  { code: 2250, label: "法国", shortLabel: "FR", languageCode: "fr" },
  {
    code: 2268,
    label: "格鲁吉亚",
    shortLabel: "GE",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2276, label: "德国", shortLabel: "DE", languageCode: "de" },
  { code: 2288, label: "加纳", shortLabel: "GH", languageCode: "en" },
  { code: 2300, label: "希腊", shortLabel: "GR", languageCode: "el" },
  { code: 2320, label: "危地马拉", shortLabel: "GT", languageCode: "es" },
  {
    code: 2831,
    label: "根西岛",
    shortLabel: "GG",
    languageCode: "en",
    googleAdsOnly: true,
  },
  {
    code: 2328,
    label: "圭亚那",
    shortLabel: "GY",
    languageCode: "en",
    googleAdsOnly: true,
  },
  {
    code: 2332,
    label: "海地",
    shortLabel: "HT",
    languageCode: "fr",
    googleAdsOnly: true,
  },
  {
    code: 2340,
    label: "洪都拉斯",
    shortLabel: "HN",
    languageCode: "es",
    googleAdsOnly: true,
  },
  { code: 2344, label: "中国香港", shortLabel: "HK", languageCode: "zh-TW" },
  { code: 2348, label: "匈牙利", shortLabel: "HU", languageCode: "hu" },
  {
    code: 2352,
    label: "冰岛",
    shortLabel: "IS",
    languageCode: "is",
    googleAdsOnly: true,
  },
  { code: 2356, label: "印度", shortLabel: "IN", languageCode: "en" },
  { code: 2360, label: "印度尼西亚", shortLabel: "ID", languageCode: "id" },
  {
    code: 2368,
    label: "伊拉克",
    shortLabel: "IQ",
    languageCode: "ar",
    googleAdsOnly: true,
  },
  { code: 2372, label: "爱尔兰", shortLabel: "IE", languageCode: "en" },
  {
    code: 2833,
    label: "马恩岛",
    shortLabel: "IM",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2376, label: "以色列", shortLabel: "IL", languageCode: "he" },
  { code: 2380, label: "意大利", shortLabel: "IT", languageCode: "it" },
  {
    code: 2388,
    label: "牙买加",
    shortLabel: "JM",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2392, label: "日本", shortLabel: "JP", languageCode: "ja" },
  {
    code: 2832,
    label: "泽西岛",
    shortLabel: "JE",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2400, label: "约旦", shortLabel: "JO", languageCode: "ar" },
  { code: 2398, label: "哈萨克斯坦", shortLabel: "KZ", languageCode: "ru" },
  { code: 2404, label: "肯尼亚", shortLabel: "KE", languageCode: "en" },
  {
    code: 2414,
    label: "科威特",
    shortLabel: "KW",
    languageCode: "ar",
    googleAdsOnly: true,
  },
  {
    code: 2417,
    label: "吉尔吉斯斯坦",
    shortLabel: "KG",
    languageCode: "ru",
    googleAdsOnly: true,
  },
  {
    code: 2418,
    label: "老挝",
    shortLabel: "LA",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2428, label: "拉脱维亚", shortLabel: "LV", languageCode: "lv" },
  {
    code: 2422,
    label: "黎巴嫩",
    shortLabel: "LB",
    languageCode: "ar",
    googleAdsOnly: true,
  },
  {
    code: 2438,
    label: "列支敦士登",
    shortLabel: "LI",
    languageCode: "de",
    googleAdsOnly: true,
  },
  { code: 2440, label: "立陶宛", shortLabel: "LT", languageCode: "lt" },
  {
    code: 2442,
    label: "卢森堡",
    shortLabel: "LU",
    languageCode: "fr",
    googleAdsOnly: true,
  },
  {
    code: 2450,
    label: "马达加斯加",
    shortLabel: "MG",
    languageCode: "fr",
    googleAdsOnly: true,
  },
  {
    code: 2454,
    label: "马拉维",
    shortLabel: "MW",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2458, label: "马来西亚", shortLabel: "MY", languageCode: "en" },
  {
    code: 2462,
    label: "马尔代夫",
    shortLabel: "MV",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2470, label: "马耳他", shortLabel: "MT", languageCode: "en" },
  {
    code: 2480,
    label: "毛里求斯",
    shortLabel: "MU",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2484, label: "墨西哥", shortLabel: "MX", languageCode: "es" },
  { code: 2498, label: "摩尔多瓦", shortLabel: "MD", languageCode: "ro" },
  { code: 2492, label: "摩纳哥", shortLabel: "MC", languageCode: "fr" },
  {
    code: 2496,
    label: "蒙古",
    shortLabel: "MN",
    languageCode: "en",
    googleAdsOnly: true,
  },
  {
    code: 2499,
    label: "黑山",
    shortLabel: "ME",
    languageCode: "sr",
    googleAdsOnly: true,
  },
  { code: 2504, label: "摩洛哥", shortLabel: "MA", languageCode: "ar" },
  {
    code: 2508,
    label: "莫桑比克",
    shortLabel: "MZ",
    languageCode: "pt",
    googleAdsOnly: true,
  },
  { code: 2104, label: "缅甸", shortLabel: "MM", languageCode: "en" },
  {
    code: 2516,
    label: "纳米比亚",
    shortLabel: "NA",
    languageCode: "en",
    googleAdsOnly: true,
  },
  {
    code: 2524,
    label: "尼泊尔",
    shortLabel: "NP",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2528, label: "荷兰", shortLabel: "NL", languageCode: "nl" },
  { code: 2554, label: "新西兰", shortLabel: "NZ", languageCode: "en" },
  { code: 2558, label: "尼加拉瓜", shortLabel: "NI", languageCode: "es" },
  { code: 2566, label: "尼日利亚", shortLabel: "NG", languageCode: "en" },
  { code: 2807, label: "北马其顿", shortLabel: "MK", languageCode: "mk" },
  { code: 2578, label: "挪威", shortLabel: "NO", languageCode: "nb" },
  {
    code: 2512,
    label: "阿曼",
    shortLabel: "OM",
    languageCode: "ar",
    googleAdsOnly: true,
  },
  { code: 2586, label: "巴基斯坦", shortLabel: "PK", languageCode: "en" },
  {
    code: 2275,
    label: "巴勒斯坦",
    shortLabel: "PS",
    languageCode: "ar",
    googleAdsOnly: true,
  },
  { code: 2591, label: "巴拿马", shortLabel: "PA", languageCode: "es" },
  {
    code: 2598,
    label: "巴布亚新几内亚",
    shortLabel: "PG",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2600, label: "巴拉圭", shortLabel: "PY", languageCode: "es" },
  { code: 2604, label: "秘鲁", shortLabel: "PE", languageCode: "es" },
  { code: 2608, label: "菲律宾", shortLabel: "PH", languageCode: "en" },
  { code: 2616, label: "波兰", shortLabel: "PL", languageCode: "pl" },
  { code: 2620, label: "葡萄牙", shortLabel: "PT", languageCode: "pt" },
  {
    code: 2634,
    label: "卡塔尔",
    shortLabel: "QA",
    languageCode: "ar",
    googleAdsOnly: true,
  },
  { code: 2642, label: "罗马尼亚", shortLabel: "RO", languageCode: "ro" },
  {
    code: 2646,
    label: "卢旺达",
    shortLabel: "RW",
    languageCode: "en",
    googleAdsOnly: true,
  },
  {
    code: 2674,
    label: "圣马力诺",
    shortLabel: "SM",
    languageCode: "it",
    googleAdsOnly: true,
  },
  { code: 2682, label: "沙特阿拉伯", shortLabel: "SA", languageCode: "ar" },
  { code: 2686, label: "塞内加尔", shortLabel: "SN", languageCode: "fr" },
  { code: 2688, label: "塞尔维亚", shortLabel: "RS", languageCode: "sr" },
  { code: 2702, label: "新加坡", shortLabel: "SG", languageCode: "en" },
  { code: 2703, label: "斯洛伐克", shortLabel: "SK", languageCode: "sk" },
  { code: 2705, label: "斯洛文尼亚", shortLabel: "SI", languageCode: "sl" },
  { code: 2710, label: "南非", shortLabel: "ZA", languageCode: "en" },
  { code: 2410, label: "韩国", shortLabel: "KR", languageCode: "ko" },
  { code: 2724, label: "西班牙", shortLabel: "ES", languageCode: "es" },
  { code: 2144, label: "斯里兰卡", shortLabel: "LK", languageCode: "en" },
  {
    code: 2740,
    label: "苏里南",
    shortLabel: "SR",
    languageCode: "nl",
    googleAdsOnly: true,
  },
  { code: 2752, label: "瑞典", shortLabel: "SE", languageCode: "sv" },
  { code: 2756, label: "瑞士", shortLabel: "CH", languageCode: "de" },
  { code: 2158, label: "中国台湾", shortLabel: "TW", languageCode: "zh-TW" },
  {
    code: 2762,
    label: "塔吉克斯坦",
    shortLabel: "TJ",
    languageCode: "ru",
    googleAdsOnly: true,
  },
  {
    code: 2834,
    label: "坦桑尼亚",
    shortLabel: "TZ",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2764, label: "泰国", shortLabel: "TH", languageCode: "th" },
  {
    code: 2780,
    label: "特立尼达和多巴哥",
    shortLabel: "TT",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2788, label: "突尼斯", shortLabel: "TN", languageCode: "ar" },
  { code: 2792, label: "土耳其", shortLabel: "TR", languageCode: "tr" },
  {
    code: 2795,
    label: "土库曼斯坦",
    shortLabel: "TM",
    languageCode: "ru",
    googleAdsOnly: true,
  },
  {
    code: 2800,
    label: "乌干达",
    shortLabel: "UG",
    languageCode: "en",
    googleAdsOnly: true,
  },
  { code: 2804, label: "乌克兰", shortLabel: "UA", languageCode: "uk" },
  { code: 2784, label: "阿联酋", shortLabel: "AE", languageCode: "en" },
  { code: 2826, label: "英国", shortLabel: "UK", languageCode: "en" },
  { code: 2840, label: "美国", shortLabel: "US", languageCode: "en" },
  { code: 2858, label: "乌拉圭", shortLabel: "UY", languageCode: "es" },
  {
    code: 2860,
    label: "乌兹别克斯坦",
    shortLabel: "UZ",
    languageCode: "ru",
    googleAdsOnly: true,
  },
  { code: 2862, label: "委内瑞拉", shortLabel: "VE", languageCode: "es" },
  { code: 2704, label: "越南", shortLabel: "VN", languageCode: "vi" },
  {
    code: 2894,
    label: "赞比亚",
    shortLabel: "ZM",
    languageCode: "en",
    googleAdsOnly: true,
  },
  {
    code: 2716,
    label: "津巴布韦",
    shortLabel: "ZW",
    languageCode: "en",
    googleAdsOnly: true,
  },
];

/** Alphabetical by the localized label so the picker stays scannable. */
export const LOCATION_OPTIONS: readonly LocationOption[] =
  RAW_LOCATION_OPTIONS.toSorted((a, b) => a.label.localeCompare(b.label));

/**
 * Languages selectable for rank tracking, which runs against the DataForSEO
 * SERP (Google) API. This is the full set of language codes that API accepts;
 * source/refresh it from the live endpoint (auth required):
 *   GET https://api.dataforseo.com/v3/serp/google/languages
 * (Country list above comes from the sibling Labs endpoint cited at the top of
 * this file: /v3/dataforseo_labs/locations_and_languages.)
 *
 * `code` is the DataForSEO `language_code` (authoritative); `label` is its
 * `language_name`, lightly cleaned for display. Deviations from the raw
 * endpoint: the deprecated `iw` Hebrew alias and the redundant `no` are
 * dropped (Norway uses `nb`, which both SERP and Labs accept). Every country
 * default in LOCATION_OPTIONS must appear here so the picker can show it.
 *
 * This is the master list. Rank tracking (SERP) offers all of it for any
 * country; the Labs-backed project picker shows a per-country subset via
 * getLanguageOptions() below.
 */
export const SERP_LANGUAGE_OPTIONS = [
  { code: "af", label: "南非荷兰语" },
  { code: "ak", label: "阿坎语" },
  { code: "sq", label: "阿尔巴尼亚语" },
  { code: "am", label: "阿姆哈拉语" },
  { code: "ar", label: "阿拉伯语" },
  { code: "hy", label: "亚美尼亚语" },
  { code: "az", label: "阿塞拜疆语" },
  { code: "ban", label: "巴厘岛语" },
  { code: "eu", label: "巴斯克语" },
  { code: "be", label: "白俄罗斯语" },
  { code: "bn", label: "孟加拉语" },
  { code: "bs", label: "波斯尼亚语" },
  { code: "bg", label: "保加利亚语" },
  { code: "my", label: "缅甸语" },
  { code: "ca", label: "加泰罗尼亚语" },
  { code: "ceb", label: "宿务语" },
  { code: "ny", label: "契克瓦语" },
  { code: "zh-CN", label: "中文（简体）" },
  { code: "zh-TW", label: "中文（繁体）" },
  { code: "hr", label: "克罗地亚语" },
  { code: "cs", label: "捷克语" },
  { code: "da", label: "丹麦语" },
  { code: "nl", label: "荷兰语" },
  { code: "en", label: "英语" },
  { code: "et", label: "爱沙尼亚语" },
  { code: "ee", label: "埃维语" },
  { code: "fo", label: "法罗语" },
  { code: "fa", label: "波斯语" },
  { code: "fil", label: "菲律宾语" },
  { code: "fi", label: "芬兰语" },
  { code: "fr", label: "法语" },
  { code: "fy", label: "弗里西语" },
  { code: "gaa", label: "加语" },
  { code: "gl", label: "加利西亚语" },
  { code: "lg", label: "卢干达语" },
  { code: "ka", label: "格鲁吉亚语" },
  { code: "de", label: "德语" },
  { code: "el", label: "希腊语" },
  { code: "gu", label: "古吉拉特语" },
  { code: "ht", label: "海地克里奥尔语" },
  { code: "ha", label: "豪萨语" },
  { code: "he", label: "希伯来语" },
  { code: "hi", label: "印地语" },
  { code: "hu", label: "匈牙利语" },
  { code: "is", label: "冰岛语" },
  { code: "bem", label: "本巴语" },
  { code: "ig", label: "伊博语" },
  { code: "id", label: "印尼语" },
  { code: "ga", label: "爱尔兰语" },
  { code: "it", label: "意大利语" },
  { code: "ja", label: "日语" },
  { code: "kn", label: "卡纳达语" },
  { code: "kk", label: "哈萨克语" },
  { code: "km", label: "高棉语" },
  { code: "rw", label: "卢旺达语" },
  { code: "rn", label: "基隆迪语" },
  { code: "kg", label: "刚果语" },
  { code: "ko", label: "韩语" },
  { code: "mfe", label: "毛里求斯克里奥尔语" },
  { code: "crs", label: "塞舌尔克里奥尔语" },
  { code: "kri", label: "克里奥语" },
  { code: "ckb", label: "库尔德语" },
  { code: "ky", label: "吉尔吉斯语" },
  { code: "lo", label: "老挝语" },
  { code: "lv", label: "拉脱维亚语" },
  { code: "ln", label: "林加拉语" },
  { code: "lt", label: "立陶宛语" },
  { code: "ach", label: "卢奥语" },
  { code: "mk", label: "马其顿语" },
  { code: "mg", label: "马尔加什语" },
  { code: "ms", label: "马来语" },
  { code: "ml", label: "马拉雅拉姆语" },
  { code: "mt", label: "马耳他语" },
  { code: "mi", label: "毛利语" },
  { code: "mr", label: "马拉地语" },
  { code: "mn", label: "蒙古语" },
  { code: "ne", label: "尼泊尔语" },
  { code: "nso", label: "北索托语" },
  { code: "nb", label: "挪威语（书面）" },
  { code: "nyn", label: "尼安科勒语" },
  { code: "om", label: "奥罗米语" },
  { code: "ps", label: "普什图语" },
  { code: "pcm", label: "皮钦语" },
  { code: "pl", label: "波兰语" },
  { code: "pt", label: "葡萄牙语" },
  { code: "pt-BR", label: "葡萄牙语（巴西）" },
  { code: "pt-PT", label: "葡萄牙语（葡萄牙）" },
  { code: "pa", label: "旁遮普语" },
  { code: "qu", label: "克丘亚语" },
  { code: "ro", label: "罗马尼亚语" },
  { code: "rm", label: "罗曼什语" },
  { code: "ru", label: "俄语" },
  { code: "sr", label: "塞尔维亚语" },
  { code: "sr-Latn", label: "塞尔维亚语（拉丁字母）" },
  { code: "sr-ME", label: "塞尔维亚语（黑山）" },
  { code: "st", label: "塞索托语" },
  { code: "sn", label: "修纳语" },
  { code: "loz", label: "西洛齐语" },
  { code: "sd", label: "信德语" },
  { code: "si", label: "僧伽罗语" },
  { code: "sk", label: "斯洛伐克语" },
  { code: "sl", label: "斯洛文尼亚语" },
  { code: "so", label: "索马里语" },
  { code: "es", label: "西班牙语" },
  { code: "es-419", label: "西班牙语（拉美）" },
  { code: "sw", label: "斯瓦希里语" },
  { code: "sv", label: "瑞典语" },
  { code: "tl", label: "他加禄语" },
  { code: "tg", label: "塔吉克语" },
  { code: "ta", label: "泰米尔语" },
  { code: "te", label: "泰卢固语" },
  { code: "th", label: "泰语" },
  { code: "ti", label: "提格利尼亚语" },
  { code: "to", label: "汤加语" },
  { code: "lua", label: "茨瓦卢巴语" },
  { code: "tn", label: "茨瓦纳语" },
  { code: "tum", label: "通布卡语" },
  { code: "tr", label: "土耳其语" },
  { code: "tk", label: "土库曼语" },
  { code: "uk", label: "乌克兰语" },
  { code: "ur", label: "乌尔都语" },
  { code: "uz", label: "乌兹别克语" },
  { code: "vi", label: "越南语" },
  { code: "cy", label: "威尔士语" },
  { code: "wo", label: "沃洛夫语" },
  { code: "xh", label: "科萨语" },
  { code: "yo", label: "约鲁巴语" },
  { code: "zu", label: "祖鲁语" },
] as const;
/** Countries usable by DataForSEO Labs features (domain overview etc.). */
export const LABS_LOCATION_OPTIONS = LOCATION_OPTIONS.filter(
  (option) => !option.googleAdsOnly,
);

const LOCATION_CODES = new Set<number>(
  LOCATION_OPTIONS.map((option) => option.code),
);

const LABS_LOCATION_CODES = new Set<number>(
  LABS_LOCATION_OPTIONS.map((option) => option.code),
);

export const LOCATIONS: Record<number, string> = Object.fromEntries(
  LOCATION_OPTIONS.map((option) => [option.code, option.shortLabel]),
);

const LOCATION_LANGUAGE: Record<number, string> = Object.fromEntries(
  LOCATION_OPTIONS.map((option) => [option.code, option.languageCode]),
);

const SUPPORTED_LANGUAGE_CODES = new Set<string>(
  SERP_LANGUAGE_OPTIONS.map((language) => language.code),
);

export function getLanguageCode(locationCode: number): string {
  return LOCATION_LANGUAGE[locationCode] ?? "en";
}

/**
 * Resolves a request's market against the project's default. The pair is
 * resolved together: overriding only the location snaps the language to that
 * location's default language, because the project's language was chosen for
 * the project's own location and may not be valid — or sensible — for the
 * override (e.g. a Vietnam project querying Germany must not default to
 * Vietnamese).
 */
export function resolveMarket(
  args: { locationCode?: number; languageCode?: string },
  project: { locationCode: number; languageCode: string },
): { locationCode: number; languageCode: string } {
  const locationCode = args.locationCode ?? project.locationCode;
  const languageCode =
    args.languageCode ??
    (locationCode === project.locationCode
      ? project.languageCode
      : getLanguageCode(locationCode));
  return { locationCode, languageCode };
}

/**
 * Whether DataForSEO serves this language for this location. Only Labs
 * locations have authoritative per-location language lists; Google Ads
 * locations are left to the metering safety net.
 */
export function isLanguageServedForLocation(
  locationCode: number,
  languageCode: string,
): boolean {
  if (getKeywordDataProvider(locationCode) !== "labs") return true;
  return getLanguageOptions(locationCode).some(
    (option) => option.code === languageCode,
  );
}

/**
 * Resolves the market for a Labs-only tool. Same as resolveMarket, except a
 * project default Labs cannot serve is replaced by the United States: the
 * caller never chose that market, so rejecting the call would dead-end on a
 * value it can't see — and passing the pair through would spend credits on a
 * task DataForSEO rejects. An explicit location is left alone, so a caller that
 * names an unserved country still fails loudly on its own assert.
 */
export function resolveLabsMarket(
  args: { locationCode?: number; languageCode?: string },
  project: { locationCode: number; languageCode: string },
): { locationCode: number; languageCode: string } {
  const projectIsServed =
    getKeywordDataProvider(project.locationCode) === "labs" &&
    isLanguageServedForLocation(project.locationCode, project.languageCode);

  return resolveMarket(
    args,
    projectIsServed
      ? project
      : { locationCode: DEFAULT_LOCATION_CODE, languageCode: "en" },
  );
}

/**
 * Language codes DataForSEO accepts — the master SERP_LANGUAGE_OPTIONS list.
 * Callers (e.g. MCP tools) can pass an arbitrary `language_code`; an
 * unsupported one is otherwise rejected by DataForSEO as an opaque *charged*
 * "Invalid Field: 'language_code'." failure, so we validate against this set
 * first (cost 0).
 */
export function isSupportedLanguageCode(languageCode: string): boolean {
  return SUPPORTED_LANGUAGE_CODES.has(languageCode);
}

/**
 * Countries where DataForSEO offers more than one language, from the Labs
 * locations_and_languages endpoint (each country's default is included).
 * Every other country offers just its single default (see getLanguageOptions);
 * googleAdsOnly countries have no per-country language data, so they fall back
 * to the default too. Keep each list's codes present in SERP_LANGUAGE_OPTIONS.
 */
const MULTI_LANGUAGE_LOCATIONS: Record<number, readonly string[]> = {
  2012: ["ar", "fr"], // Algeria
  2056: ["de", "fr", "nl"], // Belgium
  2124: ["en", "fr"], // Canada
  2196: ["el", "en"], // Cyprus
  2300: ["el", "en"], // Greece
  2344: ["en", "zh-TW"], // Hong Kong
  2356: ["en", "hi"], // India
  2360: ["en", "id"], // Indonesia
  2376: ["ar", "he"], // Israel
  2458: ["en", "ms"], // Malaysia
  2504: ["ar", "fr"], // Morocco
  2586: ["en", "ur"], // Pakistan
  2608: ["en", "tl"], // Philippines
  2702: ["en", "zh-CN"], // Singapore
  2756: ["de", "fr", "it"], // Switzerland
  2784: ["ar", "en"], // United Arab Emirates
  2804: ["ru", "uk"], // Ukraine
  2818: ["ar", "en"], // Egypt
  2840: ["en", "es"], // United States
  2704: ["en", "vi"], // Vietnam
};

/**
 * Languages to offer for a location. Restricts the global SERP_LANGUAGE_OPTIONS
 * list to the languages DataForSEO supports for that country, so a picker
 * isn't a wall of irrelevant options.
 */
export function getLanguageOptions(
  locationCode: number,
): readonly (typeof SERP_LANGUAGE_OPTIONS)[number][] {
  const codes = new Set(
    MULTI_LANGUAGE_LOCATIONS[locationCode] ?? [getLanguageCode(locationCode)],
  );
  return SERP_LANGUAGE_OPTIONS.filter((language) => codes.has(language.code));
}

/**
 * The language to send to the keyword-data APIs (Labs / Google Ads) for a
 * market whose language was chosen for the SERP API. SERP serves any language
 * in any country — rank tracking relies on that — but the keyword-data APIs
 * only serve a country's own languages and reject anything else as an opaque
 * *charged* "Invalid Field: 'language_code'." task failure. Falls back to the
 * country's default language.
 */
export function resolveKeywordDataLanguage(
  locationCode: number,
  languageCode: string,
): string {
  return getLanguageOptions(locationCode).some(
    (option) => option.code === languageCode,
  )
    ? languageCode
    : getLanguageCode(locationCode);
}

export function isSupportedLocationCode(locationCode: number): boolean {
  return LOCATION_CODES.has(locationCode);
}

export function isLabsLocationCode(locationCode: number): boolean {
  return LABS_LOCATION_CODES.has(locationCode);
}

/**
 * Which DataForSEO API serves keyword data for this location. Unknown codes
 * fall back to Labs so behavior for arbitrary codes is unchanged (Labs
 * rejects unsupported locations with its own error).
 */
export function getKeywordDataProvider(
  locationCode: number,
): KeywordDataProvider {
  return LOCATION_CODES.has(locationCode) &&
    !LABS_LOCATION_CODES.has(locationCode)
    ? "google_ads"
    : "labs";
}
