/**
 * Skor tabelası (voleybol 18.2, ayak tenisi 19.5, masa tenisi 20.1/20.3,
 * tenis 22.3–22.7, tavla 21.4), kura (19.1, 21.1), kazanan kalır (20.7) ve araç paylaşımı (15.8).
 */
import { describe, expect, it } from "vitest";
import { addPoint, gamesTally, isMatchTiebreak, newGame, presetFor, replay, resultGame, scoreLine, setTennisSets, tennisPointText, tennisSetLive, tennisSetWinner, undoPoint, winnerOf, keeperRotation } from "../src/domain/scoring";
import { drawTables, drawTeams, partners, queueResult, startQueue, syncQueue } from "../src/domain/draw";
import { cleanCars, newCar, perHead, seatsLeft, unassigned } from "../src/domain/cars";
import { gameRecord, eventTable } from "../src/domain/stats";
import type { Game } from "../src/domain/types";
import { allIn, match, player, roster, state } from "./helpers/factory";
import { seeded } from "./helpers/rng";

/** "a" ve "b" harflerinden oluşan diziyi sırayla sayı olarak ekler. */
function play(g: Game, seq: string): void {
  for (const ch of seq) addPoint(g, ch as "a" | "b");
}
const times = (ch: string, n: number) => ch.repeat(n);

describe("voleybol (Kural 18.2)", () => {
  const m = match("v", { kind: "volleyball" });
  it("25'lik setler, karar seti 15, 3 sette 2", () => {
    const g = newGame(m, "sets", ["x"], ["y"], "Maç", "2026-10-17");
    expect(g.cfg).toEqual({ to: 25, last: 15, bestOf: 3, by2: true, serve: "rally" });
    play(g, times("a", 25));
    expect(replay(g).sets).toEqual([[25, 0]]);
    play(g, times("b", 25));
    expect(replay(g).setsWon).toEqual([1, 1]);
    expect(replay(g).target).toBe(15);
    play(g, times("a", 14) + times("b", 14));
    expect(replay(g).done).toBe(false);
    play(g, "a");
    expect(replay(g).done).toBe(false); // 15-14: 2 fark yok
    play(g, "a");
    const st = replay(g);
    expect(st.done).toBe(true);
    expect(st.win).toBe("a");
    expect(scoreLine(g)).toBe("25-0, 0-25, 16-14");
    expect(addPoint(g, "b")).toBe(false);
  });
  it("2 fark kuralı: 24-24'ten sonra 26-24", () => {
    const g = newGame(m, "sets", ["x"], ["y"], "Maç", "2026-10-17");
    play(g, times("ab", 24));
    expect(replay(g).cur).toEqual([24, 24]);
    play(g, "a");
    expect(replay(g).point).toBe("a");
    play(g, "a");
    expect(replay(g).sets).toEqual([[26, 24]]);
  });
  it("servisi ralliyi kazanan atar; set puanı uyarısı", () => {
    const g = newGame(m, "sets", ["x"], ["y"], "Maç", "2026-10-17", "b");
    expect(replay(g).server).toBe("b");
    play(g, "a");
    expect(replay(g).server).toBe("a");
    play(g, times("a", 23));
    expect(replay(g).point).toBe("a");
  });
  it("anlaşmaya göre format: 21'lik setler ya da tek set", () => {
    expect(presetFor(match("v", { kind: "volleyball", agree: { fmt: "bo3s" } }), "sets")).toMatchObject({ to: 21, last: 15, bestOf: 3 });
    expect(presetFor(match("v", { kind: "volleyball", agree: { fmt: "bo1" } }), "sets")).toMatchObject({ to: 25, bestOf: 1 });
    expect(presetFor(match("f", { kind: "footvolley" }), "sets")).toMatchObject({ to: 15, by2: true });
  });
  it("geri al son sayıyı siler; elle bitirme de geri alınır", () => {
    const g = newGame(m, "sets", ["x"], ["y"], "Maç", "2026-10-17");
    play(g, "aab");
    undoPoint(g);
    expect(replay(g).cur).toEqual([2, 0]);
    g.win = "b";
    g.done = true;
    expect(winnerOf(g)).toBe("b");
    undoPoint(g);
    expect(winnerOf(g)).toBeNull();
    expect(replay(g).cur).toEqual([2, 0]);
  });
});

