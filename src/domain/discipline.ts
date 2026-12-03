/**
 * Disiplin (Bölüm 9, 13.9 ve Ek: Yaptırımlar Özet Tablosu).
 *
 * Her ihlal bir kayıttır. Yaptırımın durumu (uyarı sayısı, ceza, davet
 * edilmeme, ihraç, tür yasağı) kayıtlardan türetilir; bir kayıt silinirse
 * (affedilirse) durum kendiliğinden düzelir.
 *
 * Kural 9.3 kademesi: 1. ihlal uyarı → 2. ihlal bir maç kadroya alınmaz →
 * 3. ihlal organizasyona davet edilmez. "Tekrarında Kural 9.3" maddeleri
 * (16.5, 17.6, 21.6) ilk seferde yalnızca oyundan çıkarır, sonra kademeye girer.
 */
import type { Infraction, Kind, Match, Sanction, State } from "./types";
import type { Txt } from "./kinds";
import { L, eventTitle, isFootball, kindDef } from "./kinds";
import { getMatch, getP, lineup, openMatches, setAtt } from "./lineup";
import { newExtra, payHistory, payPre } from "./ledger";
import { trSort, uid } from "./text";
import { DAYS_SHORT, lang, money, t } from "../i18n";
import { addDays, ddmm, weekday } from "./dates";

export type Mode = "step" | "fixed" | "repeat";

export interface Violation extends Txt {
  key: string;
  rule: string;
  mode: Mode;
  /** fixed/repeat için anında yaptırım */
  sanction?: Sanction;
  /** Tür yasağı */
  kind?: Kind;
  /** Etkinlik seçilmesi gerekir (alkol, maske …) */
  event?: boolean;
  /** Tutar girilir (zarar) */
  amount?: boolean;
  /** Etkinlikte ilgili kural türe göre değişir (16.2 ↔ 17.2) */
  ruleByKind?: Partial<Record<Kind, string>>;
}

/** İhlal kataloğu: yönetmelikteki maddeler ve Ek tablosu. */
export const VIOLATIONS: Violation[] = [
  { key: "fight", rule: "9.1", mode: "fixed", sanction: "expel", event: true, tr: "Kavga ve fiziksel saldırı", en: "Fighting or physical assault" },
  { key: "swear", rule: "9.2", mode: "step", tr: "Küfür ve hakaret", en: "Swearing and insults" },
  { key: "dispute", rule: "8.2", mode: "step", tr: "Kararlara itiraz, oyunu durdurma", en: "Arguing calls, stopping play" },
  { key: "timewaste", rule: "8.4", mode: "step", tr: "Zaman geçirme", en: "Time-wasting" },
  { key: "noshow", rule: "1.6", mode: "step", tr: "Habersiz gelmemeyi tekrarlama", en: "Repeated no-shows" },
  { key: "late", rule: "1.7", mode: "step", tr: "Geç kalma", en: "Arriving late" },
  { key: "guest", rule: "1.8", mode: "step", tr: "Getirdiği misafirin ihlali", en: "Their guest's misconduct" },
  { key: "chronic", rule: "2.4", mode: "fixed", sanction: "ban", tr: "Ödemeyi sürekli geciktirme", en: "Repeatedly paying late" },
  { key: "gear", rule: "4.3", mode: "step", tr: "Yasak ekipman (çivili krampon, aksesuar)", en: "Banned gear (studs, jewellery)" },
  { key: "tackle", rule: "7.1", mode: "step", tr: "Kayarak müdahale, aşırı sert temas", en: "Slide tackle, excessive contact" },
  { key: "mess", rule: "10.1", mode: "step", tr: "Soyunma odasını kirli bırakma", en: "Leaving the changing room dirty" },
  { key: "smoke", rule: "10.4", mode: "step", tr: "Kapalı alanda sigara", en: "Smoking indoors" },
  { key: "damage", rule: "10.5", mode: "fixed", sanction: "damage", amount: true, tr: "Tesis malzemesine zarar", en: "Damaging venue equipment" },
  { key: "group", rule: "13.2", mode: "step", tr: "Grupta siyaset, din, özel hayat, uygunsuz içerik ya da spam", en: "Politics, religion, private life, inappropriate content or spam in the group" },
  { key: "illicit", rule: "13.4", mode: "fixed", sanction: "expel", tr: "Gayrimeşru iş teklifi (bahis, kumar, kaçak mal)", en: "Illicit offers (betting, gambling, contraband)" },
  { key: "privacy", rule: "13.6", mode: "fixed", sanction: "expel", tr: "Kişisel bilgileri izinsiz paylaşma", en: "Sharing personal data without consent" },
  { key: "alcohol", rule: "15.7", mode: "fixed", sanction: "remove", event: true, tr: "Etkinliğe alkollü gelme", en: "Turning up drunk" },
  { key: "mask", rule: "16.2", ruleByKind: { airsoft: "17.2" }, mode: "fixed", sanction: "dropDay", event: true, tr: "Oyun alanında maske/gözlüğü çıkarma", en: "Removing mask/goggles on the field" },
  { key: "wipe", rule: "16.5", mode: "repeat", sanction: "dropGame", event: true, tr: "Boya izini silme", en: "Wiping paint" },
  { key: "hidehit", rule: "17.6", mode: "repeat", sanction: "dropGame", event: true, tr: "Vuruşu saklama", en: "Not calling hits" },
  { key: "replica", rule: "17.4", mode: "fixed", sanction: "kindBan", kind: "airsoft", tr: "Replikayı halka açık alanda çıkarma", en: "Showing a replica in public" },
  { key: "gamble", rule: "21.3", mode: "fixed", sanction: "expel", tr: "Kumar ya da bahis", en: "Gambling or betting" },
  { key: "cheat", rule: "21.6", mode: "repeat", sanction: "dropGame", event: true, tr: "Masa oyununda hile", en: "Cheating at table games" },
  { key: "other", rule: "9.3", mode: "step", tr: "Diğer kural ihlali", en: "Other rule breach" },
];

