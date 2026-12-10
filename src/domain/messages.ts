/**
 * WhatsApp mesajları: davet, kadro, takımlar, ödeme hatırlatması, kişiye özel
 * hatırlatma, brifing (etkinlik kuralları), araç paylaşımı ve iptal duyurusu.
 * Hepsi düzenlenebilir şablonlardan üretilir; etkinlik türüne göre başlık,
 * ikon ve ilgili kural numaraları değişir.
 */
import { DAYS, DAYS_SHORT, lang, money, MONTHS, t, type MsgKey } from "../i18n";
import type { ExpenseCat, Match, State, TemplateKey } from "./types";
import { POSITIONS } from "./types";
import { render, templateOf } from "./templates";
import { ddmm, matchStart, monthKey, parseISO, weekday } from "./dates";
import { MATCH_MINUTES } from "./calendar";
import { fieldOf, mapsUrl } from "./fields";
import { capOf, cleanTeams, getP, isGK, lineup } from "./lineup";
import { billOf, estShare } from "./money";
import { accounts, monthSummary, statement, type Liability, type Statement } from "./ledger";
import { phoneDigits } from "./text";
import { agreeLabel, agreeValue, eventMinutes, eventTitle, isCup, isFootball, kindOf, L } from "./kinds";
import { lockAt, lockHours } from "./roster";
import { teamEmoji, teamName } from "./teamstyle";
import { balanceOf, type SideBalance } from "./teams";
import { occupants, perHead, unassigned } from "./cars";
import { scoreLine } from "./scoring";
import { tennisRows, tennisTally } from "./stats";
import { champion, resolveBracket } from "./bracket";

export function dayName(date: string): string {
  return DAYS[lang()][weekday(date)];
}

/** Günün kısaltması: "Pzt", "Cmt" (Pazar "Paz", Cuma "Cum"). */
export function dayShort(date: string): string {
  return DAYS_SHORT[lang()][weekday(date)];
}

function nameOf(s: State, m: Match, id: string): string {
  return getP(s, m, id)?.name ?? "";
}

export function ibanLine(s: State): string {
  return s.settings.iban ? "IBAN: " + s.settings.iban + (s.settings.ibanName ? " (" + s.settings.ibanName + ")" : "") : "";
}

const p2 = (n: number) => String(n).padStart(2, "0");

/** Kesinleşme cümlesi (Kural 1.4–1.5, 15.3); kesinleşme yoksa boş. */
function lockPhrase(m: Match): string {
  if (isFootball(m)) return t("lockSentenceMatch");
  const at = lockAt(m);
  if (!at) return "";
  const iso = at.getFullYear() + "-" + p2(at.getMonth() + 1) + "-" + p2(at.getDate());
  return t("lockSentenceEvent", { h: lockHours(m), d: dayShort(iso) + " " + ddmm(iso) + " " + p2(at.getHours()) + ":" + p2(at.getMinutes()) });
}

/** Ön anlaşmaların özeti (madde işaretli). */
export function agreementLines(m: Match): string {
  const k = kindOf(m);
  return k.agree.map((a) => {
    const v = agreeValue(m, a.key);
    if (a.key === "dessert") return "";
    return "• " + L(a) + ": " + (v ? agreeLabel(a, v) : t("notAgreed")) + " (" + a.rule + ")";
  }).filter(Boolean).join("\n");
}

/** Tenis kort satırı (Kural 22.1): kort sayısı ve kort saati ("1 kort · 19:00–21:00"); diğer türlerde boş. */
function courtLine(m: Match, end: string): string {
  if (m.kind !== "tennis") return "";
  const a = kindOf(m).agree.find((x) => x.key === "courts");
  return t("courtLine", { c: a ? agreeLabel(a, agreeValue(m, "courts")) : "", s: m.time, e: end });
}

