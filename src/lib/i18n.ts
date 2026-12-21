/**
 * Çok dilli arayüz (Türkçe / İngilizce). Kaynak metinler Türkçedir ve anahtar olarak kullanılır:
 * t('Yol Tarifi') → İngilizcede src/i18n/en.ts'deki karşılığı, yoksa Türkçesi.
 * Değişkenler {ad} biçiminde: t("{n} sonuç", { n: 5 }).
 *
 * Dil sayfa açılışında bir kez belirlenir: Ayarlar'daki seçim (tn.lang), yoksa telefon/tarayıcı dili
 * (Türkçe değilse İngilizce). Dil değişince sayfa yeniden yüklenir; böylece modül düzeyindeki etiketler de çevrilir.
 * Node'da (testler) her zaman Türkçe.
 */
import en from '../i18n/en.ts';

export type Lang = 'tr' | 'en';
export type LangSetting = 'auto' | Lang;
const KEY = 'tn.lang';

export function langSetting(): LangSetting {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY) : null;
    return v === 'tr' || v === 'en' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

function resolveLang(): Lang {
  if (typeof window === 'undefined') return 'tr';
  // Arama motoru botları (Googlebot en-US ile işler): site Türkçe dizinlensin
  if (/bot|crawler|spider|Google-InspectionTool|Lighthouse|Chrome-Lighthouse/i.test(navigator.userAgent)) return 'tr';
  const s = langSetting();
  if (s !== 'auto') return s;
  const prefs = navigator.languages?.length ? navigator.languages : [navigator.language];
  return prefs.some((l) => /^tr\b/i.test(l ?? '')) || !prefs.length ? 'tr' : 'en';
}

export const lang: Lang = resolveLang();
/** Sayı ve tarih biçimi */
export const locale = lang === 'en' ? 'en-GB' : 'tr-TR';

/** Dil seçimini kaydeder ve sayfayı yeniden yükler */
export function setLangSetting(v: LangSetting) {
  try {
    if (v === 'auto') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, v);
  } catch {
    /* depolama kapalı: yalnızca bu açılış */
  }
  window.location.reload();
}

const DICT: Record<string, string> = lang === 'en' ? en : {};

/** Sunucudan sayı içeren Türkçe metinler (bekleme süresi vb.): kalıpla çevrilir */
const UNITS: Record<string, string> = { saniye: 'seconds', dakika: 'minutes', saat: 'hours' };
const PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Yeni kod için (\d+) saniye bekleyin\.$/, (m) => `Wait ${m[1]} seconds for a new code.`],
  [/^E-posta servisi şu an yoğun\. (\d+) saniye sonra tekrar deneyin\.$/, (m) => `The email service is busy. Try again in ${m[1]} seconds.`],
  [/^Kod hatalı\. Kalan deneme: (\d+)$/, (m) => `Wrong code. Attempts left: ${m[1]}`],
  [/^(.+?) ?Lütfen (\d+) (saniye|dakika|saat) sonra tekrar deneyin\.$/, (m) => `${t(m[1])} Please try again in ${m[2]} ${UNITS[m[3]]}.`.trim()],
];

export function t(tr: string, vars?: Record<string, string | number>): string {
  let s = DICT[tr];
  if (s === undefined && lang === 'en') {
    for (const [re, fn] of PATTERNS) {
      const m = tr.match(re);
      if (m) {
        s = fn(m);
        break;
      }
    }
  }
  s ??= tr;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

/** Sayı: Türkçede 14.775, İngilizcede 14,775 */
export const num = (n: number, opts?: Intl.NumberFormatOptions) => n.toLocaleString(locale, opts);
