/**
 * Tenis kort sırası (Kural 22.1–22.2): kort süresi bekleyenlerle eşit paylaşılır,
 * maçlar seviyeye göre dengelenir, eşler ve rakipler döner.
 */
import { describe, expect, it } from "vitest";
import { capacity, defaultRounds, makePlan, planGameCfg, planPlayers, planPlays, planStale, roundOptions, roundStart } from "../src/domain/courtplan";
import { seeded } from "./helpers/rng";

const ids = (n: number) => Array.from({ length: n }, (_, i) => "p" + i);
const flat = (x: { a: string[]; b: string[] }) => [...x.a, ...x.b];

describe("tur seçenekleri (Kural 22.2)", () => {
  it("kort kapasitesi: çiftlerde kort başına 4, teklerde 2 kişi; yetmeyen kort kullanılmaz", () => {
    expect(capacity(6, 1, 2)).toEqual({ courts: 1, play: 4 });
    expect(capacity(6, 2, 2)).toEqual({ courts: 1, play: 4 });
    expect(capacity(9, 2, 2)).toEqual({ courts: 2, play: 8 });
    expect(capacity(5, 3, 1)).toEqual({ courts: 2, play: 4 });
    expect(capacity(3, 1, 2)).toEqual({ courts: 0, play: 0 });
  });

  it("herkesin eşit oynadığı tur sayısı önerilir; bekleyen varsa tur 20 dakikaya yakın", () => {
    // 5 kişi çiftler, 1 kort, 2 saat: 5 turda herkes 4 tur oynar, 1 tur bekler
    const five = roundOptions(5, 1, 2, 120);
    expect(five.find((o) => o.rounds === 5)).toMatchObject({ slot: 24, min: 4, max: 4, even: true });
    expect(defaultRounds(five, true)).toBe(5);
    // 6 kişi çiftler: 3 turun katları eşit (3 × 40, 6 × 20)
    const six = roundOptions(6, 1, 2, 120);
    expect(six.filter((o) => o.even).map((o) => o.rounds)).toEqual([3, 6, 9]);
    expect(defaultRounds(six, true)).toBe(6);
    // 4 kişi çiftler (bekleyen yok): 30 dakikalık turlar
    expect(defaultRounds(roundOptions(4, 1, 2, 120), false)).toBe(4);
    // Eşit seçenek yoksa en yakın tur süresi, fark en çok bir tur
    const nine = roundOptions(9, 2, 2, 120);
    expect(nine.some((o) => o.even && o.slot >= 15)).toBe(false);
    const r = defaultRounds(nine, true);
    const o = nine.find((x) => x.rounds === r)!;
    expect(o.max - o.min).toBeLessThanOrEqual(1);
    expect(roundOptions(3, 1, 2, 120)).toEqual([]);
  });
});

describe("kort sırası planı (Kural 22.2)", () => {
  it("5 kişi çiftler: herkes 4 tur oynar, herkes bir kez bekler, kimse üst üste beklemez", () => {
    const p = makePlan(ids(5), () => 3, 1, 2, 5, 24, seeded(1));
    expect(p).toMatchObject({ courts: 1, slot: 24, size: 2 });
    expect(p.rounds).toHaveLength(5);
    expect([...planPlays(p).values()]).toEqual([4, 4, 4, 4, 4]);
    expect(p.rounds.map((r) => r.rest.length)).toEqual([1, 1, 1, 1, 1]);
    expect(new Set(p.rounds.map((r) => r.rest[0])).size).toBe(5);
    // Eşler döner: aynı ikili en fazla iki kez eş olur
    const pairs = new Map<string, number>();
    for (const r of p.rounds) for (const x of r.m) for (const side of [x.a, x.b]) {
      const k = side.slice().sort().join("+");
      pairs.set(k, (pairs.get(k) || 0) + 1);
    }
    expect(Math.max(...pairs.values())).toBeLessThanOrEqual(2);
  });

  it("çiftlerde takımlar seviyeye göre dengelenir: iki güçlü aynı tarafta olmaz", () => {
    const rating: Record<string, number> = { p0: 5, p1: 5, p2: 1, p3: 1 };
    const p = makePlan(ids(4), (id) => rating[id], 1, 2, 3, 40, seeded(7));
    for (const r of p.rounds) {
      const [x] = r.m;
      const s = (side: string[]) => side.reduce((t, id) => t + rating[id], 0);
      expect(s(x.a)).toBe(s(x.b));
    }
  });

  it("teklerde iki kort: benzer seviyeler karşılaşır, bekleyenler eşit", () => {
    const rating: Record<string, number> = { p0: 5, p1: 5, p2: 3, p3: 3, p4: 1, p5: 1 };
    const p = makePlan(ids(6), (id) => rating[id], 2, 1, 3, 40, seeded(3));
    expect(p.courts).toBe(2);
    expect([...planPlays(p).values()]).toEqual([2, 2, 2, 2, 2, 2]);
    for (const r of p.rounds) {
      expect(r.m).toHaveLength(2);
      expect(r.rest).toHaveLength(2);
      // Kimse aynı turda iki yerde değil
      const all = [...r.m.flatMap(flat), ...r.rest];
      expect(new Set(all).size).toBe(6);
    }
    // İlk turda oynayan dördü kendi seviyesine en yakın rakiple eşleşir
    const gap = (x: { a: string[]; b: string[] }) => Math.abs(rating[x.a[0]] - rating[x.b[0]]);
    expect(p.rounds[0].m.reduce((t, x) => t + gap(x), 0)).toBeLessThanOrEqual(2);
  });

  it("kort sayısı yetmezse fazlası kullanılmaz; kişi yetmezse plan boş", () => {
    expect(makePlan(ids(4), () => 3, 3, 2, 2, 60, seeded(1)).courts).toBe(1);
    expect(makePlan(ids(3), () => 3, 1, 2, 2, 60, seeded(1)).rounds).toEqual([]);
  });

  it("katılımcı değişince plan eskir; tur saatleri ve maç formatı", () => {
    const p = makePlan(ids(5), () => 3, 1, 2, 5, 24, seeded(2));
    expect(planPlayers(p).sort()).toEqual(ids(5));
    expect(planStale(p, ids(5))).toBe(false);
    expect(planStale(p, ids(6))).toBe(true);
    expect(planStale(p, ids(4))).toBe(true);
    expect([0, 1, 4].map((r) => roundStart({ time: "19:00" }, p, r))).toEqual(["19:00", "19:24", "20:36"]);
    expect(roundStart({ time: "23:50" }, p, 1)).toBe("00:14");
    const agreed = { to: 6, last: 6, bestOf: 3, by2: true, serve: "" as const };
    // Bekleyen var: tek kısa set (4 oyun, 4-4'te tie-break)
    expect(planGameCfg(p, agreed)).toEqual({ to: 4, last: 4, bestOf: 1, by2: true, serve: "" });
    // Herkes oynuyor: anlaşılan format
    const full = makePlan(ids(4), () => 3, 1, 2, 3, 40, seeded(2));
    expect(planGameCfg(full, agreed)).toEqual(agreed);
  });
});
