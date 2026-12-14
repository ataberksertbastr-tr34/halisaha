/** Ayarlar sekmesi: maç ve ödeme, eşitleme, sahalar, genel ayarlar; seyrek kullanılanlar katlanır. */
import { DAYS, money, t } from "../../i18n";
import { store } from "../../app/store";
import { esc, trSort } from "../../domain/text";
import { mapsUrl } from "../../domain/fields";
import { fieldOptions, subHeader } from "../components";
import { isIOS, isStandalone, pwa } from "../../pwa/register";
import { IC } from "../icons";
import { foldSection } from "../fold";
import { backupSection } from "./backup";
import { syncSection } from "./sync";
import { templatesSection } from "./templates";
import { remindersSection } from "./reminders";
import { pubSection } from "./pubpage";
import { BIB_COLORS, teamColor, teamName } from "../../domain/teamstyle";
import { L } from "../../domain/kinds";
import type { Side } from "../../domain/types";
import { hapticsOn, hapticsSupported } from "../motion";

/**
 * Üstte en sık değişenler (maç günleri, format, ücret, IBAN) açık; seyrek kullanılanlar (oyuncu
 * sayfası, takım kurma, takım adları ve renkleri, mesaj şablonları, yedekleme, uygulama) tek
 * satırlık kapalı bölümler, son açık/kapalı hâli cihazda hatırlanır (ui/fold.ts).
 */
export function viewSettings(): string {
  const S = store.s;
  const s = S.settings;
  let h = subHeader(t("tabSettings"), "more") + matchPaySection() + syncSection() + '<section class="section" aria-labelledby="h-fields"><h2 id="h-fields">' + esc(t("fields")) + "</h2>";
  if (!S.fields.length) h += '<p class="muted small">' + esc(t("noFields")) + "</p>";
  else {
    h += '<div class="flist">';
    S.fields.slice().sort(trSort).forEach((f) => {
      const map = mapsUrl(f);
      h += '<div class="frow"><div class="pname"><strong>' + esc(f.name) + (f.id === s.defaultFieldId ? ' <span class="tag">' + esc(t("defaultField")) + "</span>" : "") + '</strong><span class="meta">' + esc([f.address, Number(f.price) ? money(f.price) : ""].filter(Boolean).join(", ") || t("locNone")) + "</span></div>" +
        (map ? '<a class="btn xs" href="' + esc(map) + '" target="_blank" rel="noopener">' + esc(t("openMap")) + "</a>" : "") + '<button type="button" class="btn xs" data-a="editField" data-id="' + esc(f.id) + '">' + esc(t("edit")) + "</button></div>";
    });
    h += "</div>";
  }
  h += '<button type="button" class="btn mt" data-a="newField">+ ' + esc(t("addField")) + "</button></section>";

  // Genel: kurallara bağlı anahtarlar, rezervasyon hatırlatması, karar bekleyenler eşikleri
  const tgl = (k: "gkFree" | "round" | "autoSchedule", label: string) => '<button type="button" class="toggle' + (s[k] ? " on" : "") + '" data-a="tglSet" data-k="' + k + '" aria-pressed="' + s[k] + '">' + esc(label) + "</button>";
  const tgr = (k: "debtBlock" | "noShowPenalty", label: string) => '<button type="button" class="toggle' + (s[k] ? " on" : "") + '" data-a="tglSet" data-k="' + k + '" aria-pressed="' + s[k] + '">' + esc(label) + "</button>";
  h += '<section class="section" aria-labelledby="h-gen"><h2 id="h-gen">' + esc(t("settingsTitle")) + "</h2>";
  h += '<div class="toggles">' + tgl("autoSchedule", t("autoSchedule")) + tgl("gkFree", t("gkFree")) + tgl("round", t("round")) + tgr("noShowPenalty", t("noShowPenalty")) + tgr("debtBlock", t("debtBlock")) + "</div>";
  h += '<label class="fld mt">' + esc(t("reserveDays")) + '<select data-f="reserveDays">' + [0, 1, 2, 3, 4, 5, 7].map((n) => '<option value="' + n + '"' + (s.reserveDays === n ? " selected" : "") + ">" + esc(n ? t("reserveDaysN", { n }) : t("reserveOff")) + "</option>").join("") + "</select></label>";
  // Karar bekleyenler (Kural 1.6, 2.4, 9.3): yönetmelikte sayı yok, eşiği organizatör belirler
  const lim = (k: "lateLimit" | "noShowLimit", opts: number[], label: "lateLimitN" | "noShowLimitN") =>
    '<label class="fld">' + esc(t(k)) + '<select data-f="s.' + k + '">' + opts.map((n) => '<option value="' + n + '"' + (s[k] === n ? " selected" : "") + ">" + esc(n ? t(label, { n }) : t("limitOff")) + "</option>").join("") + "</select></label>";
  h += '<div class="grid2 stack mt">' + lim("lateLimit", [0, 2, 3, 4, 5, 6], "lateLimitN") + lim("noShowLimit", [0, 2, 3, 4], "noShowLimitN") + "</div>" +
    '<p class="small muted tight mt-s">' + esc(t("limitHint")) + "</p></section>";
  h += remindersSection();
  // Seyrek kullanılanlar: kapalı başlar
  h += pubSection();
  const tg = (k: "avoidRepeat" | "perf", label: string) => '<button type="button" class="toggle' + (s[k] ? " on" : "") + '" data-a="tglSet" data-k="' + k + '" aria-pressed="' + s[k] + '">' + esc(label) + "</button>";
  h += foldSection({ key: "tb", hid: "h-tb", title: t("teamOptions"), body: '<div class="toggles">' + tg("avoidRepeat", t("avoidRepeat")) + tg("perf", t("perfOn")) + "</div>" });
  h += teamLooksSection();
  h += templatesSection();
  h += backupSection();
  h += appSection();
  return h;
}

