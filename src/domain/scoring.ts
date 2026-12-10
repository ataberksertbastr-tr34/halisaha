/**
 * Skor tabelası motoru. Oyunun durumu sayı kayıtlarından (pts) her seferinde
 * yeniden hesaplanır; böylece "Geri al" yalnızca son kaydı siler.
 *
 *  - Voleybol (Kural 18.2): her ralli bir sayı, setler 25'e, karar seti 15'e,
 *    en az 2 sayı fark, 3 sette 2 alan kazanır. Servisi ralliyi kazanan atar.
 *  - Ayak tenisi (Kural 19.5): setler 15'e, 2 fark, 3 sette 2.
 *  - Masa tenisi (Kural 20.1, 20.3): oyunlar 11'e, 2 fark; herkes art arda
 *    2 servis atar, 10-10'dan sonra servis her sayıda değişir; bir oyunda ilk
 *    servisi atan, sonraki oyunda ilk servisi karşılar.
 *  - Tenis (Kural 22.3–22.7): oyun 15-30-40, 40-40'ta iki sayı fark; set 6 oyun
 *    ve 2 fark, 6-6'da 7 sayılık tie-break (7-6); kısa sette 4 oyun; maç 3 sette 2;
 *    istenirse üçüncü set yerine 10 sayılık maç tie-break'i. Sayı sayı tutulan maçta
 *    kayıtlar "a"/"b"; maç sonunda girilen set skorları "s6-4". İkisi aynı oyunda
 *    art arda olabilir (önce girilen setler, sonra canlı sayılar).
 *  - Tavla (Kural 21.4): 5 sayıya, mars 2 sayı ("a2").
 */
import type { Game, GameCfg, GameType, Match } from "./types";
import { agreeValue } from "./kinds";
import { uid } from "./text";

export type Side = "a" | "b";
export const other = (x: Side): Side => (x === "a" ? "b" : "a");

export interface GameState {
  /** Biten setler [a, b] */
  sets: [number, number][];
  /** Süren set */
  cur: [number, number];
  setsWon: [number, number];
  done: boolean;
  win: Side | "d" | null;
  /** Servis sırası kimde (servis kuralı yoksa null) */
  server: Side | null;
  /** Süren setin hedefi */
  target: number;
  /** Set/oyun puanı: bir sayı sonra set ya da maç bitebilir */
  point: Side | null;
  /** Tenis maçının canlı ayrıntısı (yalnızca tenis) */
  tn?: TennisLive;
}

/** Tenis: süren oyunun ayrıntısı (Kural 22.3–22.7). */
export interface TennisLive {
  /** Süren oyunun sayıları (normal oyunda 0,1,2,3… = 0,15,30,40; tie-break'te sayı) */
  pts: [number, number];
  /** Tie-break: 6-6'da set tie-break'i ya da üçüncü set yerine maç tie-break'i */
  tb: "" | "set" | "match";
  /** Servisi atan oyuncu (çiftlerde eşler oyunları sırayla atar, Kural 22.5) */
  serverId: string;
  /** Servis kortun hangi yarısından: sağ (r) ya da sol (l) (Kural 22.5) */
  court: "r" | "l";
  /** Son sayıdan sonra taraflar değişmeli (Kural 22.4, 22.7) */
  change: boolean;
  /** Sıradaki sayı maçı, seti ya da karşılayanın oyununu (break) kazandırır */
  mp: Side | null;
  sp: Side | null;
  bp: Side | null;
}

const idx = (x: Side) => (x === "a" ? 0 : 1);

function parsePt(p: string): { side: Side; n: number } | null {
  const side = p[0];
  if (side !== "a" && side !== "b") return null;
  const n = Number(p.slice(1)) || 1;
  return { side, n };
}

/** Setin bitip bitmediği. */
function setOver(cfg: GameCfg, cur: [number, number], target: number, side: Side): boolean {
  if (!target) return false;
  const me = cur[idx(side)], them = cur[idx(other(side))];
  return me >= target && (!cfg.by2 || me - them >= 2);
}

/* ---------- tenis (Kural 22.3–22.4) ---------- */

/** i. set (0'dan) maç tie-break'i mi: üçüncü set yerine 10 sayı (Kural 22.4). */
export function isMatchTiebreak(cfg: GameCfg, i: number): boolean {
  return cfg.bestOf > 1 && i === cfg.bestOf - 1 && cfg.last > 0 && cfg.last !== cfg.to;
}

