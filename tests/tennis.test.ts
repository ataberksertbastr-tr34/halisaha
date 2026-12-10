/**
 * Tenis: mesajlar (kort satırı, sonuç ve günün sıralaması), set/oyun sayımı ve tenis tablosu
 * (Kural 22.1–22.4). Uydurma isimler.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { msgInvite, msgResult, msgSquad } from "../src/domain/messages";
import { eventOf } from "../src/domain/calendar";
import { eventMinutes } from "../src/domain/kinds";
import { newGame } from "../src/domain/scoring";
import { tennisRows, tennisTable, tennisTally } from "../src/domain/stats";
import { makeBracket, resolveBracket, setPick } from "../src/domain/bracket";
import { setLang } from "../src/i18n";
import type { Game, Match, State } from "../src/domain/types";
import { makePlan, planGameCfg, slotId } from "../src/domain/courtplan";
import { planCard } from "../src/domain/matchcards";
import { layoutRounds } from "../src/ui/planImage";
import { allIn, match, player, state } from "./helpers/factory";

const players = [player("a", "Ali Deneme"), player("b", "Berk Deneme"), player("c", "Cem Deneme"), player("d", "Doğa Deneme"), player("e", "Ece Deneme")];

function mk(agree: Record<string, string> = {}, extra: Partial<Match> = {}): { s: State; m: Match } {
  const s = state(players);
  s.fields.push({ id: "f1", name: "Deneme Tenis Kulübü", address: "Örnek Mah.", link: "", phone: "", price: 0, lat: null, lng: null } as never);
  const m = allIn(match("t", { kind: "tennis", cap: 6, date: "2026-10-17", time: "19:00", fieldId: "f1", price: 2000, agree, ...extra }), ["a", "b", "c", "d", "e"]);
  s.matches.push(m);
  return { s, m };
}

/** Set skorlarıyla bitmiş tenis maçı (Kural 22.3). */
function played(m: Match, a: string[], b: string[], sets: string[], label = "", last = 0): Game {
  const g = newGame(m, "tennis", a, b, label, m.date);
  if (last) g.cfg = { ...g.cfg, last };
  g.pts = sets.map((x) => "s" + x) as never;
  g.done = true;
  m.games.push(g);
  return g;
}

beforeEach(() => setLang("tr"));

