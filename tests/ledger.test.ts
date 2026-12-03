/** Hesap defteri: kısmi ödeme, FIFO dağıtım, avans, dondurulmuş pay, aylık özet ve kasa. */
import { describe, expect, it } from "vitest";
import { accounts, cashAt, chargeOf, debts, markPaid, monthSummary, newPayment, payHistory, payPre, settleAll, settleId, unmarkPaid } from "../src/domain/ledger";
import type { PayRecord } from "../src/domain/ledger";
import type { State } from "../src/domain/types";
import { addDays } from "../src/domain/dates";
import { seeded } from "./helpers/rng";
import { billOf, freezeBill } from "../src/domain/money";
import { allIn, match, roster, state } from "./helpers/factory";

const TODAY = "2026-10-20";

/** 4 kişilik (1+1 format → kontenjan 4), 400 TL'lik, kişi başı 100 TL maçlar. */
function setup() {
  const ps = roster(4);
  const ids = ps.map((p) => p.id);
  const m1 = allIn(match("m1", { date: "2026-10-01", price: 400, format: 1, status: "played" }), ids);
  const m2 = allIn(match("m2", { date: "2026-10-08", price: 400, format: 1, status: "played" }), ids);
  const m3 = allIn(match("m3", { date: "2026-10-27", price: 400, format: 1, status: "open" }), ids);
  const s = state(ps, [m1, m2, m3], { round: false, gkFree: false });
  [m1, m2].forEach((m) => freezeBill(s, m));
  return { s, m1, m2, m3 };
}