/**
 * Bitmiş tenis setinin kazananı; set bitmemiş ya da skor kurala uymuyorsa null.
 * Normal set (G = 6, kısa sette 4): G-0 … G-(G-2), (G+1)-(G-1) ya da tie-break ile (G+1)-G.
 * Maç tie-break'i: 10 sayı ve 2 fark (10-8, 11-9, 12-10 …).
 */
export function tennisSetWinner(cfg: GameCfg, i: number, a: number, b: number): Side | null {
  if (a === b || a < 0 || b < 0) return null;
  const hi = Math.max(a, b), lo = Math.min(a, b);
  const side: Side = a > b ? "a" : "b";
  if (isMatchTiebreak(cfg, i)) return (hi === cfg.last && lo <= cfg.last - 2) || (hi > cfg.last && hi - lo === 2) ? side : null;
  const G = cfg.to;
  return (hi === G && lo <= G - 2) || (hi === G + 1 && (lo === G - 1 || lo === G)) ? side : null;
}

/** Sürmekte olan (bitmemiş) setin skoru olabilir mi: 5-4, 6-6, 9-9 … */
export function tennisSetLive(cfg: GameCfg, i: number, a: number, b: number): boolean {
  if (a < 0 || b < 0 || tennisSetWinner(cfg, i, a, b)) return false;
  const hi = Math.max(a, b), lo = Math.min(a, b);
  if (isMatchTiebreak(cfg, i)) return hi < cfg.last || hi - lo <= 1;
  return hi < cfg.to || (hi === cfg.to && lo >= cfg.to - 1);
}

type TennisGame = Pick<Game, "cfg" | "pts" | "first" | "win"> & { a?: string[]; b?: string[] };

/** Tie-break hedefi: set tie-break'i 7, maç tie-break'i anlaşılan sayı (Kural 22.4). */
const TB_TO = 7;

function replayTennis(g: TennisGame, look = true): GameState {
  const cfg = g.cfg;
  const G = cfg.to;
  const need = Math.ceil(Math.max(1, cfg.bestOf) / 2);
  const sets: [number, number][] = [];
  let games: [number, number] = [0, 0];
  let p: [number, number] = [0, 0];
  const won: [number, number] = [0, 0];
  let done = false;
  let win: Side | "d" | null = null;
  /** Servis sırası sayacı: her oyun bir sıra, tie-break de tek oyun sayılır (Kural 22.4–22.5) */
  let turn = 0;
  let change = false;
  const tbKind = (): TennisLive["tb"] => (isMatchTiebreak(cfg, sets.length) ? "match" : games[0] === G && games[1] === G ? "set" : "");
  const endSet = (a: number, b: number, w: Side) => {
    sets.push([a, b]);
    won[idx(w)]++;
    games = [0, 0];
    p = [0, 0];
    if (won[idx(w)] >= need) {
      done = true;
      win = w;
    }
  };
  for (const raw of g.pts) {
    if (done) break;
    const s = /^s(\d+)-(\d+)$/.exec(raw);
    if (s) {
      // Elle girilen set: yalnızca set başında geçerli
      if (games[0] || games[1] || p[0] || p[1]) continue;
      change = false;
      const a = Number(s[1]), b = Number(s[2]);
      const mtb = isMatchTiebreak(cfg, sets.length);
      const w = tennisSetWinner(cfg, sets.length, a, b);
      if (w) {
        turn += mtb ? 1 : a + b;
        endSet(a, b, w);
      } else if (mtb) p = [a, b];
      else {
        games = [a, b];
        turn += a + b;
      }
      continue;
    }
    const pt = parsePt(raw);
    if (!pt) continue;
    const x = idx(pt.side), y = 1 - x;
    change = false;
    const kind = tbKind();
    p[x]++;
    if (kind) {
      const to = kind === "match" ? cfg.last : TB_TO;
      if (p[x] >= to && p[x] - p[y] >= 2) {
        turn++;
        if (kind === "match") endSet(p[0], p[1], pt.side);
        else {
          const gg: [number, number] = [G, G];
          gg[x]++;
          // 13 oyunluk set: tek sayı, taraf değişir (Kural 22.7)
          change = true;
          endSet(gg[0], gg[1], pt.side);
        }
      } else if ((p[0] + p[1]) % 6 === 0) change = true;
      continue;
    }
    if (p[x] >= 4 && p[x] - p[y] >= 2) {
      games[x]++;
      p = [0, 0];
      turn++;
      change = (games[0] + games[1]) % 2 === 1;
      const w = tennisSetWinner(cfg, sets.length, games[0], games[1]);
      if (w) endSet(games[0], games[1], w);
    }
  }
  if (g.win) {
    done = true;
    win = g.win;
  }
  const tb = tbKind();
  const target = tb === "match" ? cfg.last : cfg.to;
  const cur: [number, number] = tb === "match" ? [p[0], p[1]] : games;
  const n = p[0] + p[1];
  const at = turn + (tb ? Math.ceil(n / 2) : 0);
  const server: Side = at % 2 === 0 ? g.first : other(g.first);
  const ids = (server === "a" ? g.a : g.b) || [];
  const tn: TennisLive = { pts: [p[0], p[1]], tb, serverId: ids.length ? ids[Math.floor(at / 2) % ids.length] : "", court: n % 2 === 0 ? "r" : "l", change: change && !done, mp: null, sp: null, bp: null };
  if (look && !done) {
    for (const side of ["a", "b"] as Side[]) {
      const next = replayTennis({ ...g, pts: [...g.pts, side], win: undefined }, false);
      if (next.done && next.win === side) tn.mp = side;
      else if (next.sets.length > sets.length) tn.sp = side;
      else if (!tb && side !== server && next.cur[idx(side)] > games[idx(side)]) tn.bp = side;
    }
  }
  return { sets, cur, setsWon: won, done, win, server: done ? null : server, target, point: tn.mp || tn.sp, tn };
}