/** Maçla ilgili ortak yer tutucular. */
export function matchVars(s: State, m: Match): Record<string, string> {
  const f = fieldOf(s, m);
  const { playing, wait } = lineup(s, m);
  const maybe = Object.keys(m.att).filter((id) => m.att[id] === "maybe" && getP(s, m, id));
  const fb = isFootball(m);
  const label = (id: string) => nameOf(s, m, id) + (fb && isGK(getP(s, m, id)) ? " 🧤" : "");
  const cap = capOf(s, m);
  const k = kindOf(m);
  const end = new Date(matchStart(m.date, m.time).getTime() + (fb ? MATCH_MINUTES : eventMinutes(m)) * 60 * 1000);
  const bitis = String(end.getHours()).padStart(2, "0") + ":" + String(end.getMinutes()).padStart(2, "0");
  return {
    gun: dayName(m.date),
    tarih: ddmm(m.date),
    tamtarih: ddmm(m.date) + "." + m.date.slice(0, 4),
    saat: m.time,
    bitis,
    saha: f ? f.name + (f.address ? ", " + f.address : "") : "",
    harita: mapsUrl(f),
    format: fb ? (m.format || s.settings.format) + "+1" : "",
    sayi: String(playing.length),
    kontenjan: cap ? String(cap) : "",
    kisi: fb ? (m.format || s.settings.format) + "+1 (" + playing.length + "/" + cap + ")" : cap ? playing.length + "/" + cap : t("peopleN", { n: playing.length }),
    pay: money(estShare(s, m)),
    iban: ibanLine(s),
    kadro: playing.map((id, i) => i + 1 + ". " + label(id)).join("\n"),
    yedek: wait.map((id) => nameOf(s, m, id)).join(", "),
    belki: maybe.map((id) => nameOf(s, m, id)).join(", "),
    baslik: fb && !m.title ? L(k.name) : eventTitle(m),
    ikon: k.emoji,
    kesinlesme: lockPhrase(m),
    kuralgec: fb ? "1.5" : "15.3",
    iyi: fb ? t("goodGame") : t("goodEvent"),
    takima: teamName(s, "a"),
    takimb: teamName(s, "b"),
    renka: teamEmoji(s, "a"),
    renkb: teamEmoji(s, "b"),
    not: m.note || "",
    anlasmalar: agreementLines(m),
    kort: courtLine(m, bitis),
    ucret: fb ? t("feeField") : t("feeEvent", { e: fb && !m.title ? L(k.name) : eventTitle(m) }),
  };
}

function tpl(s: State, key: TemplateKey, m?: Match): string {
  return templateOf(s.settings.templates, key, lang(), !m || isFootball(m));
}

/**
 * Davetteki numaralı liste: kontenjan kadar satır, boş yerler numarasıyla. {liste} "1. İsim",
 * {tireliliste} "1-İsim" (WhatsApp'ta elle tutulan liste biçimi; geri yapıştırınca aynen okunur).
 */
function inviteList(s: State, m: Match, sep: string): string {
  const { playing } = lineup(s, m);
  const c = capOf(s, m);
  const lines: string[] = [];
  const n = c || playing.length;
  for (let i = 0; i < n; i++) {
    const id = playing[i];
    lines.push(i + 1 + sep + (id ? nameOf(s, m, id) + (isFootball(m) && isGK(getP(s, m, id)) ? " 🧤" : "") : ""));
  }
  if (!c) lines.push(n + 1 + sep);
  return lines.map((l) => l.trimEnd()).join("\n");
}

export function msgInvite(s: State, m: Match): string {
  const v = matchVars(s, m);
  return render(tpl(s, "invite", m), { ...v, liste: inviteList(s, m, ". "), tireliliste: inviteList(s, m, "-") });
}

/** Kadro kesinleşti duyurusu (Kural 1.4, 15.3). */
export function msgSquad(s: State, m: Match): string {
  return render(tpl(s, "squad", m), matchVars(s, m));
}

export function msgTeams(s: State, m: Match): string {
  cleanTeams(s, m);
  const fb = isFootball(m);
  const line = (ids: string[]) => ids.map((id) => "• " + nameOf(s, m, id) + (fb && isGK(getP(s, m, id)) ? " 🧤" : "")).join("\n");
  const dessert = fb && agreeValue(m, "dessert") === "yes";
  return render(tpl(s, "teams", m), {
    ...matchVars(s, m),
    sarilar: line(m.teams.a),
    turuncular: line(m.teams.b),
    kapanis: dessert ? t("teamsFooter") : fb ? t("goodGame") : t("goodEvent"),
  });
}