describe("tenis mesajları (Kural 22.1)", () => {
  it("davet ve kesinleşme mesajı kort sayısını ve kort saatini yazar; süre ön anlaşmadan", () => {
    const { s, m } = mk({ courts: "2", hours: "90" });
    expect(msgInvite(s, m)).toContain("\n🕒 2 kort · 19:00–20:30\n");
    expect(msgSquad(s, m)).toContain("\n🕒 2 kort · 19:00–20:30\n");
    m.agree.hours = "180";
    expect(msgInvite(s, m)).toContain("🕒 2 kort · 19:00–22:00");
    expect(eventMinutes(m)).toBe(180);
    const ev = eventOf(s, m, "Tenis");
    expect((ev.end.getTime() - ev.start.getTime()) / 60000).toBe(180);
  });

  it("diğer etkinliklerde kort satırı yok, süre türün süresi", () => {
    const { s, m } = mk();
    m.kind = "paintball";
    expect(msgInvite(s, m)).not.toContain("🕒");
    expect(eventMinutes(m)).toBe(180);
  });

  it("sonuç: maçlar set skoru ve kazananla, iki maçtan sonra günün sıralaması", () => {
    const { s, m } = mk();
    m.status = "played";
    played(m, ["a", "b"], ["c", "d"], ["6-4", "6-3"], "1. maç");
    let txt = msgResult(s, m);
    expect(txt).toContain("🏁 1 maç oynandı\n• 1. maç: Ali & Berk – Cem & Doğa 6-4, 6-3 ✓ Ali & Berk");
    expect(txt).not.toContain("Günün sıralaması");
    played(m, ["a", "c"], ["b", "e"], ["4-6", "7-6", "10-8"], "2. maç", 10);
    txt = msgResult(s, m);
    expect(txt).toContain("• 2. maç: Ali & Cem – Berk & Ece 4-6, 7-6, 10-8 ✓ Ali & Cem");
    expect(txt).toContain("📊 Günün sıralaması\n1. Ali Deneme – 2/2 galibiyet · +5 oyun\n2. Berk Deneme – 1/2 galibiyet · +5 oyun\n3. Cem Deneme – 1/2 galibiyet · −5 oyun\n4. Ece Deneme – 0/1 galibiyet · 0 oyun\n5. Doğa Deneme – 0/1 galibiyet · −5 oyun");
    expect(txt).toContain("Herkese teşekkürler");
  });

  it("sonuç: bitmemiş maç yazılmaz; hiç maç yoksa sonuç satırı düşer", () => {
    const { s, m } = mk();
    m.status = "played";
    m.games.push(newGame(m, "tennis", ["a"], ["b"], "Canlı", m.date));
    expect(msgResult(s, m)).not.toContain("🏁");
  });

  it("turnuvada şampiyon yazılır, sıralama yazılmaz", () => {
    const { s, m } = mk({ fmt: "1", org: "cup" });
    m.status = "played";
    m.bracket = makeBracket([["a"], ["b"]], () => 0);
    const bm = resolveBracket(m.bracket, m.games)[0][0];
    const fin = played(m, bm.a!, bm.b!, ["6-2", "6-1"], "Final");
    setPick(m.bracket, bm, { gid: fin.id });
    const txt = msgResult(s, m);
    const [x, y] = [bm.a![0] === "a" ? "Ali" : "Berk", bm.b![0] === "a" ? "Ali" : "Berk"];
    expect(txt).toContain("• Final: " + x + " – " + y + " 6-2, 6-1 ✓ " + x);
    expect(txt).toContain("👑 Şampiyon: " + x);
    expect(txt).not.toContain("Günün sıralaması");
  });
});

describe("tenis sayımı ve tablosu (Kural 22.3–22.4)", () => {
  it("maç tie-break'i bir set ve bir oyun; süre bitince yarım setin oyunları sayılır", () => {
    const { m } = mk();
    expect(tennisTally(played(m, ["a"], ["b"], ["4-6", "7-6", "10-8"], "", 10))).toEqual({ win: "a", sets: [2, 1], games: [12, 12] });
    const g = newGame(m, "tennis", ["a"], ["b"], "", m.date);
    g.pts = ["s6-4", "s3-2"] as never;
    expect(tennisTally(g)).toBeNull();
    g.win = "a";
    g.done = true;
    expect(tennisTally(g)).toEqual({ win: "a", sets: [1, 0], games: [9, 6] });
    expect(tennisTally({ ...g, type: "sets" })).toBeNull();
  });

  it("tablo: galibiyet, oran, set ve oyun averajı; sezon ve yalnızca oynanmış tenis", () => {
    const { s, m } = mk({ fmt: "1" });
    m.status = "played";
    played(m, ["a"], ["b"], ["6-4", "6-4"]);
    played(m, ["b"], ["c"], ["6-0", "6-0"]);
    played(m, ["c"], ["a"], ["7-5", "6-7", "6-4"]);
    const rows = tennisTable(s, "2026");
    expect(rows.map((r) => [r.name, r.m, r.w, r.l, r.sw, r.sl, r.gw, r.gl])).toEqual([
      // Üçü de 1 galibiyet: set averajı (Ali +1, Berk 0, Cem −1) sıralar
      ["Ali Deneme", 2, 1, 1, 3, 2, 28, 27],
      ["Berk Deneme", 2, 1, 1, 2, 2, 20, 12],
      ["Cem Deneme", 2, 1, 1, 2, 3, 19, 28],
    ]);
    expect(tennisTable(s, "2025")).toEqual([]);
    m.status = "open";
    expect(tennisTable(s)).toEqual([]);
  });

  it("misafir günün sıralamasında görünür, sezon tablosunda görünmez", () => {
    const { s, m } = mk({ fmt: "1" });
    m.status = "played";
    m.guests.push({ ...player("g1", "Misafir Deneme"), host: "a" });
    played(m, ["g1"], ["a"], ["6-1", "6-1"]);
    expect(tennisRows(s, [m]).map((r) => r.name)).toEqual(["Misafir Deneme", "Ali Deneme"]);
    expect(tennisTable(s).map((r) => r.name)).toEqual(["Ali Deneme"]);
  });
});

