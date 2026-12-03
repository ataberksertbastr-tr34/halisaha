/** Mesaj şablonları: Ayarlar bölümü, düzenleme sayfası ve canlı önizleme. */
import { lang, money, t, type MsgKey } from "../../i18n";
import { store, today, ui } from "../../app/store";
import type { Match, TemplateKey } from "../../domain/types";
import { esc } from "../../domain/text";
import { currentMatch, lineup, openMatches } from "../../domain/lineup";
import { isFootball } from "../../domain/kinds";
import { makeMatch } from "../../domain/schedule";
import { DEFAULT_TEMPLATES, PLACEHOLDERS, render, TEMPLATE_KEYS, templateOf } from "../../domain/templates";
import { ddmm } from "../../domain/dates";
import { guestPayText, ibanLine, matchVars, msgBrief, msgCancel, msgCars, msgInvite, msgPay, msgResult, msgSquad, msgTeams, personalPayText, promotedText } from "../../domain/messages";
import { showModal } from "../modal";
import { sheetHead } from "../sheets";
import { IC } from "../icons";
import { foldSection } from "../fold";

export const TPL_NAMES: Record<TemplateKey, MsgKey> = {
  invite: "tplInvite", squad: "tplSquad", teams: "tplTeams", brief: "tplBrief", pay: "tplPay", personalPay: "tplPersonalPay", promoted: "tplPromoted",
  cars: "tplCars", cancel: "tplCancel", result: "tplResult", guestPay: "tplGuestPay", statement: "tplStatement",
};

/** Mesaj başlığı + metni (paylaşım ve önizleme için). */
export function buildMessage(k: string, m: Match): { title: string; text: string } {
  const S = store.s;
  switch (k) {
    case "teams":
      return { title: t("shareTeams"), text: msgTeams(S, m) };
    case "pay":
      return { title: t("payReminder"), text: msgPay(S, m, today()) };
    case "squad":
      return { title: t("tplSquad"), text: msgSquad(S, m) };
    case "brief":
      return { title: t("tplBrief"), text: msgBrief(S, m) };
    case "cars":
      return { title: t("tplCars"), text: msgCars(S, m) };
    case "cancel":
      return { title: t("tplCancel"), text: msgCancel(S, m) };
    case "result":
      return { title: t("tplResult"), text: msgResult(S, m) };
    default:
      return { title: t("inviteMsg"), text: msgInvite(S, m) };
  }
}

export function templatesSection(): string {
  const custom = store.s.settings.templates;
  let h = '<p class="small muted">' + esc(t("templatesHint")) + '</p><div class="flist">';
  TEMPLATE_KEYS.forEach((k) => {
    h += '<div class="frow"><div class="pname"><strong>' + esc(t(TPL_NAMES[k])) + (custom[k] ? ' <span class="tag fix">' + esc(t("custom")) + "</span>" : "") + "</strong></div>" +
      '<button type="button" class="btn xs" data-a="tplEdit" data-k="' + k + '">' + esc(t("edit")) + "</button></div>";
  });
  return foldSection({ key: "tpl", hid: "h-tpl", title: t("templates"), body: h + "</div>" });
}

/** Önizleme için halı saha maçı: seçili maç halı sahaysa o, değilse sıradaki halı saha maçı. */
function previewMatch(): Match {
  const S = store.s;
  const c = currentMatch(S, ui.matchId, today());
  if (c && isFootball(c)) return c;
  return openMatches(S).find(isFootball) || makeMatch(S, today());
}

/** Sonuç önizlemesi: son oynanan halı saha maçı; yoksa örnek skorla sıradaki maç. */
function resultPreviewMatch(): Match {
  const S = store.s;
  const last = S.matches.filter((m) => m.status === "played" && isFootball(m) && m.score).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))[0];
  if (last) return last;
  const m = previewMatch();
  const first = lineup(S, m).playing[0];
  return { ...m, score: { a: 5, b: 3 }, mvp: first || "", goals: first ? { [first]: 2 } : {} };
}