export const violation = (key: string): Violation => VIOLATIONS.find((v) => v.key === key) || VIOLATIONS[VIOLATIONS.length - 1];

/** Yaptırım adları (Ek tablosundaki ifadeler). */
export const SANCTION_TXT: Record<Sanction, Txt> = {
  warn: { tr: "Uyarı", en: "Warning" },
  bench: { tr: "Bir maç kadroya alınmaz", en: "Benched for one match" },
  ban: { tr: "Organizasyona davet edilmez", en: "No longer invited" },
  expel: { tr: "Gruptan kalıcı olarak çıkarıldı", en: "Expelled from the group" },
  kindBan: { tr: "Bu tür etkinliklere bir daha davet edilmez", en: "Banned from this kind of event" },
  dropDay: { tr: "O günkü oyunlardan çıkarıldı", en: "Out for the rest of the day" },
  dropGame: { tr: "O oyundan çıkarıldı", en: "Out of that game" },
  remove: { tr: "Etkinliğe alınmadı, payını öder", en: "Not allowed to play, still pays" },
  damage: { tr: "Zararı karşılar", en: "Pays for the damage" },
};

export const sanctionText = (r: Pick<Infraction, "sanction" | "kind">): string => {
  if (r.sanction === "kindBan" && r.kind) return L(kindDef(r.kind).name) + ": " + L({ tr: "bir daha davet edilmez", en: "no more invites" });
  return L(SANCTION_TXT[r.sanction]);
};

export const STEP_SANCTION: Record<number, Sanction> = { 1: "warn", 2: "bench", 3: "ban" };

/** Kişinin 9.3 kademesinde kaçıncı ihlali olacağı. */
export function nextStep(s: State, pid: string): number {
  const n = s.discipline.filter((r) => r.pid === pid && r.step).length;
  return Math.min(3, n + 1);
}

export interface Suggestion {
  sanction: Sanction;
  step?: number;
  rule: string;
}

/** İhlal için yönetmeliğin öngördüğü yaptırım. */
export function suggest(s: State, pid: string, type: string, m?: Match | null): Suggestion {
  const v = violation(type);
  const rule = (m && v.ruleByKind?.[m.kind]) || v.rule;
  if (v.mode === "step") {
    const step = nextStep(s, pid);
    return { sanction: STEP_SANCTION[step], step, rule };
  }
  if (v.mode === "repeat") {
    const before = s.discipline.some((r) => r.pid === pid && r.type === type);
    return before ? { sanction: v.sanction!, step: nextStep(s, pid), rule } : { sanction: v.sanction!, rule };
  }
  return { sanction: v.sanction!, rule };
}