describe("masa tenisi (Kural 20.1, 20.3)", () => {
  const m = match("t", { kind: "tabletennis" });
  it("ikişer servis, 10-10'dan sonra her sayıda değişir", () => {
    const g = newGame(m, "sets", ["x"], ["y"], "Maç", "2026-10-17");
    expect(g.cfg).toMatchObject({ to: 11, bestOf: 3, serve: "tt" });
    const servers: string[] = [];
    for (let i = 0; i < 6; i++) {
      servers.push(replay(g).server!);
      addPoint(g, i % 2 ? "b" : "a");
    }
    expect(servers.join("")).toBe("aabbaa");
    const d = newGame(m, "sets", ["x"], ["y"], "Maç", "2026-10-17");
    play(d, times("ab", 10));
    expect(replay(d).cur).toEqual([10, 10]);
    const deuce: string[] = [];
    for (let i = 0; i < 4; i++) {
      deuce.push(replay(d).server!);
      addPoint(d, i % 2 ? "b" : "a");
    }
    expect(deuce.join("")).toBe("abab");
  });
  it("bir oyunda ilk servisi atan sonrakinde karşılar; 5 oyun anlaşması", () => {
    const g = newGame(m, "sets", ["x"], ["y"], "Maç", "2026-10-17");
    play(g, times("a", 11));
    expect(replay(g).server).toBe("b");
    expect(presetFor(match("t", { kind: "tabletennis", agree: { bo: "5" } }), "sets").bestOf).toBe(5);
  });
});

describe("tavla (Kural 21.4)", () => {
  it("5 sayıya, mars 2 sayı", () => {
    const m = match("k", { kind: "kiraathane" });
    const g = newGame(m, "tavla", ["x"], ["y"], "Masa 1", "2026-10-17");
    expect(g.cfg.to).toBe(5);
    addPoint(g, "a", 2);
    addPoint(g, "b");
    addPoint(g, "a", 2);
    expect(replay(g).point).toBe("a");
    addPoint(g, "a");
    expect(winnerOf(g)).toBe("a");
    expect(scoreLine(g)).toBe("5-1");
    expect(presetFor(match("k", { kind: "kiraathane", agree: { tavla: "7" } }), "tavla").to).toBe(7);
  });
});

describe("takım skoru ve kişisel kayıt", () => {
  it("voleybolda oyunlar takım skoruna, kişisel galibiyetlere işlenir", () => {
    const m = match("v", { kind: "volleyball", teams: { a: ["p0", "p1"], b: ["p2", "p3"] } });
    const g1 = newGame(m, "sets", ["p0", "p1"], ["p2", "p3"], "1", "2026-10-17");
    play(g1, times("a", 25) + times("a", 25));
    const g2 = newGame(m, "sets", ["p2", "p3"], ["p0", "p1"], "2", "2026-10-17");
    play(g2, times("a", 25) + times("a", 25));
    m.games = [g1, g2, resultGame(["p0"], ["p2"], "a", "x", "2026-10-17")];
    expect(gamesTally(m)).toEqual({ a: 1, b: 1 });
    expect(gameRecord(m, "p0")).toEqual({ w: 2, l: 1, g: 3 });
  });
  it("etkinlik tablosu: halı saha hariç katılım ve galibiyet", () => {
    const players = roster(4);
    const ev = allIn(match("e", { kind: "kiraathane", status: "played", cap: 0 }), ["p0", "p1", "p2"]);
    ev.games = [resultGame(["p0"], ["p1", "p2"], "a", "Masa 1", "2026-10-17")];
    const fb = allIn(match("m", { status: "played" }), ["p0", "p3"]);
    const s = state(players, [ev, fb]);
    const t = eventTable(s);
    expect(t.map((r) => r.id)).toEqual(["p0", "p1", "p2"]);
    expect(t[0]).toMatchObject({ events: 1, wins: 1, games: 1, byKind: { kiraathane: 1 } });
  });
});