export function msgPay(s: State, m: Match, today: string): string {
  const { payers, share: sh } = billOf(s, m);
  const acc = accounts(s, today);
  const unpaid = payers.filter((id) => acc.get(id)?.charges.find((c) => c.mid === m.id && !c.cid)?.status !== "paid");
  return render(tpl(s, "pay", m), {
    ...matchVars(s, m),
    pay: money(sh),
    odemeyenler: unpaid.map((id) => "• " + nameOf(s, m, id)).join("\n"),
    kapanis: unpaid.length ? t("payFooter") : t("everyonePaid"),
  });
}

/** Brifing: türün temel kuralları (madde numaralarıyla) + ön anlaşmalar + not. */
export function msgBrief(s: State, m: Match): string {
  const k = kindOf(m);
  const rules = k.brief.map((r) => "• " + L(r) + " (" + r.rule + ")").join("\n");
  return render(tpl(s, "brief", m), { ...matchVars(s, m), kurallar: rules });
}

/** Araç paylaşımı (Kural 15.8). */
export function msgCars(s: State, m: Match): string {
  const cars = m.cars.map((c, i) => {
    const pax = c.pax.map((id) => nameOf(s, m, id)).join(", ");
    const per = perHead(c);
    const cost = (Number(c.fuel) || 0) + (Number(c.toll) || 0);
    return "🚙 " + t("carN", { n: i + 1 }) + " – " + nameOf(s, m, c.driver) + " (" + t("driver") + ")" + (pax ? "\n   " + pax : "") +
      (per ? "\n   " + t("carCostLine", { t: money(cost), n: occupants(c).length, p: money(per) }) : "");
  }).join("\n\n");
  return render(tpl(s, "cars", m), { ...matchVars(s, m), araclar: cars, bosta: unassigned(s, m).map((id) => nameOf(s, m, id)).join(", ") });
}

/** İptal duyurusu (Kural 1.9). */
export function msgCancel(s: State, m: Match): string {
  return render(tpl(s, "cancel", m), matchVars(s, m));
}

/** Maç sonucu: skor, goller (çoktan aza) ve maçın oyuncusu; etkinlikte skor ya da oynanan oyun sayısı. */
export function msgResult(s: State, m: Match): string {
  const fb = isFootball(m);
  const sc = m.score;
  const goals = Object.entries(m.goals || {})
    .filter(([id, n]) => n > 0 && getP(s, m, id))
    .sort((a, b) => b[1] - a[1] || nameOf(s, m, a[0]).localeCompare(nameOf(s, m, b[0]), "tr"));
  const done = m.games.filter((g) => g.done).length;
  // Kural 11.1 ön anlaşması: kaybeden takım tatlı ısmarlar
  const dessert = fb && sc && sc.a !== sc.b && agreeValue(m, "dessert") === "yes" ? t("dessert", { t: sc.a < sc.b ? teamName(s, "a") : teamName(s, "b") }) : "";
  // Skorsuz maçta skor satırı tümden düşer (render: yer tutucuları boş satır atlanır)
  const noScore: Record<string, string> = sc ? {} : { renka: "", takima: "", takimb: "", renkb: "" };
  return render(tpl(s, "result", m), {
    ...matchVars(s, m),
    ...noScore,
    skora: sc ? String(sc.a) : "",
    skorb: sc ? String(sc.b) : "",
    goller: goals.map(([id, n]) => "• " + nameOf(s, m, id) + (n > 1 ? " ×" + n : "")).join("\n"),
    mvp: m.mvp && getP(s, m, m.mvp) ? nameOf(s, m, m.mvp) : "",
    sonuc: sc ? teamName(s, "a") + " " + sc.a + " – " + sc.b + " " + teamName(s, "b") : m.kind === "tennis" ? tennisResult(s, m) : done ? t("gamesPlayed", { n: done }) : "",
    kapanis: dessert || t("resultThanks"),
  });
}

/**
 * Tenis sonucu (Kural 22.2–22.3): bitmiş maçlar set skorlarıyla ve kazananla; turnuvada şampiyon,
 * iki ve daha fazla maçta günün sıralaması (galibiyet, set ve oyun averajı).
 */