const when = (m: Match) => m.date + " " + m.time;

/**
 * Kural 9.3 "bir maç kadroya alınmaz" cezasının uygulandığı maç: seçilen maç; o maç iptal
 * edildiyse ondan sonraki ilk iptal edilmemiş maç (aynı tür, yoksa halı saha öncelikli);
 * hedef yoksa (kayıtta açık maç yoktu ya da maç silindi) kayıt tarihinden sonraki ilk maç.
 * Ceza böylece sessizce düşmez; o maç oynanınca tamamlanmış olur. İptal geri alınırsa eski
 * maça döner. Yalnızca duruma bağlıdır (saate değil).
 */
export function benchMatch(s: State, r: Infraction, extra?: Match): Match | null {
  if (r.sanction !== "bench" && r.step !== 2) return null;
  const t = getMatch(s, r.target);
  if (t && t.status !== "cancelled") return t;
  // extra: oluşturulmakta olan (henüz listede olmayan) maç da aday sayılır
  const list = (extra && !getMatch(s, extra.id) ? [...s.matches, extra] : s.matches)
    .filter((m) => m.status !== "cancelled" && m.id !== r.mid && m.id !== r.target && (t ? when(m) > when(t) : m.date >= r.at))
    .sort((a, b) => when(a).localeCompare(when(b)));
  return (t && list.find((m) => m.kind === t.kind)) || list.find(isFootball) || list[0] || null;
}

/**
 * Maç iptal edilir (ya da silinmek üzere): o maça bağlı "bir maç ceza"lar sıradaki maça kayar
 * (benchMatch). Silinecek maçta hedef yeni maça yazılır. Kişi yeni maçta Var/Belki ise kadrodan
 * çıkar (kayıttaki gibi). Döner: cezası kayan kişiler.
 */
export function retireMatch(s: State, m: Match, deleting = false): string[] {
  const affected = s.discipline.filter((r) => benchMatch(s, r)?.id === m.id);
  m.status = "cancelled";
  const moved: string[] = [];
  for (const r of affected) {
    const next = benchMatch(s, r);
    if (deleting) {
      if (next) r.target = next.id;
      else delete r.target;
    }
    if (!next) continue;
    moved.push(r.pid);
    if (next.status === "open" && (next.att[r.pid] === "in" || next.att[r.pid] === "maybe")) setAtt(next, r.pid, "out", true);
  }
  return moved;
}

/** Etkinlik seçilmeden kaydedilen olay ihlalinin (kavga, alkol …) etkinliği: kişinin o gün oynadığı maç. */
function incidentMatch(s: State, pid: string, at: string): Match | null {
  return s.matches.find((m) => m.date === at && m.status !== "cancelled" && lineup(s, m).playing.includes(pid)) || null;
}

/** "Bir maç kadroya alınmaz" için varsayılan hedef: tarihten sonraki ilk açık halı saha maçı (yoksa ilk açık etkinlik). */
export function benchTarget(s: State, today: string, exclude?: string): Match | null {
  const open = openMatches(s).filter((m) => m.date >= today && m.id !== exclude);
  return open.find((m) => isFootball(m)) || open[0] || null;
}

export interface Status {
  warnings: number;
  /** Davet edilmez (2.4, 9.3 3. kademe) */
  banned: boolean;
  /** Gruptan çıkarıldı (9.1, 13.9) */
  expelled: boolean;
  /** Yasaklı etkinlik türleri (17.4) */
  kinds: Kind[];
  /** Kadroya alınmayacağı maçlar */
  bench: string[];
  records: Infraction[];
}

export function statusOf(s: State, pid: string): Status {
  const records = s.discipline.filter((r) => r.pid === pid).sort((a, b) => b.at.localeCompare(a.at));
  const st: Status = { warnings: 0, banned: false, expelled: false, kinds: [], bench: [], records };
  for (const r of records) {
    if (r.sanction === "warn" || r.step === 1) st.warnings++;
    if (r.sanction === "expel") st.expelled = true;
    if (r.sanction === "ban" || r.step === 3) st.banned = true;
    if (r.sanction === "kindBan" && r.kind && !st.kinds.includes(r.kind)) st.kinds.push(r.kind);
    const b = benchMatch(s, r);
    if (b) st.bench.push(b.id);
  }
  if (st.expelled) st.banned = true;
  return st;
}