describe("kura (Kural 19.1, 21.1)", () => {
  it("ayak tenisi çiftleri dengeli; artan yedekte", () => {
    const players = [player("a", "A", 5), player("b", "B", 5), player("c", "C", 1), player("d", "D", 1), player("e", "E", 3)];
    const s = state(players);
    const m = allIn(match("f", { kind: "footvolley" }), players.map((p) => p.id));
    const d = drawTeams(s, m, 2, seeded(3));
    expect(d.groups).toHaveLength(3);
    expect(d.groups[2]).toHaveLength(1);
    const sums = d.groups.slice(0, 2).map((g) => g.reduce((t, id) => t + players.find((p) => p.id === id)!.rating, 0));
    expect(Math.abs(sums[0] - sums[1])).toBeLessThanOrEqual(2);
  });
  it("kıraathane: 4'lü masalar, eşli oyunda karşılıklı oturanlar eş", () => {
    const s = state(roster(9));
    const m = allIn(match("k", { kind: "kiraathane" }), s.players.map((p) => p.id));
    const d = drawTables(s, m, "batak", true, seeded(1));
    expect(d.size).toBe(4);
    expect(d.pairs).toBe(true);
    expect(d.groups.map((g) => g.length)).toEqual([4, 4, 1]);
    expect(new Set(d.groups.flat()).size).toBe(9);
    const [x, y] = partners(["a", "b", "c", "d"]);
    expect(x).toEqual(["a", "c"]);
    expect(y).toEqual(["b", "d"]);
    expect(drawTables(s, m, "okey", true, seeded(1)).pairs).toBe(false);
    expect(drawTables(s, m, "tavla", false, seeded(1)).groups[0]).toHaveLength(2);
  });
});

describe("kazanan kalır (Kural 20.7)", () => {
  it("kazanan masada kalır, kaybeden sıranın sonuna; sınırda ikisi de sona", () => {
    let q = startQueue(["a", "b", "c", "d"], seeded(7));
    q = { table: ["a", "b"], order: ["c", "d"], streak: 0 };
    q = queueResult(q, "a", 3);
    expect(q).toEqual({ table: ["a", "c"], order: ["d", "b"], streak: 1 });
    q = queueResult(q, "a", 3);
    expect(q).toEqual({ table: ["a", "d"], order: ["b", "c"], streak: 2 });
    q = queueResult(q, "a", 3);
    expect(q.streak).toBe(0);
    expect(q.table).toEqual(["b", "c"]);
    expect(q.order).toEqual(["d", "a"]);
    q = queueResult(q, "c", 3);
    expect(q).toEqual({ table: ["c", "d"], order: ["a", "b"], streak: 1 });
  });
  it("sınır yoksa seri sürer; ayrılan çıkar, gelen sona eklenir", () => {
    let q = { table: ["a", "b"], order: ["c"], streak: 5 };
    q = queueResult(q, "a", 0);
    expect(q.streak).toBe(6);
    const sy = syncQueue({ table: ["a", "c"], order: ["b"], streak: 6 }, ["a", "b", "e"]);
    expect(sy.table).toEqual(["a", "b"]);
    expect(sy.order).toEqual(["e"]);
    expect(sy.streak).toBe(6); // şampiyon masada, serisi sürer
    expect(syncQueue({ table: ["a", "c"], order: ["b"], streak: 6 }, ["b", "c"]).streak).toBe(0);
  });
});

