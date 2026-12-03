/**
 * Katlanır bölüm: tek satırlık başlık, dokununca açılır. Son açık/kapalı hâli cihazda hatırlanır
 * (yerel depo; eşitlenmez, şemaya girmez). Depolama kapalıysa oturum boyunca bellekte.
 * Yalnızca varsayılandan farklı seçim saklanır: bölüm varsayılan hâliyle çizildiğinde
 * tarayıcının attığı toggle olayı bir şey yazmaz.
 */
import { esc } from "../domain/text";

const KEY = "halisaha.folds";
let saved: Record<string, boolean> | null = null;

function load(): Record<string, boolean> {
  if (saved) return saved;
  saved = {};
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || "{}");
    if (o && typeof o === "object" && !Array.isArray(o)) for (const k of Object.keys(o)) if (/^set-[a-z]+$/.test(k) && typeof o[k] === "boolean") saved[k] = o[k];
  } catch {
    /* depolama kapalı ya da bozuk kayıt */
  }
  return saved;
}

export function foldOpen(key: string, dflt: boolean): boolean {
  const s = load();
  return Object.prototype.hasOwnProperty.call(s, key) ? s[key] : dflt;
}

/** <details data-fold> açılıp kapanınca (main.ts): varsayılandan farklıysa saklanır, değilse silinir. */
export function rememberFold(key: string, open: boolean, dflt: boolean): void {
  if (!/^set-[a-z]+$/.test(key)) return;
  const s = load();
  if (open === dflt) delete s[key];
  else s[key] = open;
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* depolama kapalı: bu oturum boyunca bellekte */
  }
}

/**
 * Ayarlar'da seyrek kullanılan bölüm: kapalı başlar (open verilirse açık), başlık tek satır.
 * hid: başlığın kimliği (aria-labelledby); attrs: section'a eklenecek öznitelikler (ör. id).
 */
export function foldSection(o: { key: string; hid: string; title: string; body: string; attrs?: string; open?: boolean }): string {
  const k = "set-" + o.key;
  const dflt = !!o.open;
  return '<section class="section fold"' + (o.attrs || "") + ' aria-labelledby="' + o.hid + '"><details data-keep="' + k + '" data-fold="' + (dflt ? "1" : "0") + '"' + (foldOpen(k, dflt) ? " open" : "") + ">" +
    '<summary><h2 id="' + o.hid + '" class="inline">' + esc(o.title) + "</h2></summary>" + o.body + "</details></section>";
}