/** Maç ve ödeme: haftalık maç günleri, format, varsayılan saha, ücret, IBAN (en sık değişenler). */
function matchPaySection(): string {
  const s = store.s.settings;
  const dayOpts = (sel: number | "") => '<option value="">—</option>' + DAYS[s.lang].map((d, i) => '<option value="' + i + '"' + (String(sel) === String(i) ? " selected" : "") + ">" + esc(d) + "</option>").join("");
  let h = '<section class="section" aria-labelledby="h-mp"><h2 id="h-mp">' + esc(t("matchPay")) + "</h2><h3>" + esc(t("slots")) + "</h3>";
  [0, 1].forEach((i) => {
    const sl = s.slots[i] || { d: "", t: "21:00" };
    h += '<div class="grid2 mb"><label class="fld">' + esc(t("slot")) + " " + (i + 1) + '<select data-f="slot.' + i + '.d">' + dayOpts(sl.d) + "</select></label>" +
      '<label class="fld">' + esc(t("time")) + '<input type="time" data-f="slot.' + i + '.t" value="' + esc(sl.t) + '"></label></div>';
  });
  const fmtOpts = [4, 5, 6, 7, 8, 9, 10].map((n) => '<option value="' + n + '"' + (s.format === n ? " selected" : "") + ">" + n + "+1</option>").join("");
  h += '<div class="grid2 stack">' +
    '<label class="fld">' + esc(t("format")) + '<select data-f="s.format">' + fmtOpts + "</select></label>" +
    '<label class="fld">' + esc(t("defaultField")) + '<select data-f="s.defaultFieldId">' + fieldOptions(s.defaultFieldId) + "</select></label>" +
    '<label class="fld">' + esc(t("defaultPrice")) + '<input type="number" min="0" inputmode="decimal" data-f="s.price" value="' + esc(s.price) + '"></label>' +
    '<label class="fld">' + esc(t("fixedShare")) + '<input type="number" min="0" inputmode="decimal" data-f="s.fixedShare" value="' + esc(s.fixedShare || "") + '" placeholder="' + esc(t("fixedSharePh")) + '"></label>' +
    '<label class="fld">' + esc(t("iban")) + '<input type="text" data-f="s.iban" value="' + esc(s.iban) + '" placeholder="TR00 0000 0000 0000 0000 0000 00" autocomplete="off"></label>' +
    '<label class="fld">' + esc(t("ibanName")) + '<input type="text" data-f="s.ibanName" value="' + esc(s.ibanName) + '" autocomplete="off"></label>' +
    '</div><p class="small muted tight mt-s">' + esc(t("fixedShareHint")) + "</p></section>";
  return h;
}