/** Tenis sayısının ekranda yazılışı: 0, 15, 30, 40, AV; tie-break'te sayının kendisi. */
export function tennisPointText(tn: TennisLive, adv: string): [string, string] {
  const [a, b] = tn.pts;
  if (tn.tb) return [String(a), String(b)];
  if (a >= 3 && b >= 3) return a === b ? ["40", "40"] : a > b ? [adv, "40"] : ["40", adv];
  const L = ["0", "15", "30", "40"];
  return [L[a], L[b]];
}

/**
 * Maç sonunda girilen set skorlarını yazar (Kural 22.3–22.4). Son set dışındakiler bitmiş
 * geçerli setler olmalı; son set yarım kalabilir (süre bitti, kazanan elle verilir).
 * Hata varsa hatanın türünü ve set sırasını döner, hiçbir şeyi değiştirmez.
 */
export type TennisErr = { err: "set" | "tiebreak" | "extra"; n: number };
export function setTennisSets(g: Game, rows: [number, number][]): TennisErr | null {
  const cfg = g.cfg;
  const need = Math.ceil(Math.max(1, cfg.bestOf) / 2);
  const list = rows.slice();
  while (list.length && !list[list.length - 1][0] && !list[list.length - 1][1]) list.pop();
  const won: [number, number] = [0, 0];
  for (let i = 0; i < list.length; i++) {
    const [a, b] = list[i];
    if (won[0] >= need || won[1] >= need || i >= Math.max(1, cfg.bestOf)) return { err: "extra", n: i + 1 };
    const w = tennisSetWinner(cfg, i, a, b);
    if (w) {
      won[idx(w)]++;
      continue;
    }
    const tb = isMatchTiebreak(cfg, i);
    if (i < list.length - 1) return { err: tb ? "tiebreak" : "set", n: i + 1 };
    if (!tennisSetLive(cfg, i, a, b)) return { err: tb ? "tiebreak" : "set", n: i + 1 };
  }
  // Satırlar ekrandakiyle aynıysa (sayı sayı tutulan maç) kayıtlara dokunma
  const st = replay(g);
  const now = [...st.sets, ...(st.cur[0] || st.cur[1] ? [st.cur] : [])];
  if (now.length === list.length && now.every((r, i) => r[0] === list[i][0] && r[1] === list[i][1])) return null;
  g.pts = list.map(([a, b]) => "s" + a + "-" + b);
  const decided = won[0] >= need || won[1] >= need;
  if (decided) delete g.win;
  g.done = replay(g).done;
  return null;
}

