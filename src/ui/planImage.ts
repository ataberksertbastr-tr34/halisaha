/**
 * Tenis kort sırası görseli (Kural 22.2): her tur bir blok — solda tur ve saat, sağda kortlardaki
 * eşleşmeler (bitmişse kazanan altınla, skor sağda) ve bekleyenler. Sığmayan turlar "+n tur"
 * diye özetlenir; tam liste WhatsApp mesajındadır. 1080×1080 kare PNG; ortak araçlar imgkit.ts'te.
 */
import { t } from "../i18n";
import type { PlanCard, PlanMatch, PlanRound } from "../domain/matchcards";
import { alpha, band, baseCanvas, CREAM, fit, font, fontsReady, footer, frame, GOLD, header, IMG, loadImage, M, toPng, up, venueLine, type Ctx } from "./imgkit";

const LEFT = 168;
const GAP = 12;
const MIN_LINE = 24;

function allText(card: PlanCard): string {
  return card.kicker + card.title + card.day + card.date + card.venue + card.foot + t("imgMoreRounds", { n: 0 }) +
    card.rounds.map((r) => r.head + r.time + r.rest + r.matches.map((x) => x.court + x.a + x.b + x.score).join("")).join("");
}

const linesOf = (r: PlanRound): number => Math.max(2, r.matches.length + (r.rest ? 1 : 0));

/** Gösterilecek tur sayısı ve satır yüksekliği: hepsi sığmazsa sondan kısalır, bir satır özete kalır. */
export function layoutRounds(rounds: PlanRound[], avail: number): { k: number; lineH: number } {
  for (let k = rounds.length; k >= 1; k--) {
    const more = k < rounds.length ? 1 : 0;
    const lines = rounds.slice(0, k).reduce((n, r) => n + linesOf(r), 0) + more;
    const lineH = (avail - GAP * (k - 1 + more)) / lines;
    if (lineH >= MIN_LINE) return { k, lineH: Math.min(50, lineH) };
  }
  return { k: 1, lineH: MIN_LINE };
}

/** "Ali & Berk – Cem & Doğa": kazanan altın, kaybeden soluk; sığmazsa iki taraf eşit kısalır. */
function matchLine(c: Ctx, x: PlanMatch, left: number, right: number, base: number, fs: number, courtW: number): void {
  let end = right;
  if (x.score) {
    font(c, 800, fs, true);
    c.fillStyle = GOLD;
    c.textAlign = "right";
    c.fillText(x.score, right, base);
    c.textAlign = "left";
    end = right - c.measureText(x.score).width - 18;
  }
  let at = left;
  if (x.court) {
    font(c, 700, fs * 0.8, true);
    c.fillStyle = alpha(GOLD, 0.85);
    c.fillText(up(x.court), at, base);
    at += courtW + 16;
  }
  font(c, 600, fs);
  const dash = " – ", dw = c.measureText(dash).width;
  const room = end - at;
  let a = x.a, b = x.b;
  if (c.measureText(a + dash + b).width > room) {
    a = fit(c, a, (room - dw) / 2);
    b = fit(c, b, (room - dw) / 2);
  }
  const ink = (k: "a" | "b") => (x.win === k ? GOLD : x.win ? alpha(CREAM, 0.6) : CREAM);
  c.fillStyle = ink("a");
  c.fillText(a, at, base);
  at += c.measureText(a).width;
  c.fillStyle = alpha(CREAM, 0.6);
  c.fillText(dash, at, base);
  at += dw;
  c.fillStyle = ink("b");
  c.fillText(b, at, base);
}

export async function drawPlan(card: PlanCard, crestSrc = "brand/crest.webp"): Promise<HTMLCanvasElement> {
  const [crest] = await Promise.all([loadImage(crestSrc), fontsReady(allText(card))]);
  const { cv, c } = baseCanvas();
  header(c, crest, card.kicker);
  const top = venueLine(c, card.venue, band(c, card.title, card.day, card.date, card.time)) + 8;
  const bottom = 978;
  const { k, lineH } = layoutRounds(card.rounds, bottom - top);
  const fs = Math.max(17, Math.min(34, lineH * 0.62));
  const x0 = M, x1 = M + LEFT, right = IMG - M;
  // Kort adları aynı genişlikte: isimler alt alta hizalı başlar
  font(c, 700, fs * 0.8, true);
  const courtW = Math.max(0, ...card.rounds.flatMap((r) => r.matches.map((x) => (x.court ? c.measureText(up(x.court)).width : 0))));
  let y = top;
  card.rounds.slice(0, k).forEach((r, i) => {
    if (i) {
      c.fillStyle = alpha(GOLD, 0.22);
      c.fillRect(x0, y + GAP / 2 - 1, right - x0, 1);
      y += GAP;
    }
    const base = (n: number) => y + n * lineH + lineH * 0.7;
    // Sol: tur ve saat
    c.fillStyle = GOLD;
    font(c, 800, fs * 1.05, true);
    c.fillText(up(r.head), x0, base(0));
    c.fillStyle = alpha(CREAM, 0.8);
    font(c, 700, fs * 0.9, true);
    c.fillText(r.time, x0, base(1));
    // Sağ: eşleşmeler ve bekleyenler
    r.matches.forEach((x, j) => matchLine(c, x, x1, right, base(j), fs, courtW));
    if (r.rest) {
      c.fillStyle = alpha(CREAM, 0.6);
      font(c, 500, fs * 0.85);
      c.fillText(fit(c, r.rest, right - x1), x1, base(r.matches.length));
    }
    y += linesOf(r) * lineH;
  });
  if (k < card.rounds.length) {
    c.fillStyle = alpha(CREAM, 0.7);
    font(c, 600, fs * 0.85);
    c.fillText(fit(c, t("imgMoreRounds", { n: card.rounds.length - k }), right - x0), x0, y + GAP + lineH * 0.7);
  }
  footer(c, card.foot);
  frame(c);
  return cv;
}

export async function planPng(card: PlanCard): Promise<Blob> {
  return toPng(await drawPlan(card));
}