/** Sabit sıralı rastgelelik: plan her çalıştırmada aynı çıkar. */
function seq(seed = 1): () => number {
  let x = seed;
  return () => ((x = (x * 16807) % 2147483647) - 1) / 2147483646;
}

describe("kort sırası görseli (Kural 22.2)", () => {
  it("plan yoksa görsel yok; varsa turlar, saatler, bekleyenler ve bitmiş maçın skoru", () => {
    const { s, m } = mk({ org: "rot" });
    expect(planCard(s, m)).toBeNull();
    m.plan = makePlan(["a", "b", "c", "d", "e"], () => 3, 1, 2, 5, 24, seq());
    const x = m.plan.rounds[0].m[0];
    const g = played(m, x.a, x.b, ["4-2"]);
    g.cfg = planGameCfg(m.plan, g.cfg);
    g.slot = slotId(0, 0);
    const c = planCard(s, m)!;
    expect(c).toMatchObject({ kicker: "Tenis · 1 kort · 5 tur × 24 dk", title: "Kort sırası", day: "Cumartesi", date: "17 Ekim", time: "19:00", venue: "Deneme Tenis Kulübü", file: "kort-sirasi-2026-10-17.png" });
    expect(c.foot).toBe("Herkes 4 tur oynar · tek kısa set, 4 oyun · Kural 22.2");
    expect(c.rounds.map((r) => [r.head, r.time])).toEqual([["1. tur", "19:00"], ["2. tur", "19:24"], ["3. tur", "19:48"], ["4. tur", "20:12"], ["5. tur", "20:36"]]);
    expect(c.rounds.every((r) => /^Bekler: \S+$/.test(r.rest) && r.matches.length === 1 && r.matches[0].court === "")).toBe(true);
    expect(c.rounds[0].matches[0]).toMatchObject({ score: "4-2", win: "a" });
    expect(c.rounds[0].matches[0].a).toMatch(/^\S+ & \S+$/);
    expect(c.rounds[1].matches[0]).toMatchObject({ score: "", win: null });
    expect(JSON.stringify(c.rounds)).not.toContain("Deneme");
  });

  it("birden çok kortta kort adı yazılır", () => {
    const { s, m } = mk({ org: "rot", fmt: "1", courts: "2" });
    m.plan = makePlan(["a", "b", "c", "d", "e"], () => 3, 2, 1, 4, 30, seq());
    expect(planCard(s, m)!.rounds[0].matches.map((x) => x.court)).toEqual(["1. kort", "2. kort"]);
  });

  it("yerleşim: sığan turların hepsi; sığmayanlar özetlenir, satır en az 24 piksel", () => {
    const r = (n: number, rest: boolean) => ({ head: "", time: "", rest: rest ? "Bekler: X" : "", matches: Array.from({ length: n }, () => ({ court: "", a: "", b: "", score: "", win: null })) });
    expect(layoutRounds(Array.from({ length: 5 }, () => r(1, true)), 560)).toEqual({ k: 5, lineH: 50 });
    expect(layoutRounds(Array.from({ length: 5 }, () => r(2, true)), 560)).toEqual({ k: 5, lineH: (560 - 4 * 12) / 15 });
    const many = layoutRounds(Array.from({ length: 12 }, () => r(2, true)), 560);
    expect(many.k).toBeLessThan(12);
    expect(many.lineH).toBeGreaterThanOrEqual(24);
  });
});