export function statusMap(s: State): Record<string, Status> {
  const out: Record<string, Status> = {};
  for (const id of new Set(s.discipline.map((r) => r.pid))) out[id] = statusOf(s, id);
  return out;
}

export interface Block {
  /** "expel" | "ban" | "kind" | "bench" | "debt" */
  why: string;
  rule: string;
}

/**
 * Bu kişi bu etkinliğe yazılabilir mi? Engel varsa nedeni (organizatör yine
 * de ekleyebilir: Kural 12.1 son söz organizatörün).
 */
export function joinBlock(s: State, m: Match, pid: string, debt: number, st?: Status): Block | null {
  const x = st || statusOf(s, pid);
  if (x.expelled) return { why: "expel", rule: "9.1" };
  if (x.banned) return { why: "ban", rule: "9.3" };
  if (x.kinds.includes(m.kind)) return { why: "kind", rule: "17.4" };
  // Oluşturulmakta olan maç (yeni maç, otomatik planlama) da cezanın sıradaki maçı olabilir
  if (x.bench.includes(m.id) || (!getMatch(s, m.id) && x.records.some((r) => benchMatch(s, r, m)?.id === m.id))) return { why: "bench", rule: "9.3" };
  if (s.settings.debtBlock && debt > 0.004) return { why: "debt", rule: "2.4" };
  return null;
}

export interface NewInfraction {
  pid: string;
  type: string;
  at: string;
  sanction: Sanction;
  step?: number;
  rule: string;
  mid?: string;
  target?: string;
  amount?: number;
  note?: string;
}

/**
 * Kaydı ekler ve yan etkilerini uygular:
 *  - bench: hedef maçta "Var" ise kadrodan çıkar
 *  - ban/expel/3. kademe: açık etkinliklerdeki "Var/Belki" yanıtları silinir
 *  - kindBan: o türdeki açık etkinliklerden çıkar
 *  - remove/dropDay/expel: etkinlikte oyundan alınır (payını öder)
 *  - damage: kişiye zarar bedeli yazılır
 */
export function addInfraction(s: State, x: NewInfraction, today: string): Infraction {
  const v = violation(x.type);
  const r: Infraction = { id: uid(), pid: x.pid, at: x.at, type: x.type, rule: x.rule, sanction: x.sanction, note: x.note || "" };
  // Etkinlikte olan ihlalde etkinlik seçilmediyse o gün oynadığı maç sayılır: oradan silinmez, oyundan alınır (payını öder).
  const ev = getMatch(s, x.mid) || (v.event ? incidentMatch(s, x.pid, x.at) : null);
  if (ev) r.mid = ev.id;
  if (x.step) r.step = x.step;
  if (x.sanction === "kindBan") r.kind = v.kind || "airsoft";
  const benched = x.sanction === "bench" || x.step === 2;
  if (benched) {
    const t = getMatch(s, x.target) || benchTarget(s, today, r.mid);
    if (t) {
      r.target = t.id;
      if (t.att[x.pid] === "in" || t.att[x.pid] === "maybe") setAtt(t, x.pid, "out", true);
    }
  }
  const out = x.sanction === "ban" || x.sanction === "expel" || x.step === 3;
  for (const m of openMatches(s)) {
    if (m.id === r.mid) continue;
    const hit = out || (x.sanction === "kindBan" && m.kind === r.kind);
    if (hit && m.date >= today && (m.att[x.pid] === "in" || m.att[x.pid] === "maybe")) {
      delete m.att[x.pid];
      m.order = m.order.filter((id) => id !== x.pid);
    }
  }
  if (ev && (x.sanction === "remove" || x.sanction === "dropDay" || x.sanction === "expel")) ev.removed[x.pid] = x.rule;
  if (x.sanction === "damage" && x.amount && x.amount > 0) {
    const c = newExtra(x.pid, x.amount, x.at, x.note || L(violation(x.type)), r.mid, x.rule);
    s.charges.push(c);
    r.cid = c.id;
  }
  s.discipline.push(r);
  return r;
}