/** Takım adları ve yelek renkleri (Kural 3.3). */
function teamLooksSection(): string {
  const S = store.s;
  const row = (side: Side) => {
    const ts = side === "a" ? S.settings.teamA : S.settings.teamB;
    const col = teamColor(S, side);
    return '<div class="teamlook"><span class="bibdot" style="background:' + esc(col) + '" aria-hidden="true"></span><div class="grid2 grow">' +
      '<label class="fld">' + esc(t(side === "a" ? "teamNameA" : "teamNameB")) + '<input type="text" maxlength="24" data-f="team.' + side + '.name" value="' + esc(ts.name) + '" placeholder="' + esc(teamName({ ...S, settings: { ...S.settings, teamA: { ...S.settings.teamA, name: "" }, teamB: { ...S.settings.teamB, name: "" } } }, side)) + '" autocomplete="off"></label>' +
      '<label class="fld">' + esc(t("teamColor")) + '<select data-f="team.' + side + '.color">' + BIB_COLORS.map((b) => '<option value="' + b.hex + '"' + (b.hex === col ? " selected" : "") + ">" + b.emoji + " " + esc(L(b)) + "</option>").join("") + "</select></label></div></div>";
  };
  return foldSection({ key: "looks", hid: "h-looks", title: t("teamLooks"), body: '<p class="small muted tight">' + esc(t("teamNameHint")) + "</p>" + row("a") + row("b") });
}

/** Uygulama: dil, tema, ana ekrana ekleme ve sürüm. */
function appSection(): string {
  const s = store.s.settings;
  let body = '<div class="grid2 stack mb">' +
    '<label class="fld">' + esc(t("language")) + '<select data-f="s.lang"><option value="tr"' + (s.lang === "tr" ? " selected" : "") + ' lang="tr">Türkçe</option><option value="en"' + (s.lang === "en" ? " selected" : "") + ' lang="en">English</option></select></label>' +
    '<label class="fld">' + esc(t("theme")) + '<select data-f="s.theme">' + (["system", "light", "dark"] as const).map((v) => '<option value="' + v + '"' + (s.theme === v ? " selected" : "") + ">" + esc(t(v === "system" ? "themeSystem" : v === "light" ? "themeLight" : "themeDark")) + "</option>").join("") + "</select></label></div>";
  // Titreşim cihaz tercihidir (eşitlenmez): yalnızca titreşim verebilen cihazda
  if (hapticsSupported()) body += '<div class="toggles mb"><button type="button" class="toggle' + (hapticsOn() ? " on" : "") + '" data-a="haptics" aria-pressed="' + hapticsOn() + '">' + esc(t("haptics")) + "</button></div>";
  if (isStandalone()) body += '<p class="muted m0">' + esc(t("installedOk")) + "</p>";
  else if (pwa.canInstall()) body += '<p class="muted">' + esc(t("installHint")) + '</p><button type="button" class="btn primary" data-a="install">' + IC.install + esc(t("installApp")) + "</button>";
  else if (isIOS()) body += '<p class="muted">' + esc(t("installHint")) + '</p><p class="m0">' + esc(t("iosInstall")) + "</p>";
  else body += '<p class="muted m0">' + esc(t("installHint")) + "</p>";
  return foldSection({ key: "app", hid: "h-app", title: t("appSection"), body: body + '<p class="small muted mt">' + esc(t("version")) + " " + esc(__APP_VERSION__) + "</p>" });
}