describe("araç paylaşımı (Kural 15.8)", () => {
  it("masraf araçtakilere eşit bölünür, liraya yukarı yuvarlanır", () => {
    const c = newCar("a", 5);
    c.pax = ["b", "c"];
    c.fuel = 700;
    c.toll = 101;
    expect(perHead(c)).toBe(267);
    expect(seatsLeft(c)).toBe(2);
  });
  it("araçsızlar ve kadrodan çıkanların temizlenmesi", () => {
    const s = state(roster(5));
    const m = allIn(match("e", { kind: "paintball", cap: 12 }), ["p0", "p1", "p2", "p3"]);
    const c1 = newCar("p0");
    c1.pax = ["p1", "p4"];
    const c2 = newCar("p4");
    m.cars = [c1, c2];
    cleanCars(s, m);
    expect(m.cars).toHaveLength(1);
    expect(m.cars[0].pax).toEqual(["p1"]);
    expect(unassigned(s, m)).toEqual(["p2", "p3"]);
  });
});

describe("Kural 3.5: 2 golde bir kaleci değişimi", () => {
  const mk = (goals: Record<string, number>, gk = "2g", teams = { a: ["a1", "a2"], b: ["b1", "b2"] }) => match("m", { agree: { gk }, goals, teams });

  it("gol yiyen takımın yediği gol 2'nin katına ulaşınca o takımın kalecisi döner", () => {
    expect(keeperRotation(mk({ a1: 1 }), "a1")).toBeNull();
    expect(keeperRotation(mk({ a1: 1, a2: 1 }), "a2")).toBe("b");
    expect(keeperRotation(mk({ a1: 2, b1: 1 }), "b1")).toBeNull();
    expect(keeperRotation(mk({ a1: 2, b1: 2 }), "b1")).toBe("a");
    expect(keeperRotation(mk({ a1: 3, b1: 2 }), "a1")).toBeNull();
    expect(keeperRotation(mk({ a1: 4, b1: 2 }), "a1")).toBe("b");
  });

  it("takımlar kurulmadıysa toplam gole bakılır; anlaşma başkaysa hatırlatma yok", () => {
    expect(keeperRotation(mk({ x: 1, y: 1 }, "2g", { a: [], b: [] }), "y")).toBe("both");
    expect(keeperRotation(mk({ a1: 2 }, "10m"), "a1")).toBeNull();
    expect(keeperRotation(mk({ a1: 2 }, "fixed"), "a1")).toBeNull();
  });
});

