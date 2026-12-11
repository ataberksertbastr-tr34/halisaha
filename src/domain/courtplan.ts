/**
 * Tenis kort sırası — Kural 22.2: "Kort sayısından fazla katılımcı varsa kort süresi
 * bekleyenlerle eşit paylaşılır ve maçlar kısa formatta oynanır." Kort sayısı ve kort
 * süresi duyuruda belirtilir (Kural 22.1, ön anlaşmalar).
 *
 *  - Kort süresi eşit turlara bölünür. Tur sayısı, mümkünse herkesin aynı sayıda tur
 *    oynayacağı biçimde seçilir (tur × kortta oynayan, katılımcı sayısına bölünür).
 *  - Her turda en az oynamış olanlar oynar; eşitlikte bir önceki turda bekleyen önce
 *    girer, böylece kimse üst üste beklemez (bekleyen sayısı oynayandan azsa).
 *  - Turdaki maçlar seviyeye göre dengelenir (çiftlerde iki takımın seviye toplamı,
 *    teklerde iki oyuncunun seviyesi birbirine yakın); aynı eşle ya da aynı rakiple
 *    tekrar eşleşmek pahalı sayılır, eşler ve rakipler döner.
 *  - Bekleyen varsa maçlar tek kısa set oynanır (4 oyun, 4-4'te tie-break, Kural 22.3);
 *    herkes her turda oynuyorsa ön anlaşmadaki maç formatı geçerlidir.
 */
import type { CourtPlan, Game, GameCfg, Match } from "./types";
import { shuffle, type Rng } from "./teams";

export interface RoundOpt {
  rounds: number;
  /** Tur süresi (dk) */
  slot: number;
  /** Bir kişinin oynayacağı en az / en çok tur */
  min: number;
  max: number;
  /** Herkes aynı sayıda tur oynar */
  even: boolean;
}

/** Aynı anda kortta olabilecek kişi sayısı ve kullanılacak kort sayısı. */
export function capacity(n: number, courts: number, size: number): { courts: number; play: number } {
  const c = Math.max(0, Math.min(Math.round(courts), Math.floor(n / (2 * size))));
  return { courts: c, play: c * 2 * size };
}

/** Tur seçenekleri (tur süresi 12–60 dk). */
export function roundOptions(n: number, courts: number, size: number, minutes: number): RoundOpt[] {
  const { play } = capacity(n, courts, size);
  if (!play || minutes <= 0) return [];
  const out: RoundOpt[] = [];
  for (let r = 1; r <= Math.floor(minutes / 12); r++) {
    const slot = Math.floor(minutes / r);
    if (slot > 60) continue;
    const total = r * play;
    out.push({ rounds: r, slot, min: Math.floor(total / n), max: Math.ceil(total / n), even: total % n === 0 });
  }
  return out;
}

/**
 * Önerilen tur sayısı: herkesin eşit oynadığı seçeneklerden tur süresi hedefe en yakın
 * olan (bekleyen varsa kısa format için 20 dk, yoksa 30 dk); eşitlikte uzun tur.
 */
export function defaultRounds(opts: RoundOpt[], waiting: boolean): number {
  if (!opts.length) return 0;
  const target = waiting ? 20 : 30;
  const even = opts.filter((o) => o.even);
  const comfy = even.filter((o) => o.slot >= 15);
  const pool = comfy.length ? comfy : even.length ? even : opts;
  let best = pool[0];
  for (const o of pool) {
    const d = Math.abs(o.slot - target), bd = Math.abs(best.slot - target);
    if (d < bd || (d === bd && o.slot > best.slot)) best = o;
  }
  return best.rounds;
}

const pairKey = (x: string, y: string) => (x < y ? x + "|" + y : y + "|" + x);

