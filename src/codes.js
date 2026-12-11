// ISO 639-1 language codes and ISO 3166-1 alpha-2 region codes, the two lists
// hreflang values are built from. Source: CLDR via Babel 2.18.

export const LANGS = new Set(`aa ab ae af ak am an ar as av ay az ba be bg bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg sh si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu`.split(/\s+/));

export const REGIONS = new Set(`AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW`.split(/\s+/));

// Valid language codes that people type when they mean a country.
export const LOOKS_LIKE_COUNTRY = {
  ae: { lang: 'Avestan', meant: 'the UAE', fix: 'ar-AE or en-AE' },
  sa: { lang: 'Sanskrit', meant: 'Saudi Arabia', fix: 'ar-SA or en-SA' },
  kw: { lang: 'Cornish', meant: 'Kuwait', fix: 'ar-KW or en-KW' },
  om: { lang: 'Oromo', meant: 'Oman', fix: 'ar-OM or en-OM' },
  uk: { lang: 'Ukrainian', meant: 'the United Kingdom', fix: 'en-GB' },
};

// Region typos people make: country names and non-ISO abbreviations.
export const REGION_FIX = {
  UK: 'GB', UAE: 'AE', KSA: 'SA', EN: 'GB', EU: '(no region; Google does not accept EU)', GCC: '(no region; list each country)',
  MENA: '(no region; list each country)', LATAM: '(no region; list each country)',
};
export const DEPRECATED = { iw: 'he', in: 'id', ji: 'yi', jw: 'jv', mo: 'ro' };

export const LANG_NAMES = {
  ar: 'Arabic', en: 'English', fr: 'French', fa: 'Persian', ur: 'Urdu', he: 'Hebrew', hi: 'Hindi', ru: 'Russian',
  zh: 'Chinese', es: 'Spanish', de: 'German', tr: 'Turkish', ml: 'Malayalam', ta: 'Tamil', bn: 'Bengali', tl: 'Tagalog',
};

// Validate a hreflang or lang value. Returns { ok, lang, region, problem, fix }.
// hreflang: Google's rules (ISO 639-1, optional script and ISO 3166-1 region).
// loose (lang attributes): any well-formed BCP 47 tag passes, so variants such
// as "be-tarask" and private use like "x-klingon" are fine; only the usual
// mistakes are reported (underscores, words, UK/UAE/KSA regions).
export function checkLangTag(value, { hreflang = false, loose = false } = {}) {
  if (loose) return checkLoose(value);
  const raw = String(value ?? '').trim();
  if (!raw) return { ok: false, problem: 'empty value' };
  if (hreflang && raw.toLowerCase() === 'x-default') return { ok: true, lang: 'x-default' };
  if (raw.includes('_')) {
    const fixed = raw.replace(/_/g, '-');
    const again = checkLangTag(fixed, { hreflang });
    return { ok: false, lang: again.lang, region: again.region, problem: `"${raw}" uses an underscore`, fix: again.ok ? fixed : again.fix };
  }
  const parts = raw.split('-');
  const lang = parts[0].toLowerCase();
  if (DEPRECATED[lang]) return { ok: false, lang: DEPRECATED[lang], problem: `"${lang}" is a retired code`, fix: raw.replace(/^[a-z]+/i, DEPRECATED[lang]) };
  if (!/^[a-z]{2,3}$/.test(lang)) return { ok: false, problem: `"${parts[0]}" is not a language code`, fix: guessFix(raw) };
  if (lang.length === 2 && !LANGS.has(lang)) return { ok: false, problem: `"${lang}" is not an ISO 639-1 language code`, fix: guessFix(raw) };
  let rest = parts.slice(1);
  let script = '';
  if (rest[0] && /^[a-z]{4}$/i.test(rest[0])) { script = rest[0]; rest = rest.slice(1); }
  let region = '';
  if (rest[0]) {
    region = rest[0].toUpperCase();
    if (REGION_FIX[region]) return { ok: false, lang, region, problem: `"${rest[0]}" is not an ISO 3166-1 region code`, fix: REGION_FIX[region].startsWith('(') ? `${lang} ${REGION_FIX[region]}` : `${lang}-${REGION_FIX[region]}` };
    if (!/^[A-Z]{2}$/.test(region) && !/^\d{3}$/.test(region)) return { ok: false, lang, region, problem: `"${rest[0]}" is not a region code`, fix: lang };
    if (/^\d{3}$/.test(region) && hreflang) return { ok: false, lang, region, problem: `Google does not accept numeric regions like "${rest[0]}" in hreflang`, fix: lang };
    if (/^[A-Z]{2}$/.test(region) && !REGIONS.has(region)) return { ok: false, lang, region, problem: `"${rest[0]}" is not an ISO 3166-1 region code`, fix: lang };
    if (rest.length > 1 && hreflang) return { ok: false, lang, region, problem: 'too many parts for hreflang (language-Script-REGION at most)', fix: `${lang}${script ? `-${script}` : ''}-${region}` };
  }
  return { ok: true, lang, region, script };
}

function guessFix(raw) {
  const r = raw.toUpperCase();
  if (/^(UAE|AE)$/.test(r)) return 'ar-AE or en-AE';
  if (/^(KSA|SA)$/.test(r)) return 'ar-SA';
  if (/^(UK|GB)$/.test(r)) return 'en-GB';
  if (/^(ARABIC|ARA)$/.test(r)) return 'ar';
  if (/^(ENGLISH|ENG)$/.test(r)) return 'en';
  return '';
}

function checkLoose(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return { ok: true };
  if (raw.includes('_')) return { ok: false, problem: `"${raw}" uses an underscore`, fix: raw.replace(/_/g, '-') };
  const parts = raw.split('-');
  const lang = parts[0].toLowerCase();
  if (/^(x|i)$/.test(lang)) return { ok: true }; // private use, grandfathered tags
  if (!/^[a-z]{2,3}$/.test(lang)) return { ok: false, problem: `"${parts[0]}" is not a language code`, fix: guessFix(raw) };
  for (const p of parts.slice(1)) {
    if (p.length === 1) break; // extension (-u-, -t-) or private use (-x-): anything goes after it
    const up = p.toUpperCase();
    if (REGION_FIX[up]) return { ok: false, lang, problem: `"${p}" is not a region code`, fix: REGION_FIX[up].startsWith('(') ? lang : `${lang}-${REGION_FIX[up]}` };
    if (/^[a-z]{2}$/i.test(p) && !REGIONS.has(up)) return { ok: false, lang, problem: `"${p}" is not a region code`, fix: lang };
    if (!/^([a-z]{2,4}|\d{3}|[a-z0-9]{5,8}|\d[a-z0-9]{3}|[a-z0-9])$/i.test(p)) return { ok: false, lang, problem: `"${raw}" is not a valid language tag`, fix: lang };
  }
  return { ok: true, lang };
}