describe("hesap defteri", () => {
  it("ödeme yoksa vadesi gelen iki maç borç, yaklaşan maç borç değil", () => {
    const { s } = setup();
    const a = accounts(s, TODAY).get("p0")!;
    expect(a.charges.map((c) => [c.mid, c.amount, c.due])).toEqual([["m1", 100, true], ["m2", 100, true], ["m3", 100, false]]);
    expect(a.owed).toBe(200);
    expect(a.owedCount).toBe(2);
    expect(a.balance).toBe(-200);
  });

  it("kısmi ödeme en eski borca yazılır", () => {
    const { s } = setup();
    s.payments.push(newPayment("p0", 150, "2026-10-10"));
    const a = accounts(s, TODAY).get("p0")!;
    expect(a.charges.map((c) => [c.mid, c.paid, c.status])).toEqual([["m1", 100, "paid"], ["m2", 50, "partial"], ["m3", 0, "unpaid"]]);
    expect(a.owed).toBe(50);
    expect(a.owedCount).toBe(1);
  });

  it("maça yazılmış ödeme önce o maçı kapatır; fazlası havuza gider", () => {
    const { s } = setup();
    s.payments.push(newPayment("p0", 130, "2026-10-10", "m2"));
    const a = accounts(s, TODAY).get("p0")!;
    expect(a.charges.find((c) => c.mid === "m2")!.status).toBe("paid");
    expect(a.charges.find((c) => c.mid === "m1")!.paid).toBe(30);
    expect(a.owed).toBe(70);
  });

  it("fazla ödeme önce yaklaşan maça, sonra avansa kalır", () => {
    const { s } = setup();
    s.payments.push(newPayment("p0", 350, "2026-10-10"));
    const a = accounts(s, TODAY).get("p0")!;
    expect(a.charges.every((c) => c.status === "paid")).toBe(true);
    expect(a.credit).toBe(50);
    expect(a.balance).toBe(50);
    expect(debts(s, TODAY).find((d) => d.id === "p0")).toBeUndefined();
  });

  it("'Ödedi' kalan payı o maça yazar; geri alınınca kaldırılır", () => {
    const { s, m2 } = setup();
    s.payments.push(newPayment("p1", 40, "2026-10-09", "m2"));
    markPaid(s, m2, "p1", TODAY);
    expect(chargeOf(s, m2, "p1", TODAY)!.status).toBe("paid");
    expect(s.payments.filter((p) => p.pid === "p1").map((p) => p.amount)).toEqual([40, 60]);
    expect(unmarkPaid(s, m2, "p1")).toBe(true);
    expect(chargeOf(s, m2, "p1", TODAY)!.status).toBe("unpaid");
  });

  it("'Ödedi' kaydının kimliği borçtan türetilir (iki cihazda basılırsa tek kayıt); pay artarsa aynı kayıt büyür", () => {
    const { s, m2 } = setup();
    markPaid(s, m2, "p1", TODAY);
    expect(s.payments.map((p) => [p.id, p.amount])).toEqual([[settleId("p1", "m2"), 100]]);
    s.payments[0].amount = 60; // eski pay; sonra pay arttı gibi
    markPaid(s, m2, "p1", TODAY);
    expect(s.payments.map((p) => [p.id, p.amount])).toEqual([[settleId("p1", "m2"), 100]]);
    expect(settleAll(s, "p2", TODAY)).toBe(200);
    expect(s.payments.filter((p) => p.pid === "p2").map((p) => p.id).sort()).toEqual([settleId("p2", "m1"), settleId("p2", "m2")].sort());
  });

  it("genel ödemeden karşılanan pay maç üzerinden kaldırılamaz", () => {
    const { s, m1 } = setup();
    s.payments.push(newPayment("p2", 100, "2026-10-02"));
    expect(chargeOf(s, m1, "p2", TODAY)!.status).toBe("paid");
    expect(unmarkPaid(s, m1, "p2")).toBe(false);
  });

  it("'Ödendi say' vadesi gelen tüm ödenmemiş payları kapatır, yaklaşanı bırakır", () => {
    const { s } = setup();
    s.payments.push(newPayment("p3", 30, "2026-10-02"));
    expect(settleAll(s, "p3", TODAY)).toBe(170);
    const a = accounts(s, TODAY).get("p3")!;
    expect(a.owed).toBe(0);
    expect(a.charges.find((c) => c.mid === "m3")!.status).toBe("unpaid");
  });

  it("maç bitince donan pay, ayar değişince değişmez (geçmiş bozulmaz)", () => {
    const { s, m1 } = setup();
    s.settings.round = true;
    s.settings.gkFree = true;
    s.players[0].pos = "GK";
    expect(billOf(s, m1)).toEqual({ payers: ["p0", "p1", "p2", "p3"], share: 100 });
    markPaid(s, m1, "p1", TODAY);
    expect(chargeOf(s, m1, "p1", TODAY)!.status).toBe("paid");
  });

  it("iptal edilen maçın ödemesi avansa döner (Kural 1.9)", () => {
    const { s, m3 } = setup();
    s.payments.push(newPayment("p0", 100, "2026-10-21", "m3"));
    m3.status = "cancelled";
    const a = accounts(s, TODAY).get("p0")!;
    expect(a.charges.map((c) => c.mid)).toEqual(["m1", "m2"]);
    expect(a.owed).toBe(100); // m3 ödemesi m1'i kapattı
  });

  it("avans iadesi (eksi ödeme) avansı sıfırlar, borç doğurmaz", () => {
    const { s } = setup();
    s.payments.push(newPayment("p0", 350, "2026-10-10"));
    s.payments.push(newPayment("p0", -50, "2026-10-11", undefined, "İade"));
    const a = accounts(s, TODAY).get("p0")!;
    expect(a.credit).toBe(0);
    expect(a.owed).toBe(0);
    expect(a.paidTotal).toBe(300);
  });

  it("misafirin hesabı da tutulur, getireni bilinir", () => {
    const m = allIn(match("m", { date: "2026-10-01", price: 300, format: 1, status: "played" }), ["p0", "g1"]);
    m.guests = [{ id: "g1", name: "Misafir Mert", rating: 3, pos: "", host: "p0" }];
    const s = state(roster(1), [m], { round: false });
    const d = debts(s, TODAY).find((x) => x.id === "g1")!;
    expect(d.total).toBe(150);
    expect(d.host).toBe("p0");
    expect(d.name).toBe("Misafir Mert");
  });
});

describe("silinen oyuncu", () => {
  it("hesap listesinden çıkar, ödemesi kasada kalır", () => {
    const { s } = setup();
    s.payments.push(newPayment("p0", 100, "2026-10-10"));
    s.players = s.players.filter((p) => p.id !== "p0");
    expect(accounts(s, TODAY).has("p0")).toBe(false);
    expect(debts(s, TODAY).some((d) => d.id === "p0")).toBe(false);
    expect(cashAt(s)).toBe(100 - 800);
  });
});