export function replay(g: Pick<Game, "cfg" | "pts" | "first" | "win"> & { type?: GameType; a?: string[]; b?: string[] }): GameState {
  if (g.type === "tennis") return replayTennis(g);
  const cfg = g.cfg;
  const need = Math.ceil(Math.max(1, cfg.bestOf) / 2);
  const sets: [number, number][] = [];
  let cur: [number, number] = [0, 0];
  const won: [number, number] = [0, 0];
  let setFirst: Side = g.first;
  let server: Side = setFirst;
  let done = false;
  let win: Side | "d" | null = null;
  const targetOf = () => (sets.length === Math.max(1, cfg.bestOf) - 1 && cfg.last ? cfg.last : cfg.to);
  for (const raw of g.pts) {
    if (done) break;
    const p = parsePt(raw);
    if (!p) continue;
    cur[idx(p.side)] += p.n;
    if (cfg.serve === "rally") server = p.side;
    if (setOver(cfg, cur, targetOf(), p.side)) {
      sets.push(cur);
      won[idx(p.side)]++;
      cur = [0, 0];
      if (won[idx(p.side)] >= need) {
        done = true;
        win = p.side;
      } else {
        setFirst = other(setFirst);
        server = setFirst;
      }
    }
  }
  if (g.win) {
    done = true;
    win = g.win;
  }
  const target = targetOf();
  let srv: Side | null = null;
  if (!done && cfg.serve === "rally") srv = server;
  if (!done && cfg.serve === "tt") {
    const n = cur[0] + cur[1];
    const deuce = target > 1 && cur[0] >= target - 1 && cur[1] >= target - 1;
    if (deuce) srv = (n - 2 * (target - 1)) % 2 === 0 ? setFirst : other(setFirst);
    else srv = Math.floor(n / 2) % 2 === 0 ? setFirst : other(setFirst);
  }
  let point: Side | null = null;
  if (!done && target) {
    for (const side of ["a", "b"] as Side[]) {
      const next: [number, number] = [cur[0], cur[1]];
      next[idx(side)]++;
      if (setOver(cfg, next, target, side)) point = side;
    }
  }
  return { sets, cur, setsWon: won, done, win, server: srv, target, point };
}

/** Sayı ekler (oyun bitmişse eklemez). */
export function addPoint(g: Game, side: Side, n = 1): boolean {
  if (replay(g).done) return false;
  g.pts.push(n > 1 ? side + n : side);
  g.done = replay(g).done;
  return true;
}

/** Son kaydı geri alır; elle verilen sonucu da kaldırır. */
export function undoPoint(g: Game): boolean {
  if (g.win) {
    delete g.win;
    g.done = replay(g).done;
    return true;
  }
  if (!g.pts.length) return false;
  g.pts.pop();
  g.done = replay(g).done;
  return true;
}

/** Skor özeti: "25-21, 18-25, 15-12" ya da tek sayılı oyunda "5-3". */
export function scoreLine(g: Game): string {
  const st = replay(g);
  if (g.type === "result") return "";
  if (g.type !== "sets" && g.type !== "tennis") {
    const t: [number, number] = st.sets.length ? st.sets[0] : st.cur;
    return t[0] + "-" + t[1];
  }
  const parts = st.sets.map((x) => x[0] + "-" + x[1]);
  // Tenis: süre bitince elle bitirilen maçta yarım kalan set de yazılır (6-4, 3-2)
  if ((!st.done || g.type === "tennis") && (st.cur[0] || st.cur[1])) parts.push(st.cur[0] + "-" + st.cur[1]);
  return parts.join(", ");
}