describe("tenis: set skorları (Kural 22.3–22.4)", () => {
  const ev = (sets?: string) => match("t", { kind: "tennis", agree: sets ? { sets } : {} });
  it("maç formatı ön anlaşmadan: 3 sette 2, maç tie-break'i, tek set, kısa setler", () => {
    expect(presetFor(ev(), "tennis")).toEqual({ to: 6, last: 6, bestOf: 3, by2: true, serve: "" });
    expect(presetFor(ev("bo3m"), "tennis")).toEqual({ to: 6, last: 10, bestOf: 3, by2: true, serve: "" });
    expect(presetFor(ev("bo1"), "tennis")).toEqual({ to: 6, last: 6, bestOf: 1, by2: true, serve: "" });
    expect(presetFor(ev("short"), "tennis")).toEqual({ to: 4, last: 4, bestOf: 3, by2: true, serve: "" });
    const g = newGame(ev("bo3m"), "tennis", ["x"], ["y"], "1. maç", "2026-10-17");
    expect(g.type).toBe("tennis");
    expect([isMatchTiebreak(g.cfg, 1), isMatchTiebreak(g.cfg, 2)]).toEqual([false, true]);
    expect(isMatchTiebreak(presetFor(ev(), "tennis"), 2)).toBe(false);
  });

  it("set 6 oyun ve 2 farkla, 7-5 ya da tie-break ile 7-6 biter; 6-5, 8-6 olamaz", () => {
    const c = presetFor(ev(), "tennis");
    const w = (a: number, b: number) => tennisSetWinner(c, 0, a, b);
    expect([w(6, 0), w(6, 4), w(4, 6), w(7, 5), w(7, 6), w(6, 7)]).toEqual(["a", "a", "b", "a", "a", "b"]);
    expect([w(6, 5), w(6, 6), w(8, 6), w(7, 4), w(5, 3), w(0, 0)]).toEqual([null, null, null, null, null, null]);
    // sürmekte olan set skorları
    expect([tennisSetLive(c, 0, 5, 4), tennisSetLive(c, 0, 6, 5), tennisSetLive(c, 0, 6, 6), tennisSetLive(c, 0, 0, 0)]).toEqual([true, true, true, true]);
    expect([tennisSetLive(c, 0, 6, 3), tennisSetLive(c, 0, 8, 2), tennisSetLive(c, 0, 7, 3)]).toEqual([false, false, false]);
  });

  it("kısa set 4 oyun, 4-4'te tie-break (5-4); maç tie-break'i 10 sayı ve 2 fark", () => {
    const short = presetFor(ev("short"), "tennis");
    expect([4, 5, 5, 6].map((a, i) => tennisSetWinner(short, 0, a, [2, 3, 4, 4][i]))).toEqual(["a", "a", "a", null]);
    const mtb = presetFor(ev("bo3m"), "tennis");
    const tb = (a: number, b: number) => tennisSetWinner(mtb, 2, a, b);
    expect([tb(10, 8), tb(11, 9), tb(12, 10), tb(3, 10)]).toEqual(["a", "a", "a", "b"]);
    expect([tb(10, 9), tb(13, 9), tb(9, 7), tb(7, 5)]).toEqual([null, null, null, null]);
    expect([tennisSetLive(mtb, 2, 9, 9), tennisSetLive(mtb, 2, 11, 10), tennisSetLive(mtb, 2, 12, 9)]).toEqual([true, true, false]);
  });

  it("girilen setlerle kazanan belli olur; skor satırı setleri yazar", () => {
    const g = newGame(ev(), "tennis", ["x"], ["y"], "1. maç", "2026-10-17");
    expect(setTennisSets(g, [[6, 4], [3, 6], [7, 6]])).toBeNull();
    expect(g.pts).toEqual(["s6-4", "s3-6", "s7-6"]);
    expect(replay(g)).toMatchObject({ sets: [[6, 4], [3, 6], [7, 6]], setsWon: [2, 1], done: true, win: "a" });
    expect(g.done).toBe(true);
    expect(winnerOf(g)).toBe("a");
    expect(scoreLine(g)).toBe("6-4, 3-6, 7-6");
    // iki sette biten maç: boş üçüncü satır yok sayılır
    expect(setTennisSets(g, [[2, 6], [4, 6], [0, 0]])).toBeNull();
    expect(g.pts).toEqual(["s2-6", "s4-6"]);
    expect(winnerOf(g)).toBe("b");
    // "Geri al" son seti siler
    undoPoint(g);
    expect([g.pts, g.done]).toEqual([["s2-6"], false]);
  });

  it("kurala uymayan skor hiçbir şeyi değiştirmez ve hangi set olduğunu söyler", () => {
    const g = newGame(ev(), "tennis", ["x"], ["y"], "1. maç", "2026-10-17");
    setTennisSets(g, [[6, 1], [6, 2]]);
    expect(setTennisSets(g, [[6, 5], [6, 3]])).toEqual({ err: "set", n: 1 });
    expect(setTennisSets(g, [[6, 4], [8, 6]])).toEqual({ err: "set", n: 2 });
    expect(setTennisSets(g, [[6, 4], [6, 3], [6, 2]])).toEqual({ err: "extra", n: 3 });
    expect(g.pts).toEqual(["s6-1", "s6-2"]);
    const m = newGame(ev("bo3m"), "tennis", ["x"], ["y"], "2. maç", "2026-10-17");
    expect(setTennisSets(m, [[6, 4], [4, 6], [13, 9]])).toEqual({ err: "tiebreak", n: 3 });
    expect(setTennisSets(m, [[6, 4], [4, 6], [7, 5], [1, 0]])).toEqual({ err: "tiebreak", n: 3 });
    expect(setTennisSets(m, [[6, 4], [4, 6], [10, 8]])).toBeNull();
    expect(scoreLine(m)).toBe("6-4, 4-6, 10-8");
    const one = newGame(ev("bo1"), "tennis", ["x"], ["y"], "3. maç", "2026-10-17");
    expect(setTennisSets(one, [[7, 5]])).toBeNull();
    expect(winnerOf(one)).toBe("a");
    expect(setTennisSets(one, [[6, 4], [6, 4]])).toEqual({ err: "extra", n: 2 });
  });

  it("süre bitince yarım set yazılır, kazanan elle verilir; setler maçı bitirirse elle sonuç kalkar", () => {
    const g = newGame(ev(), "tennis", ["x"], ["y"], "1. maç", "2026-10-17");
    expect(setTennisSets(g, [[6, 4], [3, 2]])).toBeNull();
    expect(replay(g)).toMatchObject({ sets: [[6, 4]], cur: [3, 2], done: false });
    expect(scoreLine(g)).toBe("6-4, 3-2");
    g.win = "a";
    expect(replay(g)).toMatchObject({ done: true, win: "a" });
    expect(scoreLine(g)).toBe("6-4, 3-2");
    // Yarım set ortadaysa (son satır değilse) kabul edilmez
    expect(setTennisSets(g, [[6, 4], [3, 2], [6, 1]])).toEqual({ err: "set", n: 2 });
    expect(setTennisSets(g, [[6, 4], [6, 4]])).toBeNull();
    expect(g.win).toBeUndefined();
    expect(winnerOf(g)).toBe("a");
  });

  it("tenis maçları galibiyet sayısına işlenir", () => {
    const m = allIn(match("t", { kind: "tennis", agree: { fmt: "1" } }), ["p0", "p1"]);
    const g = newGame(m, "tennis", ["p0"], ["p1"], "1. maç", "2026-10-17");
    setTennisSets(g, [[4, 6], [6, 7]]);
    m.games.push(g);
    expect(gameRecord(m, "p1")).toEqual({ w: 1, l: 0, g: 1 });
    expect(gameRecord(m, "p0")).toEqual({ w: 0, l: 1, g: 1 });
  });
});