describe("aylık özet ve kasa", () => {
  it("tahsilat, saha ücreti, gider ve kasa", () => {
    const { s } = setup();
    s.payments.push(newPayment("p0", 200, "2026-10-10"), newPayment("p1", 100, "2026-10-10"), newPayment("p2", 100, "2026-11-02"));
    s.expenses.push({ id: "e1", at: "2026-10-15", amount: 250, cat: "ball", note: "Yeni top" });
    const oct = monthSummary(s, "2026-10");
    expect(oct.played).toBe(2);
    expect(oct.fieldCost).toBe(800);
    expect(oct.billed).toBe(800);
    expect(oct.collected).toBe(300);
    expect(oct.expenses).toBe(250);
    expect(oct.cash).toBe(300 - 800 - 250);
    expect(cashAt(s)).toBe(400 - 800 - 250);
  });

  it("yuvarlama fazlası kasada birikir (Kural 2.2)", () => {
    const ps = roster(3);
    const m = allIn(match("m", { date: "2026-10-01", price: 1000, format: 1, status: "played" }), ps.map((p) => p.id));
    const s = state(ps, [m], { round: true, gkFree: false });
    freezeBill(s, m);
    expect(billOf(s, m).share).toBe(335);
    ps.forEach((p) => markPaid(s, m, p.id, "2026-10-01"));
    expect(cashAt(s)).toBe(5);
  });
});