/** Türe ve ön anlaşmalara göre oyun ayarı. */
export function presetFor(m: Pick<Match, "kind" | "agree">, type: GameType): GameCfg {
  if (type === "tavla") {
    const to = Number(agreeValue(m, "tavla")) || 5;
    return { to, last: to, bestOf: 1, by2: false, serve: "" };
  }
  if (type === "rounds" || type === "result") return { to: 0, last: 0, bestOf: 1, by2: false, serve: "" };
  if (type === "tennis") {
    const f = agreeValue(m, "sets");
    if (f === "bo1") return { to: 6, last: 6, bestOf: 1, by2: true, serve: "" };
    if (f === "bo3m") return { to: 6, last: 10, bestOf: 3, by2: true, serve: "" };
    if (f === "short") return { to: 4, last: 4, bestOf: 3, by2: true, serve: "" };
    return { to: 6, last: 6, bestOf: 3, by2: true, serve: "" };
  }
  switch (m.kind) {
    case "volleyball": {
      const f = agreeValue(m, "fmt");
      if (f === "bo1") return { to: 25, last: 25, bestOf: 1, by2: true, serve: "rally" };
      if (f === "bo3s") return { to: 21, last: 15, bestOf: 3, by2: true, serve: "rally" };
      return { to: 25, last: 15, bestOf: 3, by2: true, serve: "rally" };
    }
    case "footvolley":
      return agreeValue(m, "sets") === "bo1" ? { to: 15, last: 15, bestOf: 1, by2: true, serve: "rally" } : { to: 15, last: 15, bestOf: 3, by2: true, serve: "rally" };
    case "tabletennis": {
      const bo = Number(agreeValue(m, "bo")) === 5 ? 5 : 3;
      return { to: 11, last: 11, bestOf: bo, by2: true, serve: "tt" };
    }
    default:
      return { to: 21, last: 15, bestOf: 3, by2: true, serve: "rally" };
  }
}

export function newGame(m: Pick<Match, "kind" | "agree">, type: GameType, a: string[], b: string[], label: string, at: string, first: Side = "a"): Game {
  return { id: uid(), type, label, a: [...a], b: [...b], cfg: presetFor(m, type), pts: [], first, done: false, at };
}

/** Sonucu doğrudan girilen oyun (masa sonucu, "kazanan kalır" maçı). */
export function resultGame(a: string[], b: string[], win: Side | "d", label: string, at: string): Game {
  return { id: uid(), type: "result", label, a: [...a], b: [...b], cfg: { to: 0, last: 0, bestOf: 1, by2: false, serve: "" }, pts: [], first: "a", win, done: true, at };
}

/** Oyunun kazananı (sayıyla bitmiş ya da elle verilmiş); bitmediyse null. */
export function winnerOf(g: Pick<Game, "cfg" | "pts" | "first" | "win">): Side | "d" | null {
  const st = replay(g);
  return st.done ? st.win : null;
}

/** Etkinliğin takım skoru (oyunlardan): her tarafın kazandığı oyun sayısı. */
export function gamesTally(m: Match): { a: number; b: number } | null {
  const team = (ids: string[], side: string[]) => ids.length && ids.every((id) => side.includes(id)) && side.every((id) => ids.includes(id));
  let a = 0, b = 0, any = false;
  for (const g of m.games || []) {
    const w = winnerOf(g);
    if (!w || w === "d") continue;
    const ga = team(g.a, m.teams.a) && team(g.b, m.teams.b);
    const gb = team(g.a, m.teams.b) && team(g.b, m.teams.a);
    if (!ga && !gb) continue;
    any = true;
    const winA = (w === "a") === ga;
    if (winA) a++;
    else b++;
  }
  return any ? { a, b } : null;
}

/**
 * Kural 3.5 "2 golde bir kaleci değişimi": gol eklenince kalecisi değişmesi gereken takım.
 * Gol yiyen takımın yediği gol 2'nin katına ulaştıysa o takım döner; takımlar kurulmadıysa
 * (golü atan takımsızsa) toplam gol 2'nin katına ulaştığında "both". Anlaşma başkaysa null.
 */
export function keeperRotation(m: Pick<Match, "kind" | "agree" | "teams" | "goals">, scorer: string): Side | "both" | null {
  if (agreeValue(m, "gk") !== "2g") return null;
  const sum = (ids: string[]) => ids.reduce((x, id) => x + (m.goals[id] || 0), 0);
  const side: Side | null = m.teams.a.includes(scorer) ? "a" : m.teams.b.includes(scorer) ? "b" : null;
  if (side) {
    // Golü atan takımın toplamı = rakibin yediği gol
    const conceded = sum(m.teams[side]);
    return conceded > 0 && conceded % 2 === 0 ? other(side) : null;
  }
  const total = Object.values(m.goals).reduce((x, n) => x + (n || 0), 0);
  return total > 0 && total % 2 === 0 ? "both" : null;
}