function tennisResult(s: State, m: Match): string {
  const first = (id: string) => nameOf(s, m, id).split(" ")[0];
  const pair = (ids: string[]) => ids.map(first).join(" & ");
  const games = m.games.filter((g) => tennisTally(g));
  if (!games.length) return "";
  const lines = [t("tnPlayedN", { n: games.length })];
  for (const g of games) {
    const x = tennisTally(g)!;
    lines.push("• " + (g.label ? g.label + ": " : "") + pair(g.a) + " – " + pair(g.b) + " " + scoreLine(g) + " ✓ " + pair(g[x.win]));
  }
  const champ = isCup(m) && m.bracket ? champion(resolveBracket(m.bracket, m.games)) : null;
  if (champ) lines.push("", "👑 " + t("cupChampion") + ": " + pair(champ));
  else if (games.length >= 2) {
    const rows = tennisRows(s, [m]);
    const sign = (n: number) => (n > 0 ? "+" + n : n < 0 ? "−" + -n : "0");
    lines.push("", "📊 " + t("tnDayTable"), ...rows.map((r, i) => i + 1 + ". " + r.name + " – " + t("tnRankLine", { w: r.w, m: r.m, d: sign(r.gw - r.gl) })));
  }
  return lines.join("\n");
}

export function personalPayText(s: State, name: string, amt: number): string {
  return render(tpl(s, "personalPay"), { ad: name, tutar: money(amt), iban: ibanLine(s) });
}

/** Getirene, misafirinin ödenmemiş payı için hatırlatma (Kural 1.8). */
export function guestPayText(s: State, host: string, guest: string, amt: number): string {
  return render(tpl(s, "guestPay"), { ad: host, misafir: guest, tutar: money(amt), iban: ibanLine(s) });
}

/**
 * Sorumlu olunan borç için kişisel hatırlatma: yalnız kendi borcuysa kişisel şablon, yalnız
 * misafirlerinin borcuysa misafir şablonu; ikisi birdeyse toplam kişisel şablonla (Kural 1.8: getiren sorumlu).
 */
export function debtReminderText(s: State, name: string, l: Liability): string {
  if (!l.guests.length) return personalPayText(s, name, l.own);
  if (l.own <= 0.004) return guestPayText(s, name, l.guests.map((g) => g.name).join(", "), l.total);
  return personalPayText(s, name, l.total);
}

/** Döküm satırları: "• Sal 06.10 maçı: 150 ₺ – ödenmedi" */
export function statementLines(s: State, st: Statement): string {
  return st.lines.map((l) => {
    const m = l.mid ? s.matches.find((x) => x.id === l.mid) : undefined;
    const d = dayShort(l.date) + " " + ddmm(l.date);
    const what = l.cid ? (l.note || t("extraCharge")) + " (" + d + ")" : m && !isFootball(m) ? t("eventShareRow", { d, e: eventTitle(m) }) : t("chargeRow", { d });
    const left = l.amount - l.paid;
    const status = l.paid > 0.004 ? t("stPartial", { p: money(l.paid), a: money(left) }) : t("stUnpaid");
    const rule = [l.guest ? "1.8" : "", l.rule || ""].filter(Boolean).join(", ");
    return "• " + (l.guest ? t("stGuest", { g: l.guest }) + ", " : "") + what + ": " + money(l.amount) + " – " + status + (rule ? " (" + t("ruleN", { n: rule }) + ")" : "");
  }).join("\n");
}

/**
 * Borç dökümü mesajı: kalem kalem pay, ödenen, kalan; son ödemeler ve IBAN. "Ben onu ödemiştim"
 * itirazında kişi dökümü kendi kontrol eder (Kural 2.4; misafir payları 1.8). Borç yoksa boş.
 */
export function statementText(s: State, id: string, today: string): string {
  const st = statement(s, id, today);
  if (!st) return "";
  return render(tpl(s, "statement"), {
    ad: st.to.name,
    tarih: ddmm(today) + "." + today.slice(0, 4),
    dokum: statementLines(s, st),
    toplam: money(st.total),
    odemeler: st.payments.map((p) => ddmm(p.at) + " " + money(p.amount)).join(", "),
    iban: ibanLine(s),
  });
}

/**
 * Takım dengesi özeti (Kural 3.1, 3.2): iki takımın kişi sayısı, ortalama gücü, kaleci ve mevki
 * dağılımı, güç farkı. Kişisel seviyeler yazılmaz. Takımlar kurulmadıysa boş.
 */