describe("tenis: canlı skor (Kural 22.3–22.7)", () => {
  const ev = (sets?: string) => match("t", { kind: "tennis", agree: sets ? { sets } : {} });
  const game = (sets?: string, a = ["x"], b = ["y"], first: "a" | "b" = "a") => newGame(ev(sets), "tennis", a, b, "1. maç", "2026-10-17", first);
  const tn = (g: Game) => replay(g).tn!;
  const txt = (g: Game) => tennisPointText(tn(g), "AV").join("-");
  /** side tarafına n oyun kazandırır (her oyun 4 sayı, karşı taraf sayı alamaz). */
  const games = (g: Game, side: "a" | "b", n = 1) => play(g, side.repeat(4 * n));

  it("oyun 15-30-40; 40-40 beraberlikte üst üste iki sayı alan kazanır (22.3)", () => {
    const g = game();
    expect(txt(g)).toBe("0-0");
    const seen: string[] = [];
    for (const ch of "aaabbb") {
      play(g, ch);
      seen.push(txt(g));
    }
    expect(seen).toEqual(["15-0", "30-0", "40-0", "40-15", "40-30", "40-40"]);
    play(g, "a");
    expect(txt(g)).toBe("AV-40");
    play(g, "b");
    expect(txt(g)).toBe("40-40");
    play(g, "b");
    expect(txt(g)).toBe("40-AV");
    play(g, "b");
    expect(replay(g)).toMatchObject({ cur: [0, 1], sets: [] });
    expect(tn(g).pts).toEqual([0, 0]);
    expect(scoreLine(g)).toBe("0-1");
  });

  it("set 6 oyun ve 2 fark; taraflar tek sayılı oyunlardan sonra değişir (22.3, 22.7)", () => {
    const g = game();
    const change: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      games(g, "a");
      change.push(tn(g).change);
    }
    expect(change).toEqual([true, false, true, false]);
    games(g, "b", 4);
    expect(replay(g).cur).toEqual([4, 4]);
    games(g, "a", 2);
    // 6-4: on oyun (çift), taraf değişmez; yeni setin ilk oyunundan sonra değişir
    expect(replay(g)).toMatchObject({ sets: [[6, 4]], cur: [0, 0], setsWon: [1, 0], done: false });
    expect(tn(g).change).toBe(false);
    games(g, "b");
    expect(tn(g).change).toBe(true);
    // 6-5 bitmez, 7-5 biter
    const h = game();
    games(h, "a", 5);
    games(h, "b", 5);
    games(h, "a");
    expect(replay(h).cur).toEqual([6, 5]);
    games(h, "a");
    expect(replay(h).sets).toEqual([[7, 5]]);
  });

  it("servis her oyunda değişir, ilk sayı sağdan, sonra her sayıda taraf değişir (22.5)", () => {
    const g = game(undefined, ["x"], ["y"], "b");
    expect([replay(g).server, tn(g).serverId, tn(g).court]).toEqual(["b", "y", "r"]);
    play(g, "a");
    expect(tn(g).court).toBe("l");
    play(g, "a");
    expect(tn(g).court).toBe("r");
    play(g, "aa");
    expect([replay(g).server, tn(g).serverId, tn(g).court]).toEqual(["a", "x", "r"]);
    // Maç bitince servis gösterilmez
    const one = game("bo1");
    games(one, "a", 6);
    expect(replay(one)).toMatchObject({ done: true, win: "a", server: null });
  });

  it("çiftlerde eşler oyunları sırayla servis atar; sıra elle değiştirilebilir (22.5)", () => {
    const g = game(undefined, ["x1", "x2"], ["y1", "y2"]);
    const order: string[] = [];
    for (let i = 0; i < 5; i++) {
      order.push(tn(g).serverId);
      games(g, i % 2 ? "b" : "a");
    }
    expect(order).toEqual(["x1", "y1", "x2", "y2", "x1"]);
    // Sıradaki (6.) oyunu y1 atar; eşi atacaksa takımın sırası ters çevrilir
    expect(tn(g).serverId).toBe("y1");
    g.b = ["y2", "y1"];
    expect(tn(g).serverId).toBe("y2");
  });

  it("6-6'da 7 sayılık tie-break: servis 1-2-2, 6 sayıda taraf değişir; 7-6 ile set biter (22.4)", () => {
    const g = game();
    for (let i = 0; i < 6; i++) {
      games(g, "a");
      games(g, "b");
    }
    expect(replay(g).cur).toEqual([6, 6]);
    expect(tn(g).tb).toBe("set");
    // 12 oyun oynandı: sırası gelen (a) ilk sayıyı atar, sonra her iki sayıda değişir
    const srv: string[] = [];
    const courts: string[] = [];
    for (const ch of "abab") {
      srv.push(replay(g).server!);
      courts.push(tn(g).court);
      play(g, ch);
    }
    expect(srv).toEqual(["a", "b", "b", "a"]);
    expect(courts).toEqual(["r", "l", "r", "l"]);
    expect(txt(g)).toBe("2-2");
    play(g, "ab");
    expect(tn(g).change).toBe(true);
    play(g, "a");
    expect(tn(g).change).toBe(false);
    play(g, "aa");
    expect(txt(g)).toBe("6-3");
    expect(tn(g).sp).toBe("a");
    play(g, "a");
    expect(replay(g)).toMatchObject({ sets: [[7, 6]], cur: [0, 0] });
    // 13 oyunluk set: taraf değişir; yeni seti tie-break'te ilk sayıyı karşılayan açar
    expect(tn(g).change).toBe(true);
    expect(replay(g).server).toBe("b");
  });

  it("maç tie-break'i 10 sayı ve 2 fark; skor satırına sayıyla yazılır (22.4)", () => {
    const g = game("bo3m");
    games(g, "a", 6);
    games(g, "b", 6);
    expect(tn(g)).toMatchObject({ tb: "match" });
    expect(replay(g).target).toBe(10);
    play(g, times("a", 9) + times("b", 9));
    expect(replay(g).cur).toEqual([9, 9]);
    expect([tn(g).mp, tn(g).sp]).toEqual([null, null]);
    play(g, "a");
    expect(tn(g).mp).toBe("a");
    play(g, "b");
    play(g, "bb");
    expect(replay(g)).toMatchObject({ done: true, win: "b", sets: [[6, 0], [0, 6], [10, 12]] });
    expect(scoreLine(g)).toBe("6-0, 0-6, 10-12");
    expect(addPoint(g, "a")).toBe(false);
  });

  it("kısa setler 4 oyuna, 4-4'te tie-break (22.3)", () => {
    const g = game("short");
    for (let i = 0; i < 4; i++) {
      games(g, "a");
      games(g, "b");
    }
    expect(tn(g).tb).toBe("set");
    play(g, times("b", 7));
    expect(replay(g)).toMatchObject({ sets: [[4, 5]], setsWon: [0, 1] });
  });

  it("maç, set ve break sayısı uyarıları", () => {
    const g = game();
    // İlk oyunda a servis atar; 0-40'ta karşılayan b'nin break sayısı
    play(g, "bbb");
    expect([tn(g).bp, tn(g).sp, tn(g).mp]).toEqual(["b", null, null]);
    // 40-40'ta kimsenin sayısı yok
    play(g, "aaa");
    expect([tn(g).bp, tn(g).sp, tn(g).mp, replay(g).point]).toEqual([null, null, null, null]);
    // Servis atanın oyun sayısı break sayılmaz
    play(g, "a");
    expect(tn(g).bp).toBeNull();
    const s = game();
    games(s, "a", 5);
    play(s, "aaa");
    expect([tn(s).sp, tn(s).bp, replay(s).point]).toEqual(["a", null, "a"]);
    const one = game("bo1");
    games(one, "a", 5);
    play(one, "aaa");
    expect(tn(one).mp).toBe("a");
  });

  it("geri al son sayıyı siler; biten oyun da geri gelir", () => {
    const g = game();
    games(g, "a");
    expect(replay(g).cur).toEqual([1, 0]);
    undoPoint(g);
    expect(replay(g).cur).toEqual([0, 0]);
    expect(txt(g)).toBe("40-0");
  });

  it("elle girilen setlerden sonra canlı sayıyla devam edilir; aynı satırlar süren oyunu silmez", () => {
    const g = game();
    expect(setTennisSets(g, [[6, 4], [6, 6]])).toBeNull();
    expect(tn(g).tb).toBe("set");
    // 6-4 (10 oyun) + 6-6 (12 oyun): sıra a'da
    expect(replay(g).server).toBe("a");
    play(g, times("b", 7));
    expect(replay(g)).toMatchObject({ sets: [[6, 4], [6, 7]], setsWon: [1, 1], done: false });
    play(g, "aa");
    expect(setTennisSets(g, [[6, 4], [6, 7], [0, 0]])).toBeNull();
    expect(g.pts.slice(-2)).toEqual(["a", "a"]);
    expect(txt(g)).toBe("30-0");
    // Değişen satırlar set kaydı olarak yazılır
    expect(setTennisSets(g, [[6, 4], [6, 7], [6, 2]])).toBeNull();
    expect(g.pts).toEqual(["s6-4", "s6-7", "s6-2"]);
    expect(winnerOf(g)).toBe("a");
  });
});