/** Kaydı siler (affeder): zarar bedeli ve "oyundan alındı" işareti de kalkar. */
export function removeInfraction(s: State, id: string): void {
  const r = s.discipline.find((x) => x.id === id);
  if (!r) return;
  s.discipline = s.discipline.filter((x) => x.id !== id);
  if (r.cid) {
    s.charges = s.charges.filter((c) => c.id !== r.cid);
    s.payments = s.payments.filter((p) => p.cid !== r.cid);
  }
  const ev = getMatch(s, r.mid);
  if (ev && ev.removed[r.pid] === r.rule && !s.discipline.some((x) => x.pid === r.pid && x.mid === ev.id && (x.sanction === "remove" || x.sanction === "dropDay" || x.sanction === "expel"))) delete ev.removed[r.pid];
}

/** "Sal 13.10 21:00" (etkinlikte adıyla). */
function evLabel(m: Match): string {
  return DAYS_SHORT[lang()][weekday(m.date)] + " " + ddmm(m.date) + " " + m.time + (isFootball(m) && !m.title ? "" : " · " + eventTitle(m));
}

/** Kişinin adı: oyuncu ya da herhangi bir etkinliğin misafiri. */
function personName(s: State, pid: string, m: Match | null): string {
  const n = getP(s, m, pid)?.name || s.players.find((p) => p.id === pid)?.name;
  if (n) return n;
  for (const x of s.matches) {
    const g = x.guests.find((y) => y.id === pid);
    if (g) return g.name;
  }
  return "";
}

/**
 * Disiplin kararı mesajı: ihlal ve madde numarası, kademedeki yeri (Kural 9.3), yaptırım,
 * cezanın uygulanacağı maç, zarar bedeli ve önceki kayıtlar. Karar "neden bana" itirazına
 * karşı gerekçesiyle duyurulur; son söz organizatörün (12.1). Kayıt yoksa boş.
 */
export function decisionText(s: State, id: string): string {
  const r = s.discipline.find((x) => x.id === id);
  if (!r) return "";
  const m = getMatch(s, r.mid);
  const v = violation(r.type);
  const stepTxt = r.step && r.sanction !== "warn" && r.sanction !== "bench" && r.sanction !== "ban" ? " + " + L(SANCTION_TXT[STEP_SANCTION[r.step]]) : "";
  const lines = [
    t("decTitle", { d: ddmm(r.at) + "." + r.at.slice(0, 4) }),
    "",
    t("decWho", { n: personName(s, r.pid, m) }),
    t("decWhat", { v: L(v), r: r.rule }),
  ];
  if (m) lines.push(t("decWhere", { e: evLabel(m) }));
  if (r.note) lines.push(t("decNote", { n: r.note }));
  lines.push("");
  if (r.step) lines.push(t("decStep", { n: r.step }));
  lines.push(t("decSanction", { s: sanctionText(r) + stepTxt }));
  const target = benchMatch(s, r);
  if (target) lines.push(t("decBench", { e: evLabel(target) }));
  const c = r.cid ? s.charges.find((x) => x.id === r.cid) : undefined;
  if (c) lines.push(t("decAmount", { a: money(c.amount) }));
  // Önceki kayıtlar: bu karardan önce yazılmış olanlar (en yeni üçü)
  const all = s.discipline.filter((x) => x.pid === r.pid);
  const prev = all.slice(0, all.indexOf(r)).filter((x) => x.at <= r.at).sort((a, b) => b.at.localeCompare(a.at));
  if (prev.length) {
    lines.push("", t("decHistory", { n: prev.length }));
    for (const x of prev.slice(0, 3)) lines.push("• " + ddmm(x.at) + " " + L(violation(x.type)) + " (" + x.rule + ") – " + sanctionText(x));
  }
  lines.push("", t("decFooter"));
  return lines.join("\n");
}

/* ---------- karar bekleyenler: tekrarlanan ihlal önerisi (Kural 1.6, 2.4, 9.3) ---------- */

/** Geç ödemeler son kaç günde sayılır (3 ay). */
export const LATE_DAYS = 90;
/** Habersiz gelmeme grubun oynanmış son kaç etkinliğinde sayılır. */
export const NOSHOW_LAST = 5;
/** "Geç" öneriyi kaç gün gizler (bir ay). */
export const SNOOZE_DAYS = 30;

