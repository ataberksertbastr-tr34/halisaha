/**
 * Oyuncu durum sayfası (salt okunur): yaklaşan etkinliklerin kadrosu, yedek sırası, paylaşılmış tenis kort sırası ve paylaşılmış
 * takımlar. Organizatör Ayarlar'dan açarsa kendi Firebase projesinde herkesin okuyabildiği tek bir
 * belgeye yazılır; oyuncular tahmin edilemeyen bir bağlantıyla görür. Yalnızca WhatsApp grubunda
 * zaten paylaşılan bilgiler yer alır: telefon, IBAN, seviye, borç, disiplin ve misafiri getiren yazılmaz.
 * Kişi başı ücret davet mesajında da herkese yazıldığı için yayınlanır (Kural 2.1–2.3, 15.4).
 */
import type { Lang } from "../i18n";
import type { Match, State } from "./types";
import { addDays, matchStart } from "./dates";
import { capOf, getP, isGuest, lineup } from "./lineup";
import { eventTitle, isFootball, kindOf, L } from "./kinds";
import { fieldOf, mapsUrl } from "./fields";
import { lockAt } from "./roster";
import { estShare, fixedShareOf, isFree, shareOf } from "./money";
import { teamColor, teamName } from "./teamstyle";
import { teamsSig } from "./todo";
import { pristineAuto } from "./schedule";
import { planGame, planSig, roundStart } from "./courtplan";
import { replay, scoreLine } from "./scoring";

/** Sayfada gösterilen etkinlik sayısı ve ne kadar ileriye bakılacağı. */
export const PUB_EVENTS = 3;
export const PUB_DAYS = 14;

export interface PubName {
  n: string;
  /** Misafir */
  g?: 1;
  /** Ücret ödemez: kaleciler ücretsizse kaleci (Kural 2.1). Yalnızca ücretli etkinlikte yazılır. */
  f?: 1;
}

export interface PubTeam {
  name: string;
  color: string;
  ids: PubName[];
}

/** Kort sırasındaki maç: taraflar, bitmişse skor ve kazanan (Kural 22.2). */
export interface PubPlanMatch {
  a: PubName[];
  b: PubName[];
  s?: string;
  w?: "a" | "b";
}

/** Paylaşılmış tenis kort sırası: kort sayısı, tur süresi, turların saati, maçları ve bekleyenleri. */
export interface PubPlan {
  courts: number;
  slot: number;
  rounds: { t: string; m: PubPlanMatch[]; rest: PubName[] }[];
}

export interface PubEvent {
  /** Etkinlik türünün emojisi */
  icon: string;
  title: string;
  date: string;
  time: string;
  venue: string;
  map: string;
  /** Kontenjan (0 = sınırsız) */
  cap: number;
  /** Kadronun kesinleşme anı (ms; yoksa 0) ve kuralı */
  lockAt: number;
  lockRule: string;
  playing: PubName[];
  wait: PubName[];
  maybe: number;
  /** Organizatör takımları paylaştıysa (paylaşıldığı gibi) */
  teams?: { a: PubTeam; b: PubTeam };
  /** Organizatör tenis kort sırasını paylaştıysa (paylaşıldığı gibi; skorlar canlı) */
  plan?: PubPlan;
  /**
   * Kişi başı ücret (0 ya da yoksa gösterilmez). fee: kesinleşmeden önceki tahmin; feeLocked:
   * kesinleşme anından sonra gösterilecek pay (yayın anındaki ödeyenlere göre). Organizatör bir şey
   * değiştirmedikçe sayfa yeniden yayınlanmadığı için ikisi birlikte yazılır, sayfa kesinleşme anına
   * göre seçer. Sabit ücrette ikisi aynıdır ve tahmin değildir. feeRule: ödeme kuralı.
   */
  fee?: number;
  feeLocked?: number;
  feeFixed?: 1;
  feeRule?: string;
}

export interface PubPage {
  v: 1;
  lang: Lang;
  events: PubEvent[];
}

/** Rastgele, tahmin edilemeyen sayfa kimliği (24 karakter). */
export function newPubId(rnd: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(rnd(24), (b) => abc[b % abc.length]).join("");
}

/** Sayfa kimliği geçerli mi (bağlantıdan okunurken ve kurallarda aynı biçim). */
export const validPubId = (id: string): boolean => /^[a-z0-9]{20,40}$/.test(id);

function names(s: State, m: Match, ids: string[], paid: boolean): PubName[] {
  return ids.map((id) => {
    const x: PubName = { n: getP(s, m, id)?.name || "" };
    if (isGuest(s, id)) x.g = 1;
    if (paid && isFree(s, m, id)) x.f = 1;
    return x;
  }).filter((x) => x.n);
}

/** Takımlar yalnızca organizatör paylaştıysa ve paylaşıldığı gibi duruyorsa yayınlanır. */
function sharedTeams(s: State, m: Match): PubEvent["teams"] {
  if (!m.sent.teams || !m.teams.a.length || !m.teams.b.length) return undefined;
  if (m.sent.teamsSig !== teamsSig(m)) return undefined;
  const side = (k: "a" | "b"): PubTeam => ({ name: teamName(s, k), color: teamColor(s, k), ids: names(s, m, m.teams[k], false) });
  return { a: side("a"), b: side("b") };
}

