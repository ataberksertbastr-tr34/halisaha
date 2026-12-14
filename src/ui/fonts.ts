/**
 * Yazı tipleri hazır mı? Uygulama ilk ekranı Barlow yüklenince çizer; yoksa yazı bir an yedek
 * fontla görünür, sonra Barlow'a atlar ve satırlar kayar. Beş kalınlık (fonts.css) ve her birinin
 * Türkçe harf dosyası (latin-ext: Ğ ğ İ Ş ş ₺) birlikte istenir; HTML'deki ön yüklemeler
 * (scripts/vite-plugin-sw.ts) böylece boşa gitmez. Ağ yavaşsa en fazla maxMs beklenir.
 */
const FACES = ["400 16px Barlow", "600 16px Barlow", "700 16px Barlow", '700 16px "Barlow Condensed"', '800 16px "Barlow Condensed"'];
const SAMPLE = "Aa1 ĞğİıŞş₺";

export function fontsReady(maxMs = 500): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return Promise.resolve();
  const all = Promise.all(FACES.map((f) => document.fonts.load(f, SAMPLE).catch(() => []))).then(() => undefined);
  return Promise.race([all, new Promise<void>((r) => window.setTimeout(r, maxMs))]);
}