/** Kort sırasını kurar. */
export function makePlan(ids: string[], rating: (id: string) => number, courts: number, size: number, rounds: number, slot: number, rng: Rng = Math.random): CourtPlan {
  const sz = size === 2 ? 2 : 1;
  const cap = capacity(ids.length, courts, sz);
  const plan: CourtPlan = { courts: cap.courts, slot, size: sz, rounds: [] };
  if (!cap.play) return plan;
  const played = new Map(ids.map((id) => [id, 0]));
  const lastRest = new Map(ids.map((id) => [id, -1]));
  const partners = new Map<string, number>();
  const opponents = new Map<string, number>();
  const cnt = (mp: Map<string, number>, x: string, y: string) => mp.get(pairKey(x, y)) || 0;
  const bump = (mp: Map<string, number>, x: string, y: string) => mp.set(pairKey(x, y), cnt(mp, x, y) + 1);
  const sum = (xs: string[]) => xs.reduce((t, id) => t + rating(id), 0);
  /** Bir kortta en iyi taraf bölüşümü ve maliyeti. */
  const court = (g: string[]): { a: string[]; b: string[]; cost: number } => {
    const splits: [string[], string[]][] = sz === 1 ? [[[g[0]], [g[1]]]] : [[[g[0], g[1]], [g[2], g[3]]], [[g[0], g[2]], [g[1], g[3]]], [[g[0], g[3]], [g[1], g[2]]]];
    let best = { a: splits[0][0], b: splits[0][1], cost: Infinity };
    for (const [a, b] of splits) {
      const diff = sum(a) - sum(b);
      let cost = diff * diff;
      if (sz === 2) cost += 4 * (cnt(partners, a[0], a[1]) + cnt(partners, b[0], b[1]));
      for (const x of a) for (const y of b) cost += (sz === 1 ? 3 : 1) * cnt(opponents, x, y);
      if (cost < best.cost) best = { a, b, cost };
    }
    return best;
  };
  for (let r = 0; r < rounds; r++) {
    let pick: { m: { a: string[]; b: string[] }[]; rest: string[]; cost: number } | null = null;
    for (let trial = 0; trial < 60; trial++) {
      // Önce en az oynayan, eşitlikte az önce bekleyen; kalan eşitlik her denemede rastgele
      const tie = new Map(shuffle(ids.slice(), rng).map((id, i) => [id, i]));
      const order = ids.slice().sort((x, y) => played.get(x)! - played.get(y)! || lastRest.get(y)! - lastRest.get(x)! || tie.get(x)! - tie.get(y)!);
      const playing = shuffle(order.slice(0, cap.play), rng);
      const rest = order.slice(cap.play);
      const ms: { a: string[]; b: string[] }[] = [];
      let cost = 0;
      for (let c = 0; c < cap.courts; c++) {
        const best = court(playing.slice(c * 2 * sz, (c + 1) * 2 * sz));
        ms.push({ a: best.a, b: best.b });
        cost += best.cost;
      }
      if (!pick || cost < pick.cost) pick = { m: ms, rest, cost };
      if (cost === 0) break;
    }
    for (const x of pick!.m) {
      for (const id of [...x.a, ...x.b]) played.set(id, played.get(id)! + 1);
      if (sz === 2) {
        bump(partners, x.a[0], x.a[1]);
        bump(partners, x.b[0], x.b[1]);
      }
      for (const p of x.a) for (const q of x.b) bump(opponents, p, q);
    }
    for (const id of pick!.rest) lastRest.set(id, r);
    plan.rounds.push({ m: pick!.m, rest: pick!.rest });
  }
  return plan;
}

/** Plandaki herkes. */
export function planPlayers(p: CourtPlan): string[] {
  const out = new Set<string>();
  for (const r of p.rounds) {
    for (const x of r.m) [...x.a, ...x.b].forEach((id) => out.add(id));
    r.rest.forEach((id) => out.add(id));
  }
  return [...out];
}

/** Kişi başı oynanan tur sayısı. */
export function planPlays(p: CourtPlan): Map<string, number> {
  const out = new Map(planPlayers(p).map((id) => [id, 0]));
  for (const r of p.rounds) for (const x of r.m) for (const id of [...x.a, ...x.b]) out.set(id, (out.get(id) || 0) + 1);
  return out;
}

/** Katılımcılar plan kurulduktan sonra değişti mi (gelen ya da ayrılan var). */
export function planStale(p: CourtPlan, ids: string[]): boolean {
  const have = new Set(planPlayers(p));
  return have.size !== ids.length || ids.some((id) => !have.has(id));
}

/** Bekleyen var mı (kısa format, Kural 22.2). */
export const planWaits = (p: CourtPlan): boolean => p.rounds.some((r) => r.rest.length > 0);

/** Kort sırasındaki maçın formatı: bekleyen varsa tek kısa set (Kural 22.2–22.3). */
export function planGameCfg(p: CourtPlan, agreed: GameCfg): GameCfg {
  return planWaits(p) ? { to: 4, last: 4, bestOf: 1, by2: true, serve: "" } : { ...agreed };
}

/** Turun başlangıç saati: "19:00" + r × tur süresi. */
export function roundStart(m: Pick<Match, "time">, p: CourtPlan, r: number): string {
  const [h, mm] = (m.time || "00:00").split(":").map(Number);
  const t = ((h || 0) * 60 + (mm || 0) + r * p.slot) % (24 * 60);
  return String(Math.floor(t / 60)).padStart(2, "0") + ":" + String(t % 60).padStart(2, "0");
}

export const slotId = (r: number, i: number): string => r + "-" + i;

/** Turdaki maça bağlı oyun (yeri ve tarafları planla aynı); plan yeniden çıkarıldıysa eski oyun bağlanmaz. */
export function planGame(m: Pick<Match, "plan" | "games">, r: number, i: number): Game | undefined {
  const x = m.plan?.rounds[r]?.m[i];
  if (!x) return undefined;
  const same = (p: string[], q: string[]) => p.length === q.length && p.every((id) => q.includes(id));
  return m.games.find((g) => g.slot === slotId(r, i) && same(g.a, x.a) && same(g.b, x.b));
}

/** Kort sırasının imzası: paylaşılan sıra değişti mi (oyuncu sayfası yalnızca paylaşıldığı gibiyse gösterir). */
export function planSig(p: CourtPlan): number {
  const str = p.courts + "/" + p.slot + "/" + p.rounds.map((r) => r.m.map((x) => x.a.join(",") + "-" + x.b.join(",")).join(";") + "|" + r.rest.join(",")).join("/");
  let h = 7;
  for (let i = 0; i < str.length; i++) h = (Math.imul(h, 31) + str.charCodeAt(i)) | 0;
  return (h >>> 0) + 1;
}