/** Şablon metnini örnek veriyle doldurur. */
export function previewOf(k: TemplateKey, tplText: string): string {
  const S = store.s;
  const m = k === "result" ? resultPreviewMatch() : previewMatch();
  const saved = S.settings.templates[k];
  S.settings.templates[k] = tplText;
  try {
    if (k === "personalPay") return personalPayText(S, t("sampleName"), 215);
    if (k === "guestPay") return guestPayText(S, t("sampleName"), t("sampleGuest"), 300);
    if (k === "statement") {
      return render(tplText, {
        ad: t("sampleName"), tarih: ddmm(today()) + "." + today().slice(0, 4), toplam: money(365), iban: ibanLine(S),
        dokum: "• " + t("chargeRow", { d: t("sampleDay1") }) + ": " + money(215) + " – " + t("stUnpaid") + "\n• " + t("chargeRow", { d: t("sampleDay2") }) + ": " + money(215) + " – " + t("stPartial", { p: money(65), a: money(150) }),
        odemeler: t("sampleDay0") + " " + money(65),
      });
    }
    if (k === "promoted") {
      const id = lineup(S, m).playing[0];
      return id ? promotedText(S, m, id) : render(tplText, { ...matchVars(S, m), ad: t("sampleName") });
    }
    return buildMessage(k, m).text;
  } finally {
    if (saved === undefined) delete S.settings.templates[k];
    else S.settings.templates[k] = saved;
  }
}

export function openTemplateSheet(k: TemplateKey): void {
  const text = templateOf(store.s.settings.templates, k, lang());
  showModal(sheetHead(t(TPL_NAMES[k])) +
    '<textarea id="tpl-text" data-k="' + k + '" aria-label="' + esc(t(TPL_NAMES[k])) + '" spellcheck="false">' + esc(text) + "</textarea>" +
    (k === "invite" ? '<div class="row nowrap mt-s"><button type="button" class="btn sm" data-a="tplPreset" data-k="invite">' + IC.edit + esc(t("tplPresetList")) + '</button></div><p class="small muted mt-s m0">' + esc(t("tplPresetHint")) + "</p>" : "") +
    '<p class="small muted mt-s">' + esc(t("placeholders")) + " " + esc(t("tplUpperHint")) + '</p><div class="phchips mono">' +
    PLACEHOLDERS[k].map((p) => '<button type="button" class="fchip" data-a="tplIns" data-v="' + p + '">{' + p + "}</button>").join("") + "</div>" +
    "<h3>" + esc(t("preview")) + '</h3><pre class="preview" id="tpl-preview">' + esc(previewOf(k, text)) + "</pre>" +
    '<div class="row mt"><button type="button" class="btn primary grow" data-a="tplSave" data-k="' + k + '">' + esc(t("save")) + "</button>" +
    '<button type="button" class="btn grow" data-a="tplReset" data-k="' + k + '"' + (store.s.settings.templates[k] ? "" : " disabled") + ">" + esc(t("resetDefault")) + "</button></div>");
}

export function updateTemplatePreview(): void {
  const ta = document.getElementById("tpl-text") as HTMLTextAreaElement | null;
  const out = document.getElementById("tpl-preview");
  if (ta && out) out.textContent = previewOf(ta.dataset.k as TemplateKey, ta.value);
}

/**
 * Mesajı paylaşmadan önce görmek/düzeltmek için. k ve mid verilirse paylaşılınca ya da
 * kopyalanınca o etkinlikte "gönderildi" diye işaretlenir (iş listesi).
 */
export function openShareSheet(title: string, text: string, k = "", mid = ""): void {
  const ref = k && mid ? ' data-k="' + esc(k) + '" data-id="' + esc(mid) + '"' : "";
  showModal(sheetHead(title) +
    '<textarea id="mtext" aria-label="' + esc(title) + '">' + esc(text) + "</textarea>" +
    '<div class="row mt"><button type="button" class="btn primary grow" data-a="shareSheet"' + ref + ">" + IC.share + esc(t("share")) + "</button>" +
    '<button type="button" class="btn grow" data-a="copy"' + ref + ">" + IC.copy + esc(t("copy")) + "</button></div>");
}

export function isDefaultTemplate(k: TemplateKey, text: string): boolean {
  return text.trim() === DEFAULT_TEMPLATES[lang()][k].trim() || !text.trim();
}