/** Kort sırası yalnızca organizatör paylaştıysa ve paylaşıldığı gibi duruyorsa yayınlanır. */
function sharedPlan(s: State, m: Match): PubPlan | undefined {
  const p = m.plan;
  if (!p || !p.rounds.length || !m.sent.plan || m.sent.planSig !== planSig(p)) return undefined;
  return {
    courts: p.courts,
    slot: p.slot,
    rounds: p.rounds.map((r, ri) => ({
      t: roundStart(m, p, ri),
      m: r.m.map((x, i) => {
        const out: PubPlanMatch = { a: names(s, m, x.a, false), b: names(s, m, x.b, false) };
        const g = planGame(m, ri, i);
        const st = g ? replay(g) : null;
        if (g && st && st.done && (st.win === "a" || st.win === "b")) {
          out.s = scoreLine(g);
          out.w = st.win;
        }
        return out;
      }),
      rest: names(s, m, r.rest, false),
    })),
  };
}

function eventOf(s: State, m: Match, now: Date): PubEvent {
  const { playing, wait } = lineup(s, m);
  const f = fieldOf(s, m);
  const fb = isFootball(m);
  const fixed = fixedShareOf(s, m);
  const fee = fixed || estShare(s, m, now);
  const feeLocked = fixed || shareOf(s, m);
  const paid = fee > 0 || feeLocked > 0;
  const e: PubEvent = {
    icon: kindOf(m).emoji,
    title: fb && !m.title ? L(kindOf(m).name) : eventTitle(m),
    date: m.date,
    time: m.time,
    venue: f ? f.name : "",
    map: mapsUrl(f),
    cap: capOf(s, m),
    lockAt: lockAt(m)?.getTime() || 0,
    lockRule: fb ? "1.4" : "15.3",
    playing: names(s, m, playing, paid),
    wait: names(s, m, wait, paid),
    maybe: Object.keys(m.att).filter((id) => m.att[id] === "maybe" && getP(s, m, id)).length,
  };
  if (paid) {
    e.fee = fee;
    e.feeLocked = feeLocked;
    if (fixed) e.feeFixed = 1;
    e.feeRule = fb ? "2.3" : "15.4";
  }
  const teams = sharedTeams(s, m);
  if (teams) e.teams = teams;
  const plan = sharedPlan(s, m);
  if (plan) e.plan = plan;
  return e;
}

/**
 * Yayınlanacak sayfa: bugünden itibaren 14 gün içindeki ilk üç açık etkinlik. Otomatik planlamanın
 * açıp organizatörün hiç el sürmediği maç (davet gönderilmemiş, kimse yazılmamış) gösterilmez:
 * oyuncular o gün maç var sanmasın.
 */
export function pubSnapshot(s: State, now: Date, today: string): PubPage {
  const until = addDays(today, PUB_DAYS);
  const events = s.matches
    .filter((m) => m.status === "open" && m.date >= today && m.date <= until && matchStart(m.date, m.time).getTime() > now.getTime() - 3 * 60 * 60 * 1000)
    .filter((m) => !pristineAuto(s, m))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
    .slice(0, PUB_EVENTS)
    .map((m) => eventOf(s, m, now));
  return { v: 1, lang: s.settings.lang, events };
}

/** "Ben kimim?" seçimi için sayfadaki oyuncu adları (misafirler hariç), Türkçe alfabe sırasıyla. */
export function pubNames(page: PubPage): string[] {
  const set = new Set<string>();
  for (const e of page.events) for (const x of e.playing.concat(e.wait)) if (!x.g && x.n) set.add(x.n);
  return [...set].sort((a, b) => a.localeCompare(b, "tr"));
}

export type MeStatus = { k: "in"; n: number; team: string } | { k: "wait"; n: number } | { k: "out" };

/**
 * Oyuncunun kendini seçtiği adın bu etkinlikteki yeri (Kural 1.3): kadroda kaçıncı (takımlar
 * paylaşıldıysa hangi takımda), yedekte kaçıncı ya da hiçbirinde değil. Misafir kayıtları eşleşmez.
 */
export function meStatus(e: PubEvent, me: string): MeStatus {
  const at = (list: PubName[]) => (me ? list.findIndex((x) => !x.g && x.n === me) : -1);
  const i = at(e.playing);
  if (i >= 0) {
    const team = !e.teams ? "" : at(e.teams.a.ids) >= 0 ? e.teams.a.name : at(e.teams.b.ids) >= 0 ? e.teams.b.name : "";
    return { k: "in", n: i + 1, team };
  }
  const j = at(e.wait);
  return j >= 0 ? { k: "wait", n: j + 1 } : { k: "out" };
}

/** Oyuncunun kort sırasında oynadığı ve beklediği turlar (1'den); sırada yoksa null. Misafir kayıtları eşleşmez. */
export function mePlan(e: PubEvent, me: string): { play: number[]; rest: number[] } | null {
  if (!e.plan || !me) return null;
  const has = (l: PubName[]) => l.some((x) => !x.g && x.n === me);
  const play: number[] = [], rest: number[] = [];
  e.plan.rounds.forEach((r, i) => {
    if (r.m.some((x) => has(x.a) || has(x.b))) play.push(i + 1);
    else if (has(r.rest)) rest.push(i + 1);
  });
  return play.length || rest.length ? { play, rest } : null;
}