export interface Pending {
  /** "late:<oyuncu>" ya da "noshow:<oyuncu>": "Geç" bu anahtarla gizler */
  key: string;
  pid: string;
  /** Açılacak kaydın ihlali: chronic (Kural 2.4) ya da noshow (Kural 1.6, kademe 9.3) */
  type: "chronic" | "noshow";
  /** Sayılan geç ödeme ya da habersiz gelmeme */
  n: number;
  /** Geç ödemelerden hâlâ kapanmamış olanlar */
  open: number;
  /** Habersiz gelmediği en son etkinlik (kayıt penceresinde seçili gelir) */
  mid?: string;
}

/** Bu kişinin bu türdeki en son kararının günü: o güne kadarki olaylar yeniden sayılmaz. */
function decidedAt(s: State, pid: string, type: string): string {
  let at = "";
  for (const r of s.discipline) if (r.pid === pid && r.type === type && r.at > at) at = r.at;
  return at;
}

/**
 * Karar bekleyenler: Ayarlar'daki eşiği geçen oyuncular. Yönetmelikte sayı yok ("ödemeyi
 * sürekli geciktiren", "tekrarında"); eşiği organizatör belirler, kararı da o verir (Kural 12.1).
 *  - Geç ödeme (2.4): son 3 aydaki oynanmış maçlardan payı maç gününden 2 günden sonra
 *    ödenen ya da hâlâ ödenmeyenler (oyuncu kartındaki ödeme düzeniyle aynı hesap).
 *  - Habersiz gelmeme (1.6 → 9.3): grubun oynanmış son 5 etkinliğinde işaretlenenler.
 * Aynı türde karar yazılınca (kayıt günü dahil) önceki olaylar sayılmaz; davet edilmeyen,
 * çıkarılan ve pasif oyuncu önerilmez; "Geç" denen öneri bir ay görünmez. Ada göre sıralı.
 */
export function pendingDecisions(s: State, today: string): Pending[] {
  const { lateLimit, noShowLimit } = s.settings;
  if (!(lateLimit > 0) && !(noShowLimit > 0)) return [];
  const snooze = s.snooze || {};
  const hidden = (key: string) => !!snooze[key] && today < snooze[key];
  const recent = s.matches
    .filter((m) => m.status === "played" && m.date <= today)
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
    .slice(0, NOSHOW_LAST);
  const pre = lateLimit > 0 ? payPre(s) : undefined;
  const out: Pending[] = [];
  for (const p of s.players.filter((x) => x.active).sort(trSort)) {
    if (statusOf(s, p.id).banned) continue;
    if (lateLimit > 0 && !hidden("late:" + p.id)) {
      const since = decidedAt(s, p.id, "chronic");
      const late = payHistory(s, p.id, today, LATE_DAYS, 2, pre).filter((r) => r.late && r.date > since);
      if (late.length >= lateLimit) out.push({ key: "late:" + p.id, pid: p.id, type: "chronic", n: late.length, open: late.filter((r) => !r.paidAt).length });
    }
    if (noShowLimit > 0 && !hidden("noshow:" + p.id)) {
      const since = decidedAt(s, p.id, "noshow");
      const hits = recent.filter((m) => m.noshow[p.id] && m.date > since);
      if (hits.length >= noShowLimit) out.push({ key: "noshow:" + p.id, pid: p.id, type: "noshow", n: hits.length, open: 0, mid: hits[0].id });
    }
  }
  return out;
}

/** Önerinin gerekçesi: "Son 3 ayda 3 maçın payını geç ödedi (1'i hâlâ açık)". */
export function pendingText(x: Pending): string {
  if (x.type === "noshow") return t("pendNoShow", { n: x.n, k: NOSHOW_LAST });
  return t("pendLate", { n: x.n }) + (x.open ? " " + t("pendOpen", { n: x.open }) : "");
}

/** Önerinin kural maddeleri (geç ödeme 2.4; habersiz gelmeme 1.6 ve kademe 9.3). */
export const pendingRules = (x: Pending): string[] => (x.type === "noshow" ? ["1.6", "9.3"] : ["2.4"]);

/** "Geç": öneri bir ay görünmez; süresi geçmiş ertelemeler de temizlenir. */
export function snoozePending(s: State, key: string, today: string): void {
  const keep = Object.entries(s.snooze || {}).filter(([k, until]) => k !== key && until > today);
  s.snooze = Object.fromEntries([...keep, [key, addDays(today, SNOOZE_DAYS)]]);
}