export function balanceText(s: State, m: Match): string {
  const b = balanceOf(s, m);
  if (!b) return "";
  const fb = isFootball(m);
  const nf = new Intl.NumberFormat(lang() === "en" ? "en-GB" : "tr-TR", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const side = (x: SideBalance, k: "a" | "b") => {
    const parts = [t("balPeople", { n: x.n }), t("balAvg", { a: nf.format(x.avg) })];
    if (fb) {
      parts.push(t("balGk", { n: x.gk }));
      const pos = POSITIONS.filter((p) => p !== "GK" && x.pos[p]).map((p) => x.pos[p] + " " + t(("pos" + p) as "posDEF").toLocaleLowerCase(lang()));
      if (pos.length) parts.push(pos.join(", "));
    }
    return teamEmoji(s, k) + " " + teamName(s, k) + ": " + parts.join(" · ");
  };
  const lines = [
    t("balTitle", { d: dayName(m.date) + " " + ddmm(m.date) }),
    "",
    side(b.a, "a"),
    side(b.b, "b"),
    "",
    t("balDiff", { p: b.pct }),
  ];
  if (b.repeat != null) lines.push(t("balRepeat", { p: Math.round(b.repeat * 100) }));
  lines.push("", fb && s.settings.perf ? t("balHowPerf") : t("balHow"));
  return lines.join("\n");
}

const EXP_LABEL: Record<ExpenseCat, MsgKey> = { ball: "expBall", bib: "expBib", water: "expWater", other: "expOther" };
const signed = (n: number) => (n < 0 ? "−" + money(-n) : money(n));

/**
 * Kasa ve aylık özet (Kural 2.2): o ay oynananlar, sahaya ödenen, oyunculara düşen paylar ve
 * paylardan artan (yuvarlama ya da sabit ücret), toplanan ödemeler, giderler kategori kategori,
 * kasada kalan. Kişi adı, borç ve gider notu yazılmaz (notta isim geçebilir).
 */
export function cashSummaryText(s: State, month: string, today: string): string {
  const x = monthSummary(s, month);
  const d = parseISO(month + "-01");
  const lines = [t("csTitle", { m: MONTHS[lang()][d.getMonth()] + " " + d.getFullYear() }), ""];
  lines.push(t("csPlayed", { n: x.played }) + (x.cancelled ? " " + t("csCancelled", { n: x.cancelled }) : ""));
  lines.push(t("csField", { a: money(x.fieldCost) }));
  lines.push(t("csBilled", { a: money(x.billed) }));
  const diff = Math.round((x.billed - x.fieldCost) * 100) / 100;
  if (diff > 0) lines.push(t("csSurplus", { a: money(diff) }));
  else if (diff < 0) lines.push(t("csShort", { a: money(-diff) }));
  if (x.extras) lines.push(t("csExtras", { a: money(x.extras) }));
  lines.push(t("csCollected", { a: money(x.collected) }));
  lines.push("", t("csExpenses", { a: money(x.expenses) }));
  const byCat = new Map<ExpenseCat, number>();
  for (const e of s.expenses) if (monthKey(e.at) === month) byCat.set(e.cat, (byCat.get(e.cat) || 0) + e.amount);
  for (const cat of Object.keys(EXP_LABEL) as ExpenseCat[]) {
    const a = byCat.get(cat);
    if (a) lines.push("• " + t(EXP_LABEL[cat]) + ": " + money(a));
  }
  lines.push("", t(month >= monthKey(today) ? "csCashNow" : "csCashEnd", { a: signed(x.cash) }));
  lines.push("", t("csFoot"));
  return lines.join("\n");
}

/** Yedekten kadroya giren oyuncuya hazır mesaj. */
export function promotedText(s: State, m: Match, id: string): string {
  return render(tpl(s, "promoted", m), { ...matchVars(s, m), ad: nameOf(s, m, id) });
}

/** Kişiye özel WhatsApp bağlantısı; telefon yoksa boş. */
export function waLink(phone: string | undefined, text: string): string {
  const d = phoneDigits(phone);
  if (!d) return "";
  return "https://wa.me/" + d + "?text=" + encodeURIComponent(text);
}

export function waPersonal(s: State, phone: string | undefined, name: string, amt: number): string {
  return waLink(phone, personalPayText(s, name, amt));
}