describe("ödeme düzeni (Kural 2.4: ödemeyi sürekli geciktiren)", () => {
  // m1 1 Ekim, m2 8 Ekim (oynandı), m3 27 Ekim (açık); kişi başı 100 ₺; bugün 20 Ekim
  const late = (s: ReturnType<typeof setup>["s"], pid = "p0") => payHistory(s, pid, TODAY).map((r) => [r.mid, r.paidAt, r.late]);

  it("maç günü ya da ertesi gün işaretlenen ödeme zamanında; günler sonra ödenen ve hâlâ ödenmeyen geç", () => {
    const { s, m1, m2 } = setup();
    markPaid(s, m1, "p0", "2026-10-02");
    expect(late(s)).toEqual([["m1", "2026-10-02", false], ["m2", null, true]]);
    markPaid(s, m2, "p0", "2026-10-15");
    expect(late(s)).toEqual([["m1", "2026-10-02", false], ["m2", "2026-10-15", true]]);
  });

  it("kısmi ödemede pay kalanı ödendiği gün kapanmış sayılır", () => {
    const { s } = setup();
    s.payments.push(newPayment("p0", 50, "2026-10-01", "m1"), newPayment("p0", 50, "2026-10-09", "m1"));
    expect(late(s)[0]).toEqual(["m1", "2026-10-09", true]);
  });

  it("genel ödeme en eski borçtan başlar; maçtan önce yapılan ödeme (avans) zamanında", () => {
    const { s } = setup();
    s.payments.push(newPayment("p0", 150, "2026-09-28"), newPayment("p0", 50, "2026-10-09"));
    // 150 ₺ avans: m1 tamamen (1 Ekim'de), m2'nin yarısı; kalan 50 ₺ 9 Ekim'de → m2 zamanında
    expect(late(s)).toEqual([["m1", "2026-10-01", false], ["m2", "2026-10-09", false]]);
  });

  it("yalnızca son 90 gün, yalnızca ödeyenler; muaf ve ödemeyen listesinde olmayan sayılmaz", () => {
    const { s, m1 } = setup();
    expect(payHistory(s, "p0", "2027-01-05").map((r) => r.mid)).toEqual(["m2"]);
    m1.bill = { payers: ["p1", "p2", "p3"], share: 100 };
    expect(payHistory(s, "p0", TODAY).map((r) => r.mid)).toEqual(["m2"]);
  });

  it("henüz oynanmamış maça yazılan ödeme o maça sayılır, eski borcu kapatmaz", () => {
    const { s } = setup();
    s.payments.push(newPayment("p0", 100, "2026-10-15", "m3"));
    expect(late(s)).toEqual([["m1", null, true], ["m2", null, true]]);
  });

  it("ek borca yazılan ödeme maç payını kapatmaz", () => {
    const { s } = setup();
    s.charges.push({ id: "x1", pid: "p0", amount: 80, at: "2026-10-02", note: "Zarar" });
    s.payments.push(newPayment("p0", 80, "2026-10-02", undefined, undefined, "x1"));
    expect(late(s)).toEqual([["m1", null, true], ["m2", null, true]]);
  });

  /** Hızlandırmadan önceki dağıtımın birebir kopyası (havuz her ödemede iki filtreyle kurulurdu). */
  function reference(s: State, pid: string, today: string, days = 90, grace = 2): PayRecord[] {
    type Due = { mid: string; date: string; left: number; paidAt: string | null; played: boolean };
    const r2 = (n: number) => Math.round(n * 100) / 100, EPS = 0.005;
    const diff = (a: string, b: string) => Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(b + "T12:00:00Z")) / 86400000);
    const dues: Due[] = [];
    for (const m of s.matches) {
      const { payers, share } = billOf(s, m);
      if (share > 0 && payers.includes(pid)) dues.push({ mid: m.id, date: m.date, left: share, paidAt: null, played: m.status === "played" });
    }
    dues.sort((a, b) => a.date.localeCompare(b.date) || a.mid.localeCompare(b.mid));
    const extra = new Map(s.charges.filter((c) => c.pid === pid).map((c) => [c.id, c.amount]));
    const pays = s.payments.filter((p) => p.pid === pid).slice().sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
    let pool = 0;
    const pay = (d: Due, amt: number, at: string): number => {
      const take = Math.min(d.left, amt);
      d.left = r2(d.left - take);
      if (d.left <= EPS && !d.paidAt) d.paidAt = at;
      return r2(amt - take);
    };
    for (const p of pays) {
      let amt = p.amount;
      if (p.cid && extra.has(p.cid)) {
        const need = extra.get(p.cid)!;
        const take = Math.min(need, amt);
        extra.set(p.cid, r2(need - take));
        amt = r2(amt - take);
      } else if (p.mid) {
        const d = dues.find((x) => x.mid === p.mid);
        if (d) amt = pay(d, amt, p.at);
      }
      pool = r2(pool + amt);
      for (const d of [...dues.filter((x) => x.date <= p.at), ...dues.filter((x) => x.date > p.at)]) {
        if (pool <= EPS) break;
        if (d.left > EPS) pool = pay(d, pool, p.at < d.date ? d.date : p.at);
      }
    }
    return dues.filter((d) => d.played && diff(today, d.date) <= days).map((d) => ({ mid: d.mid, date: d.date, paidAt: d.paidAt, late: d.paidAt ? diff(d.paidAt, d.date) > grace : diff(today, d.date) > grace }));
  }

  it("hızlandırılmış dağıtım eskisiyle birebir aynı: rastgele kısmi, fazla, avans, maça ve ek borca yazılan ödemeler", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const r = seeded(seed);
      const ps = roster(5);
      const ms = Array.from({ length: 24 }, (_, i) => {
        const date = addDays("2026-06-02", i * 4 + Math.floor(r() * 3));
        const m = allIn(match("m" + i, { date, price: 500, format: 2, status: r() < 0.1 ? "cancelled" : date < "2026-09-01" ? "played" : "open" }), ps.map((p) => p.id));
        return m;
      });
      const s = state(ps, ms, { round: r() < 0.5, gkFree: false });
      ms.filter((m) => m.status === "played" && r() < 0.7).forEach((m) => freezeBill(s, m));
      s.charges.push({ id: "c1", pid: "p0", amount: 120, at: "2026-07-01", note: "" });
      for (let k = 0; k < 90; k++) {
        const pid = "p" + Math.floor(r() * 5);
        const at = addDays("2026-05-25", Math.floor(r() * 110));
        const amount = [50, 100, 125, 150, 250, 400][Math.floor(r() * 6)];
        const x = r();
        s.payments.push(newPayment(pid, amount, at, x < 0.45 ? ms[Math.floor(r() * ms.length)].id : undefined, undefined, x > 0.93 && pid === "p0" ? "c1" : undefined));
      }
      const pre = payPre(s);
      for (const p of ps) {
        const want = reference(s, p.id, "2026-09-05");
        expect(payHistory(s, p.id, "2026-09-05"), "tohum " + seed).toEqual(want);
        expect(payHistory(s, p.id, "2026-09-05", 90, 2, pre), "tohum " + seed + " (hazır)").toEqual(want);
      }
    }
  });
});
