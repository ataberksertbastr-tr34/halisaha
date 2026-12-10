/** Cihazlar arası eşitleme: 3 yönlü birleştirme (merge3) ve uzlaştırma. Tüm isimler uydurmadır. */
import { describe, expect, it } from "vitest";
import { merge3, reconcile } from "../src/sync/merge";
import { BackupError, migrate, normalize } from "../src/domain/migrate";
import { ensureUpcoming } from "../src/domain/schedule";
import { lineup, materializeOrder, setAtt } from "../src/domain/lineup";
import { billOf, freezeBill } from "../src/domain/money";
import { accounts, cashAt, markPaid, settleId } from "../src/domain/ledger";
import { swapPlayers } from "../src/domain/teams";
import { addInfraction } from "../src/domain/discipline";
import type { Att, CourtPlan, Game, LogEntry, Match, Payment, State } from "../src/domain/types";
import { SCHEMA_VERSION } from "../src/domain/schema";
import { attSnapshot, logChanges } from "../src/domain/attlog";
import { allIn, match, player, roster, state } from "./helpers/factory";
import { seeded } from "./helpers/rng";

const T0 = 1_000, TL = 2_000, TR = 3_000;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Ortak başlangıç: 4 oyuncu, p0 ve p1 "Var" yazılmış bir maç. */
function base(): State {
  const m = allIn(match("m1"), ["p0", "p1"]);
  const s = migrate(state(roster(4), [m]));
  s.updatedAt = T0;
  return s;
}

/** Cihaz kopyası: base'in kopyası, kendi değişiklik zamanıyla. */
function fork(s: State, t: number): State {
  const c = clone(s);
  c.updatedAt = t;
  return c;
}

const pay = (id: string, pid: string, mid = "m1"): Payment => ({ id, pid, amount: 300, at: "2026-10-13", mid });
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
const m1 = (s: State) => s.matches.find((m) => m.id === "m1")!;
const pl = (s: State, id: string) => s.players.find((p) => p.id === id);

describe("3 yönlü birleştirme: temel kurallar", () => {
  it("yalnızca yerelde değişiklik → yerel durum", () => {
    const b = base();
    const l = fork(b, TL);
    l.players[0].name = "Yeni Yaşar";
    l.settings.price = 3200;
    const r = fork(b, T0);
    expect(merge3(b, l, r)).toEqual(l);
  });

  it("yalnızca uzakta değişiklik → uzak durum", () => {
    const b = base();
    const l = fork(b, T0);
    const r = fork(b, TR);
    r.players[2].rating = 5;
    r.settings.iban = "TR00 0000 0000 0000 0000 0000 01";
    expect(merge3(b, l, r)).toEqual(r);
  });

  it("iki tarafta farklı oyuncular eklenir → ikisi de kalır (yerel sıra, sonra uzak)", () => {
    const b = base();
    const l = fork(b, TL);
    l.players.push(player("pL", "Yerel Yusuf"));
    const r = fork(b, TR);
    r.players.push(player("pR", "Uzak Ufuk"));
    expect(ids(merge3(b, l, r).players)).toEqual(["p0", "p1", "p2", "p3", "pL", "pR"]);
    expect(ids(merge3(b, r, l).players)).toEqual(["p0", "p1", "p2", "p3", "pR", "pL"]);
  });

  it("aynı oyuncunun farklı alanları iki tarafta düzenlenir → alan bazında birleşir", () => {
    const b = base();
    const l = fork(b, TL);
    l.players[1].name = "Çağrı Işık";
    l.players[1].phone = "0500 000 00 00";
    const r = fork(b, TR);
    r.players[1].rating = 5;
    r.players[1].pos = "GK";
    const p = pl(merge3(b, l, r), "p1")!;
    expect(p).toMatchObject({ name: "Çağrı Işık", phone: "0500 000 00 00", rating: 5, pos: "GK" });
  });

  it("aynı alan iki tarafta farklı → updatedAt'i büyük olan kazanır, eşitse uzak", () => {
    const b = base();
    const l = fork(b, TL);
    l.players[1].name = "Yerel Ad";
    const r = fork(b, TR);
    r.players[1].name = "Uzak Ad";
    let out = merge3(b, l, r);
    expect(pl(out, "p1")!.name).toBe("Uzak Ad");
    expect(out.updatedAt).toBe(TR);
    l.updatedAt = 4_000;
    out = merge3(b, l, r);
    expect(pl(out, "p1")!.name).toBe("Yerel Ad");
    expect(out.updatedAt).toBe(4_000);
    l.updatedAt = TR;
    expect(pl(merge3(b, l, r), "p1")!.name).toBe("Uzak Ad");
  });

  it("silme ↔ dokunulmamış → silinir", () => {
    const b = base();
    const l = fork(b, TL);
    l.players = l.players.filter((p) => p.id !== "p2");
    l.matches = [];
    const r = fork(b, TR);
    r.settings.price = 3100;
    const out = merge3(b, l, r);
    expect(ids(out.players)).toEqual(["p0", "p1", "p3"]);
    expect(out.matches).toEqual([]);
    expect(out.settings.price).toBe(3100);
  });

  it("silme ↔ düzenleme → düzenleme kalır (hangi taraf yeni olursa olsun)", () => {
    const b = base();
    b.payments = [pay("pay1", "p0")];
    for (const [tl, tr] of [[TL, TR], [TR, TL]]) {
      const l = fork(b, tl);
      l.players = l.players.filter((p) => p.id !== "p2");
      l.payments[0].amount = 450;
      const r = fork(b, tr);
      r.players.find((p) => p.id === "p2")!.rating = 1;
      r.payments = [];
      const out = merge3(b, l, r);
      expect(pl(out, "p2")).toMatchObject({ rating: 1, name: "Oyuncu 2" });
      expect(out.payments).toEqual([{ ...pay("pay1", "p0"), amount: 450 }]);
    }
  });

  it("anahtar silme ↔ düzenleme (yanıt): düzenlenen yanıt kalır", () => {
    const b = base();
    const l = fork(b, TR);
    setAtt(m1(l), "p1", "in", false); // aynı duruma basmak yanıtı siler
    const r = fork(b, TL);
    setAtt(m1(r), "p1", "maybe", true);
    const m = m1(merge3(b, l, r));
    expect(m.att.p1).toBe("maybe");
    expect(m.order).toEqual(["p0"]);
  });

  it("katılım (att) anahtar anahtar birleşir", () => {
    const b = base();
    const l = fork(b, TL);
    setAtt(m1(l), "p2", "in", true);
    const r = fork(b, TR);
    setAtt(m1(r), "p3", "maybe", true);
    setAtt(m1(r), "p0", "out", true);
    const m = m1(merge3(b, l, r));
    expect(m.att).toEqual({ p0: "out", p1: "in", p2: "in", p3: "maybe" });
    expect(m.order).toEqual(["p1", "p2"]);
  });

  it("yazılma sırası (order) sıralı küme olarak birleşir", () => {
    const b = base();
    const l = fork(b, TL);
    setAtt(m1(l), "p0", "out", true);
    setAtt(m1(l), "p2", "in", true);
    const r = fork(b, TR);
    setAtt(m1(r), "p3", "in", true);
    expect(m1(merge3(b, l, r)).order).toEqual(["p1", "p2", "p3"]);
    // Çıkıp yeniden yazılan sona geçer; uzakta eklenen onun da arkasına
    const l2 = fork(b, TL);
    setAtt(m1(l2), "p0", "out", true);
    setAtt(m1(l2), "p0", "in", true);
    const r2 = fork(b, TR);
    setAtt(m1(r2), "p2", "in", true);
    const out = merge3(b, l2, r2);
    expect(m1(out).order).toEqual(["p1", "p0", "p2"]);
    expect(lineup(out, m1(out)).playing).toEqual(["p1", "p0", "p2"]);
  });

  it("çatışmada kaybeden 'Var' sıradan çıkar (order ↔ att tutarlı)", () => {
    const b = base();
    const l = fork(b, TL);
    setAtt(m1(l), "p2", "in", true);
    const r = fork(b, TR);
    setAtt(m1(r), "p2", "maybe", true);
    let m = m1(merge3(b, l, r));
    expect(m.att.p2).toBe("maybe");
    expect(m.order).toEqual(["p0", "p1"]);
    l.updatedAt = 5_000;
    m = m1(merge3(b, l, r));
    expect(m.att.p2).toBe("in");
    expect(m.order).toEqual(["p0", "p1", "p2"]);
  });

  it("takımlar bütün değerdir: çatışmada kazananın iki listesi birlikte alınır; kilit takımı izler", () => {
    const b = base();
    allIn(m1(b), ["p2", "p3"]);
    m1(b).teams = { a: ["p0", "p1"], b: ["p2", "p3"] };
    m1(b).locks = { p1: "a" };
    const l = fork(b, TL);
    swapPlayers(m1(l), "p1", "p2"); // p1 B'ye geçer, kilidi de
    const r = fork(b, TR);
    m1(r).teams.b = ["p2"]; // p3 takımdan çıkarıldı
    let m = m1(merge3(b, l, r));
    expect(m.teams).toEqual({ a: ["p0", "p1"], b: ["p2"] });
    expect(m.locks).toEqual({ p1: "a" });
    l.updatedAt = 5_000;
    m = m1(merge3(b, l, r));
    expect(m.teams).toEqual({ a: ["p0", "p2"], b: ["p1", "p3"] });
    expect(m.locks).toEqual({ p1: "b" });
  });

  it("uzlaştırma: aynı oyuncu iki takımda olamaz, sıra tekrarsız ve 'Var' ile tutarlı", () => {
    const m = match("mx", { att: { p0: "in", p1: "in", p2: "out", p3: "in" }, order: ["p1", "p0", "p1", "p2"], teams: { a: ["p0", "p1", "p0"], b: ["p1", "p3"] }, locks: { p1: "b", p3: "a" } });
    reconcile(state(roster(4), [m]));
    expect(m.order).toEqual(["p1", "p0", "p3"]);
    expect(m.teams).toEqual({ a: ["p0", "p1"], b: ["p3"] });
    expect(m.locks).toEqual({ p1: "a", p3: "b" });
  });

  it("iki tarafta eklenen ödemelerin ikisi de kalır", () => {
    const b = base();
    const l = fork(b, TL);
    l.payments.push(pay("payL", "p0"));
    const r = fork(b, TR);
    r.payments.push(pay("payR", "p1"));
    expect(ids(merge3(b, l, r).payments)).toEqual(["payL", "payR"]);
  });

  it("skipped birleşim: eklemeler birleşir, çıkarma uygulanır", () => {
    const b = base();
    b.skipped = ["2026-10-13 21:00", "2026-10-08 21:00"];
    const l = fork(b, TL);
    l.skipped.push("2026-10-15 21:00");
    const r = fork(b, TR);
    r.skipped = ["2026-10-08 21:00", "2026-10-20 21:00"];
    expect(merge3(b, l, r).skipped).toEqual(["2026-10-08 21:00", "2026-10-15 21:00", "2026-10-20 21:00"]);
  });

  it("iç içe listeler (misafir, araç) id'ye göre; düz diziler (yolcular) bütün değer", () => {
    const b = base();
    m1(b).cars = [{ id: "c1", driver: "p0", seats: 4, pax: ["p1"], fuel: 0, toll: 0 }];
    const l = fork(b, TL);
    m1(l).guests.push({ id: "gL", name: "Misafir Mert", rating: 3, pos: "" });
    setAtt(m1(l), "gL", "in", true);
    m1(l).cars[0].seats = 5;
    m1(l).cars[0].pax = ["p1", "gL"];
    const r = fork(b, TR);
    m1(r).guests.push({ id: "gR", name: "Misafir Rıza", rating: 4, pos: "GK", host: "p1" });
    setAtt(m1(r), "gR", "in", true);
    m1(r).cars[0].fuel = 600;
    m1(r).cars[0].pax = ["p1", "p2"];
    const m = m1(merge3(b, l, r));
    expect(ids(m.guests)).toEqual(["gL", "gR"]);
    expect(m.order).toEqual(["p0", "p1", "gL", "gR"]);
    expect(m.cars).toEqual([{ id: "c1", driver: "p0", seats: 5, pax: ["p1", "p2"], fuel: 600, toll: 0 }]);
  });

  it("kalıtılan adlara benzeyen anahtarlar da birleşir (constructor, toString)", () => {
    const b = base();
    const l = fork(b, TL);
    m1(l).agree = { toString: "Yerel" };
    const r = fork(b, TR);
    m1(r).agree = { constructor: "Uzak" };
    expect(m1(merge3(b, l, r)).agree).toEqual({ toString: "Yerel", constructor: "Uzak" });
  });

  it("girdileri değiştirmez; normalize edilmiş sonuç döner", () => {
    const b = base();
    const l = fork(b, TL);
    setAtt(m1(l), "p2", "in", true);
    const r = fork(b, TR);
    r.players.push(player("pR", "Uzak Ufuk"));
    const snap = JSON.stringify([b, l, r]);
    const out = merge3(b, l, r);
    expect(JSON.stringify([b, l, r])).toBe(snap);
    expect(normalize(clone(out))).toEqual(out);
  });

  it("daha yeni bir uygulamanın verisi reddedilir", () => {
    const b = base();
    const r = fork(b, TR);
    r.v = 99;
    expect(() => merge3(b, fork(b, TL), r)).toThrow(BackupError);
  });
});

describe("ilk katılım (base yok)", () => {
  const NOW = new Date(2026, 9, 9, 12, 0);

  it("yerelde organizatör verisi yoksa uzak durum olduğu gibi alınır", () => {
    const local = migrate(state());
    local.settings.lang = "en";
    ensureUpcoming(local, NOW); // yanıtsız otomatik maçlar veri sayılmaz
    local.updatedAt = 9_000;
    const remote = base();
    remote.payments = [pay("pay1", "p0")];
    expect(merge3(null, local, remote)).toEqual(remote);
  });

  it("iki tarafta da veri varsa birleşim; çatışmalar uzak lehine", () => {
    const local = migrate(state([player("p0", "Eski Ad", 2), player("pA", "Yerel Ali")], [], { price: 2500, iban: "" }));
    local.settings.templates = { invite: "Yerel davet" };
    local.payments = [pay("payL", "pA", "")];
    local.updatedAt = 9_000; // yerel daha yeni olsa da uzak esas alınır
    const remote = migrate(state([player("p0", "Ortak Oğuz", 4), player("p1", "Uzak Umut")], [], { price: 3400, iban: "TR00 0000 0000 0000 0000 0000 02" }));
    remote.settings.templates = { squad: "Uzak kadro" };
    remote.updatedAt = 1_000;
    const out = merge3(null, local, remote);
    expect(ids(out.players)).toEqual(["p0", "p1", "pA"]);
    expect(pl(out, "p0")).toMatchObject({ name: "Ortak Oğuz", rating: 4 });
    expect(out.settings.price).toBe(3400);
    expect(out.settings.iban).toBe("TR00 0000 0000 0000 0000 0000 02");
    expect(out.settings.templates).toEqual({ squad: "Uzak kadro", invite: "Yerel davet" });
    expect(ids(out.payments)).toEqual(["payL"]);
    expect(out.updatedAt).toBe(9_000);
  });

  it("uzakta henüz veri yoksa (boş depo) yerel ayarlar korunur", () => {
    const local = base();
    local.settings.price = 2800;
    const remote = migrate(state());
    remote.updatedAt = 5_000;
    const out = merge3(null, local, remote);
    expect(out.settings.price).toBe(2800);
    expect(ids(out.players)).toEqual(["p0", "p1", "p2", "p3"]);
  });
});

describe("otomatik maçlar", () => {
  const NOW = new Date(2026, 9, 9, 12, 0);

  it("iki cihazın ayrı ayrı oluşturduğu maçlar aynı kimlikle teke iner, sabit oyuncular birleşir", () => {
    const b = migrate(state([player("p0", "Sabit Sinan", 3, "", { fixed: true }), player("p1", "Oyuncu Bir")]));
    const l = fork(b, TL);
    ensureUpcoming(l, NOW);
    const r = fork(b, TR);
    r.players[1].fixed = true;
    ensureUpcoming(r, NOW);
    const out = merge3(b, l, r);
    expect(ids(out.matches)).toEqual(["a202610132100", "a202610152100", "a202610202100", "a202610222100"]);
    out.matches.forEach((m) => {
      expect(m.att).toEqual({ p0: "in", p1: "in" });
      expect(m.order).toEqual(["p0", "p1"]);
    });
  });

  it("eski (rastgele kimlikli) kopyalar teke iner: yanıtlar taşınır, veri çok olan kalır", () => {
    const b = base();
    const slot = { auto: true, date: "2026-10-15", time: "21:00" };
    const l = fork(b, TL);
    l.matches.push(match("xL", { ...slot, att: { p0: "in", p2: "maybe" }, order: ["p0"] }));
    const r = fork(b, TR);
    r.matches.push(match("xR", { ...slot, att: { p1: "in" }, order: ["p1"], reserved: true }));
    for (const out of [merge3(b, l, r), merge3(b, r, l)]) {
      const autos = out.matches.filter((m) => m.auto);
      expect(autos).toHaveLength(1);
      expect(autos[0].id).toBe("xL");
      expect(autos[0].att).toEqual({ p0: "in", p2: "maybe", p1: "in" });
      expect(autos[0].order).toEqual(["p0", "p1"]);
      expect(autos[0].reserved).toBe(true);
    }
  });

  it("birleşen kopyadaki saha, ücret ve sabit oyuncunun 'Yok'u kaybolmaz", () => {
    const b = migrate(state([player("p0", "Sabit Sinan", 3, "", { fixed: true }), player("p1", "Oyuncu Bir"), player("p2", "Oyuncu İki")]));
    b.updatedAt = T0;
    const slot = { auto: true, date: "2026-10-15", time: "21:00" };
    const l = fork(b, TL);
    l.matches.push(match("xL", { ...slot, price: 3600, fieldId: "f1", att: { p0: "out" } }));
    const r = fork(b, TR);
    r.matches.push(match("xR", { ...slot, att: { p0: "in", p1: "in", p2: "in" }, order: ["p0", "p1", "p2"] }));
    for (const out of [merge3(b, l, r), merge3(b, r, l)]) {
      const autos = out.matches.filter((m) => m.auto);
      expect(autos).toHaveLength(1);
      expect(autos[0]).toMatchObject({ id: "xR", price: 3600, fieldId: "f1" });
      expect(autos[0].att).toEqual({ p0: "out", p1: "in", p2: "in" });
      expect(autos[0].order).toEqual(["p1", "p2"]);
    }
  });

  it("aynı cihazda zaten birlikte duran iki otomatik maç (ör. ikinci saha) birleştirilmez", () => {
    const b = base();
    b.matches.push(match("a202610132100", { auto: true, date: "2026-10-13", fieldId: "f1", price: 3000, att: { p0: "in" }, order: ["p0"] }));
    b.matches.push(match("a202610152100", { auto: true, date: "2026-10-15", fieldId: "f2", price: 2500, note: "İkinci saha", att: { p1: "in" }, order: ["p1"] }));
    // Yerel: salı maçı perşembe 21:00'e taşındı (rememberSkip ile eski zaman atlanır)
    const l = fork(b, TL);
    l.matches[1].date = "2026-10-15";
    l.skipped.push("2026-10-13 21:00");
    // Uzak: ilgisiz bir değişiklik
    const r = fork(b, TR);
    r.players[2].name = "Yeni Ad";
    for (const out of [merge3(b, l, r), merge3(b, r, l)]) {
      expect(ids(out.matches)).toEqual(["m1", "a202610132100", "a202610152100"]);
      expect(out.matches[1]).toMatchObject({ date: "2026-10-15", fieldId: "f1", price: 3000, att: { p0: "in" } });
      expect(out.matches[2]).toMatchObject({ fieldId: "f2", price: 2500, note: "İkinci saha", att: { p1: "in" } });
    }
  });

  it("veri eşitse zamandan türetilen kimlikli maç kalır", () => {
    const b = base();
    const slot = { auto: true, date: "2026-10-15", time: "21:00" };
    const l = fork(b, TL);
    l.matches.push(match("eski123", slot));
    const r = fork(b, TR);
    r.matches.push(match("a202610152100", slot));
    expect(ids(merge3(b, l, r).matches)).toEqual(["m1", "a202610152100"]);
  });

  it("ödeme ya da borç kaydı bağlı kopyalar silinmez (ikisi de kalır)", () => {
    const b = base();
    const slot = { auto: true, date: "2026-10-15", time: "21:00" };
    const l = fork(b, TL);
    l.matches.push(match("xL", { ...slot, att: { p0: "in" }, order: ["p0"] }));
    l.payments.push(pay("payL", "p0", "xL"));
    const r = fork(b, TR);
    r.matches.push(match("xR", { ...slot, att: { p1: "in" }, order: ["p1"] }));
    r.charges.push({ id: "c1", pid: "p1", amount: 150, at: "2026-10-15", note: "Ek top", mid: "xR" });
    const out = merge3(b, l, r);
    expect(ids(out.matches)).toEqual(["m1", "xL", "xR"]);
    // Yalnızca biri bağlıysa diğeri ona katılır (bağlı kayıt bozulmaz)
    r.charges = [];
    const out2 = merge3(b, l, r);
    expect(ids(out2.matches)).toEqual(["m1", "xL"]);
    expect(out2.matches[1].att).toEqual({ p0: "in", p1: "in" });
  });

  it("oynanmış ya da otomatik olmayan maçlar birleştirilmez", () => {
    const b = base();
    const slot = { date: "2026-10-15", time: "21:00" };
    const l = fork(b, TL);
    l.matches.push(match("xL", { ...slot, auto: true, status: "played" }));
    l.matches.push(match("yL", slot));
    const r = fork(b, TR);
    r.matches.push(match("xR", { ...slot, auto: true, status: "played" }));
    r.matches.push(match("yR", slot));
    expect(ids(merge3(b, l, r).matches)).toEqual(["m1", "xL", "yL", "xR", "yR"]);
  });
});

describe("iki cihazın ayrı ayrı oluşturduğu otomatik maç (tabanda yok)", () => {
  const NOW = new Date(2026, 9, 9, 12, 0);
  const S13 = "a202610132100", S15 = "a202610152100", S20 = "a202610202100", S22 = "a202610222100";
  /** 5 oyuncu, p0 sabit; son eşitleme yeni maç günleri pencereye girmeden önce (henüz maç yok). */
  function stale(): State {
    const ps = roster(5);
    ps[0].fixed = true;
    const s = migrate(state(ps));
    s.updatedAt = T0;
    return s;
  }
  const at = (s: State, id: string) => s.matches.find((m) => m.id === id);

  /** Telefon maçları oluşturur ve düzenler: rezervasyon, not, ücret, sabit oyuncu "Yok", takımlar, iptal, taşıma. */
  function phoneEdits(b: State): State {
    const phone = fork(b, TL);
    ensureUpcoming(phone, NOW);
    const m = at(phone, S13)!;
    setAtt(m, "p0", "out", true);
    setAtt(m, "p1", "in", true);
    setAtt(m, "p2", "in", true);
    m.reserved = true;
    m.note = "Kramponsuz gelin";
    m.price = 3600;
    m.teams = { a: ["p1"], b: ["p2"] };
    at(phone, S15)!.status = "cancelled";
    phone.skipped.push("2026-10-20 21:00"); // rememberSkip: taşınan maçın eski zamanı
    at(phone, S20)!.date = "2026-10-21";
    return phone;
  }

  function expectPhoneEdits(out: State): void {
    const m = at(out, S13)!;
    expect(m).toMatchObject({ reserved: true, note: "Kramponsuz gelin", price: 3600, status: "open", teams: { a: ["p1"], b: ["p2"] } });
    expect(m.att).toEqual({ p0: "out", p1: "in", p2: "in" });
    expect(lineup(out, m).playing).toEqual(["p1", "p2"]);
    expect(at(out, S15)!.status).toBe("cancelled");
    expect(at(out, S20)!.date).toBe("2026-10-21");
    expect(out.matches.filter((x) => x.date === "2026-10-20")).toEqual([]);
    expect(at(out, S22)!.att).toEqual({ p0: "in" });
    expect(ensureUpcoming(clone(out), NOW)).toEqual([]);
  }

  it("engelli sabit oyuncuyu iki cihaz da otomatik maça yazmadıysa birleşimde de yazılmaz (Kural 9.1)", () => {
    const b = stale();
    b.players[1].fixed = true;
    addInfraction(b, { pid: "p1", type: "fight", at: "2026-10-01", sanction: "expel", rule: "9.1" }, "2026-10-01");
    const phone = fork(b, TL), tablet = fork(b, TR);
    ensureUpcoming(phone, NOW);
    ensureUpcoming(tablet, NOW);
    expect(at(phone, S13)!.att).toEqual({ p0: "in" });
    for (const out of [merge3(b, phone, tablet), merge3(b, tablet, phone)]) {
      expect(out.matches.filter((m) => m.auto)).toHaveLength(4);
      for (const id of [S13, S15, S20, S22]) expect(at(out, id)!.att).toEqual({ p0: "in" });
      expect(ensureUpcoming(clone(out), NOW)).toEqual([]);
    }
  });

  it("iki cihaz maçı açtıktan sonra birinde verilen ihraç cezası birleşimde geri alınmaz (Kural 9.1)", () => {
    const b = stale();
    b.players[1].fixed = true;
    const phone = fork(b, TL), tablet = fork(b, TR);
    ensureUpcoming(phone, NOW);
    ensureUpcoming(tablet, NOW);
    expect(at(tablet, S13)!.att).toEqual({ p0: "in", p1: "in" });
    // Telefonda kavga kaydı: p1 açık maçlardan çıkar
    addInfraction(phone, { pid: "p1", type: "fight", at: "2026-10-09", sanction: "expel", rule: "9.1" }, "2026-10-09");
    expect(at(phone, S13)!.att).toEqual({ p0: "in" });
    for (const out of [merge3(b, phone, tablet), merge3(b, tablet, phone), merge3(null, phone, tablet)]) {
      for (const id of [S13, S15, S20, S22]) expect(at(out, id)!.att).toEqual({ p0: "in" });
    }
  });

  it("diğer cihazda sonradan sabit yapılan oyuncunun telefondaki açık 'Yok'u korunur", () => {
    const b = stale();
    const tablet = fork(b, TR);
    tablet.players[1].fixed = true; // p1 sabit yapıldı (eşitlendi sayılır; telefon görmedi)
    const phone = fork(b, TL);
    ensureUpcoming(phone, NOW);
    setAtt(at(phone, S13)!, "p1", "out", true);
    ensureUpcoming(tablet, NOW); // tabletin kopyasında p1 sabit olduğu için "Var"
    expect(at(tablet, S13)!.att.p1).toBe("in");
    for (const out of [merge3(b, phone, tablet), merge3(b, tablet, phone)]) {
      expect(at(out, S13)!.att.p1).toBe("out");
      expect(lineup(out, at(out, S13)!).playing).not.toContain("p1");
    }
  });

  it("telefonda rezerve edilen eski saha, tabletin varsayılan sahayı değiştirmesiyle yenisine dönmez", () => {
    const b = stale();
    b.fields = [
      { id: "F1", name: "Eski Saha", address: "", link: "", phone: "", price: 3000, lat: null, lng: null },
      { id: "F2", name: "Yeni Saha", address: "", link: "", phone: "", price: 3600, lat: null, lng: null },
    ];
    b.settings.defaultFieldId = "F1";
    b.settings.price = 3000;
    const tablet = fork(b, TR);
    tablet.settings.defaultFieldId = "F2";
    tablet.settings.price = 3600;
    const phone = fork(b, TL);
    ensureUpcoming(phone, NOW);
    at(phone, S13)!.reserved = true;
    ensureUpcoming(tablet, NOW);
    for (const out of [merge3(b, phone, tablet), merge3(b, tablet, phone)]) {
      expect(at(out, S13)).toMatchObject({ fieldId: at(phone, S13)!.fieldId, price: at(phone, S13)!.price, reserved: true });
    }
  });

  it("cezalı sabit oyuncunun yazılmaması kopyayı 'dokunulmuş' yapmaz: rezerve edilen eski saha yine korunur", () => {
    const b = stale();
    b.players[1].fixed = true;
    addInfraction(b, { pid: "p1", type: "fight", at: "2026-10-01", sanction: "expel", rule: "9.1" }, "2026-10-01");
    b.fields = [
      { id: "F1", name: "Eski Saha", address: "", link: "", phone: "", price: 3000, lat: null, lng: null },
      { id: "F2", name: "Yeni Saha", address: "", link: "", phone: "", price: 3600, lat: null, lng: null },
    ];
    b.settings.defaultFieldId = "F1";
    b.settings.price = 3000;
    const tablet = fork(b, TR);
    tablet.settings.defaultFieldId = "F2";
    tablet.settings.price = 3600;
    const phone = fork(b, TL);
    ensureUpcoming(phone, NOW);
    at(phone, S13)!.reserved = true;
    ensureUpcoming(tablet, NOW);
    for (const out of [merge3(b, phone, tablet), merge3(b, tablet, phone), merge3(null, phone, tablet)]) {
      expect(at(out, S13)).toMatchObject({ fieldId: "F1", price: 3000, reserved: true });
      expect(at(out, S13)!.att).toEqual({ p0: "in" });
    }
  });

  it("eşitlemeden önce aynı maçları oluşturan (daha yeni) cihazın dokunulmamış kopyası düzenlemeleri ezmez", () => {
    const b = stale();
    const phone = phoneEdits(b);
    const pc = fork(b, TR); // açılışta autoSchedule: aynı kimlikler, varsayılan değerler
    ensureUpcoming(pc, NOW);
    expectPhoneEdits(merge3(b, pc, phone));
    expectPhoneEdits(merge3(b, phone, pc));
  });

  it("iki cihazda da düzenlenen alan gerçek çatışmadır: yeni olan kazanır, diğer alanlar korunur", () => {
    const b = stale();
    const phone = phoneEdits(b);
    const pc = fork(b, TR);
    ensureUpcoming(pc, NOW);
    at(pc, S13)!.note = "Forma getir";
    at(pc, S22)!.reserved = true;
    for (const out of [merge3(b, pc, phone), merge3(b, phone, pc)]) {
      expect(at(out, S13)).toMatchObject({ note: "Forma getir", reserved: true, price: 3600 });
      expect(at(out, S22)!.reserved).toBe(true);
    }
  });

  it("ilk katılımda da (taban yok) yalnızca bir cihazda yapılan düzenleme kalır", () => {
    const b = stale();
    const phone = phoneEdits(b);
    const pc = fork(b, TR);
    ensureUpcoming(pc, NOW);
    expectPhoneEdits(merge3(null, phone, pc));
    expectPhoneEdits(merge3(null, pc, phone));
  });

  it("bir cihazda silinen otomatik maç, diğerinin dokunulmamış kopyasıyla geri gelmez (sabit oyunculara borç yazılmaz)", () => {
    const b = stale();
    b.players[1].fixed = true;
    const phone = fork(b, TL);
    ensureUpcoming(phone, NOW);
    phone.skipped.push("2026-10-13 21:00"); // rememberSkip
    phone.matches = phone.matches.filter((m) => m.id !== S13);
    const pc = fork(b, TR);
    ensureUpcoming(pc, NOW);
    for (const out of [merge3(b, pc, phone), merge3(b, phone, pc)]) {
      expect(at(out, S13)).toBeUndefined();
      expect(ids(out.matches)).toEqual(expect.arrayContaining([S15, S20, S22]));
      const acc = accounts(out, "2026-10-14");
      expect(acc.get("p0")?.owed ?? 0).toBe(0);
      expect(acc.get("p1")?.owed ?? 0).toBe(0);
      expect(ensureUpcoming(clone(out), NOW)).toEqual([]);
    }
    // Diğer cihazda düzenlendiyse silme ↔ düzenleme: düzenleme kalır
    setAtt(at(pc, S13)!, "p3", "in", true);
    expect(at(merge3(b, pc, phone), S13)!.att).toEqual({ p0: "in", p1: "in", p3: "in" });
    expect(at(merge3(b, phone, pc), S13)!.att).toEqual({ p0: "in", p1: "in", p3: "in" });
  });
});

/** Maçı bitirir (handlers.finish ile aynı sıra). */
function finish(s: State, m: Match): void {
  materializeOrder(s, m);
  m.status = "played";
  freezeBill(s, m);
}

describe("yazılma sırası: bir cihazda sona geçen kişi", () => {
  it("uzakta çıkıp yeniden yazılan, yerelde biri eklense de sona geçer; kim oynar cihaza göre değişmez", () => {
    const b = migrate(state(roster(5), [allIn(match("m1", { kind: "other", cap: 3 }), ["p0", "p1", "p2", "p3"])]));
    b.updatedAt = T0;
    const pc = fork(b, TR);
    setAtt(m1(pc), "p0", "out", true);
    setAtt(m1(pc), "p0", "in", true);
    const phone = fork(b, TL);
    setAtt(m1(phone), "p4", "in", true);
    const a = merge3(b, phone, pc), c = merge3(b, pc, phone);
    expect(m1(a).order).toEqual(["p1", "p2", "p3", "p4", "p0"]);
    expect(m1(c).order).toEqual(["p1", "p2", "p3", "p0", "p4"]);
    for (const out of [a, c]) expect(lineup(out, m1(out)).playing).toEqual(["p1", "p2", "p3"]);
  });

  it("halı saha: kadroya giren yedek, diğer cihazdaki yeni kayıtla yedeğe düşmez", () => {
    const ids17 = Array.from({ length: 17 }, (_, i) => "p" + i);
    const b = migrate(state(roster(18), [allIn(match("m1"), ids17)]));
    b.updatedAt = T0;
    const r = fork(b, TR);
    setAtt(m1(r), "p0", "out", true);
    setAtt(m1(r), "p0", "in", true);
    const l = fork(b, TL);
    setAtt(m1(l), "p17", "in", true);
    for (const out of [merge3(b, l, r), merge3(b, r, l)]) {
      const { playing, wait } = lineup(out, m1(out));
      expect(playing).toEqual(ids17.slice(1));
      expect([...wait].sort()).toEqual(["p0", "p17"]);
    }
  });

  it("maç bitince kalıcılaşan 1.6 sırası diğer cihazın eklemesiyle bozulmaz; ödeme listesi kadroyla tutarlı", () => {
    const prev = match("m0", { date: "2026-10-06", status: "played", noshow: { p0: true } });
    const b = migrate(state(roster(6), [prev, allIn(match("m1", { format: 1 }), ["p0", "p1", "p2", "p3", "p4"])]));
    b.updatedAt = T0;
    expect(lineup(b, m1(b)).playing).toEqual(["p1", "p2", "p3", "p4"]);
    const A = fork(b, TL);
    finish(A, m1(A));
    const B = fork(b, TR);
    setAtt(m1(B), "p5", "in", true);
    for (const out of [merge3(b, A, B), merge3(b, B, A)]) {
      const m = m1(out);
      expect(m.status).toBe("played");
      expect(m.order).toEqual(["p1", "p2", "p3", "p4", "p5", "p0"]);
      expect(lineup(out, m).playing).toEqual(["p1", "p2", "p3", "p4"]);
      expect(m.bill).toEqual({ payers: ["p1", "p2", "p3", "p4"], share: 750 });
    }
  });
});

describe("donmuş ödeme listesi (maç bir cihazda bitirildi)", () => {
  it("diğer cihazda katılım değiştiyse liste birleşik veriden yeniden hesaplanır", () => {
    const b = migrate(state(roster(5), [allIn(match("m1", { date: "2026-10-06", price: 400 }), ["p0", "p1", "p2", "p3"])], { gkFree: false, round: false }));
    b.updatedAt = T0;
    const A = fork(b, TL);
    finish(A, m1(A));
    expect(m1(A).bill).toEqual({ payers: ["p0", "p1", "p2", "p3"], share: 100 });
    const B = fork(b, TR);
    setAtt(m1(B), "p3", "out", true);
    setAtt(m1(B), "p4", "in", true);
    for (const out of [merge3(b, A, B), merge3(b, B, A)]) {
      expect(m1(out).bill).toEqual({ payers: ["p0", "p1", "p2", "p4"], share: 100 });
      const acc = accounts(out, "2026-10-14");
      expect(acc.get("p3")?.owed ?? 0).toBe(0);
      expect(acc.get("p4")!.owed).toBe(100);
    }
  });

  it("diğer cihazdaki muafiyet ve geç iptal (geç iptal öder) listeye yansır", () => {
    const b = migrate(state(roster(6), [allIn(match("m1", { date: "2026-10-06", price: 3000 }), ["p0", "p1", "p2", "p3", "p4"])]));
    b.updatedAt = T0;
    const phone = fork(b, TL);
    finish(phone, m1(phone));
    expect(m1(phone).bill!.share).toBe(600);
    const pc = fork(b, TR);
    m1(pc).exempt.p3 = true;
    setAtt(m1(pc), "p5", "late", true);
    for (const out of [merge3(b, phone, pc), merge3(b, pc, phone)]) {
      expect(m1(out).bill).toEqual({ payers: ["p0", "p1", "p2", "p4", "p5"], share: 600 });
      expect(billOf(out, m1(out)).payers).not.toContain("p3");
    }
  });

  it("diğer cihaz maçın girdilerine dokunmadıysa liste aynen kalır (ayar ya da oyuncu değişse bile)", () => {
    const b = migrate(state(roster(5), [allIn(match("m1", { date: "2026-10-06", price: 400 }), ["p0", "p1", "p2", "p3"])], { round: false }));
    b.updatedAt = T0;
    const A = fork(b, TL);
    finish(A, m1(A));
    const B = fork(b, TR);
    B.players[0].pos = "GK"; // kaleci ücretsiz: yeniden hesaplansa p0 listeden çıkardı
    B.settings.price = 3600;
    for (const out of [merge3(b, A, B), merge3(b, B, A)]) expect(m1(out).bill).toEqual({ payers: ["p0", "p1", "p2", "p3"], share: 100 });
  });
});

describe("'Ödedi' iki cihazda", () => {
  const four = () => {
    const b = migrate(state(roster(4), [allIn(match("m1", { date: "2026-10-06", price: 1200 }), ["p0", "p1", "p2", "p3"])]));
    b.updatedAt = T0;
    return b;
  };

  it("aynı borç için iki cihazda basılan 'Ödedi' tek ödeme olur; elle girilen eşit ödemelerin ikisi de kalır", () => {
    const b = four();
    const phone = fork(b, TL);
    markPaid(phone, m1(phone), "p0", "2026-10-06");
    phone.payments.push({ id: "elle-1", pid: "p1", amount: 300, at: "2026-10-06", mid: "m1" });
    const pc = fork(b, TR);
    markPaid(pc, m1(pc), "p0", "2026-10-07");
    pc.payments.push({ id: "elle-2", pid: "p1", amount: 300, at: "2026-10-07", mid: "m1" });
    expect(phone.payments[0].id).toBe(settleId("p0", "m1"));
    for (const out of [merge3(b, phone, pc), merge3(b, pc, phone)]) {
      expect(out.payments.filter((p) => p.pid === "p0").map((p) => p.id)).toEqual([settleId("p0", "m1")]);
      expect(accounts(out, "2026-10-14").get("p0")).toMatchObject({ paidTotal: 300, credit: 0, owed: 0 });
      expect(out.payments.filter((p) => p.pid === "p1")).toHaveLength(2);
    }
  });

  it("'Hepsi ödedi' iki cihazda: herkese tek ödeme, kasa doğru", () => {
    const b = four();
    const allPaid = (s: State, today: string) => billOf(s, m1(s)).payers.forEach((id) => markPaid(s, m1(s), id, today));
    const phone = fork(b, TL);
    allPaid(phone, "2026-10-06");
    const pc = fork(b, TR);
    allPaid(pc, "2026-10-07");
    for (const out of [merge3(b, phone, pc), merge3(b, pc, phone)]) {
      expect(out.payments).toHaveLength(4);
      expect(cashAt(out)).toBe(1200);
      for (const a of accounts(out, "2026-10-14").values()) expect(a).toMatchObject({ paidTotal: 300, credit: 0, owed: 0 });
    }
  });
});

describe("ilk katılım: ayarlar", () => {
  it("yalnızca bir cihazda değiştirilen ayar korunur (uzaktaki IBAN ve ücret, yereldeki hatırlatma günü)", () => {
    const remote = migrate(state([], [], { iban: "TR00 0000 0000 0000 0000 0000 04", ibanName: "Organizatör Osman", price: 3600 }));
    remote.updatedAt = 5_000;
    const local = migrate(state(roster(3), [], { reserveDays: 3 }));
    local.updatedAt = 1_000;
    const out = merge3(null, local, remote);
    expect(out.settings).toMatchObject({ iban: "TR00 0000 0000 0000 0000 0000 04", ibanName: "Organizatör Osman", price: 3600, reserveDays: 3 });
    expect(ids(out.players)).toEqual(["p0", "p1", "p2"]);
    // İki cihazda farklı değiştirilen ayar: uzak kazanır
    local.settings.price = 2500;
    expect(merge3(null, local, remote).settings.price).toBe(3600);
  });
});

describe("cebirsel özellikler", () => {
  function edited(): { b: State; x: State } {
    const b = base();
    const x = fork(b, TL);
    x.players.push(player("pX", "Yeni Yiğit"));
    setAtt(m1(x), "pX", "in", true);
    setAtt(m1(x), "p0", "out", true);
    x.payments.push(pay("payX", "p1"));
    x.skipped.push("2026-10-20 21:00");
    m1(x).teams = { a: ["p1"], b: ["pX"] };
    return { b, x };
  }

  it("idempotent: merge3(b, x, x) = x; merge3(x, x, x) = x; merge3(null, x, x) = x", () => {
    const { b, x } = edited();
    expect(merge3(b, x, x)).toEqual(x);
    expect(merge3(x, x, x)).toEqual(x);
    expect(merge3(null, x, x)).toEqual(x);
    const once = merge3(b, x, fork(b, TR));
    expect(merge3(once, once, once)).toEqual(once);
  });

  it("çatışmasız değişikliklerde taraflar yer değiştirse de sonuç aynı", () => {
    const b = base();
    b.payments = [pay("pay1", "p0")];
    const l = fork(b, TL);
    l.settings.price = 3300;
    l.players[0].name = "Değişen Deniz";
    setAtt(m1(l), "p2", "maybe", true);
    l.skipped.push("2026-10-20 21:00");
    const r = fork(b, TR);
    r.settings.iban = "TR00 0000 0000 0000 0000 0000 03";
    r.players[1].rating = 5;
    r.payments[0].amount = 500;
    setAtt(m1(r), "p0", "out", true);
    expect(merge3(b, l, r)).toEqual(merge3(b, r, l));
    // İki tarafta ekleme: içerik aynı, yalnızca liste sırası farklı olabilir
    l.players.push(player("pL", "Yerel Levent"));
    r.players.push(player("pR", "Uzak Rüzgar"));
    const sortP = (s: State) => ({ ...s, players: [...s.players].sort((a, c) => a.id.localeCompare(c.id)) });
    expect(sortP(merge3(b, l, r))).toEqual(sortP(merge3(b, r, l)));
  });
});

/* ---------- Rastgele özellik testi ---------- */

type Rnd = () => number;
const pick = <T>(rnd: Rnd, xs: T[]): T | undefined => (xs.length ? xs[Math.floor(rnd() * xs.length)] : undefined);
const int = (rnd: Rnd, a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const DATES = ["2026-10-13", "2026-10-15", "2026-10-20", "2026-10-22", "2026-10-27"];
const ATTS: Att[] = ["in", "maybe", "out", "late"];

/** Her cihaz kopyasında sırasına dokunulan kişiler ("maç|kişi"): sıra denetimi için. */
const touchedBy = new WeakMap<State, Set<string>>();
function touch(s: State, m: Match, id: string): void {
  let t = touchedBy.get(s);
  if (!t) touchedBy.set(s, (t = new Set()));
  t.add(m.id + "|" + id);
}
/** setAtt + dokunma kaydı. */
function att(s: State, m: Match, id: string, st: Att, force: boolean): void {
  touch(s, m, id);
  setAtt(m, id, st, force);
}

/** Uygulamadaki işlemlere benzeyen rastgele düzenlemeler (tag: cihaz, n: sıra → benzersiz kimlik). */
const OPS: ((s: State, rnd: Rnd, id: string) => void)[] = [
  (s, _r, id) => s.players.push(player("p" + id, "Oyuncu " + id, 3)),
  (s, r, id) => { const p = pick(r, s.players); if (p) p.name = "Ad " + id; },
  (s, r) => { const p = pick(r, s.players); if (p) p.rating = int(r, 1, 5); },
  (s, r) => { const p = pick(r, s.players); if (p) { if (r() < 0.5) p.active = !p.active; else p.fixed = !p.fixed; } },
  (s, r) => { const p = pick(r, s.players); if (p) s.players = s.players.filter((x) => x !== p); },
  (s, r) => {
    const m = pick(r, s.matches);
    const who = m && pick(r, [...s.players.map((p) => p.id), ...m.guests.map((g) => g.id)]);
    if (m && who) att(s, m, who, pick(r, ATTS)!, r() < 0.7);
  },
  (s, r) => {
    const m = pick(r, s.matches);
    if (m) for (const p of s.players.slice(0, int(r, 1, 4))) att(s, m, p.id, pick(r, ATTS)!, true);
  },
  (s, r) => {
    // Çıkıp yeniden yazılan: sıranın sonuna geçer (Kural 1.3)
    const m = pick(r, s.matches);
    const who = m && pick(r, m.order);
    if (!m || !who) return;
    att(s, m, who, "out", true);
    att(s, m, who, "in", true);
  },
  (s, r, id) => {
    const m = pick(r, s.matches);
    if (!m) return;
    m.guests.push({ id: "g" + id, name: "Misafir " + id, rating: int(r, 1, 5), pos: "" });
    att(s, m, "g" + id, "in", true);
  },
  (s, r) => {
    // Misafiri çıkar (handlers.rmGuest ile aynı)
    const m = pick(r, s.matches.filter((x) => x.guests.length));
    const g = m && pick(r, m.guests);
    if (!m || !g) return;
    m.guests = m.guests.filter((x) => x !== g);
    delete m.att[g.id];
    m.order = m.order.filter((x) => x !== g.id);
    touch(s, m, g.id);
    s.payments = s.payments.filter((p) => p.pid !== g.id);
  },
  (s, r, id) => {
    const p = pick(r, s.players), m = pick(r, s.matches);
    if (p) s.payments.push({ id: "pay" + id, pid: p.id, amount: int(r, 1, 9) * 100, at: pick(r, DATES)!, ...(m && r() < 0.7 ? { mid: m.id } : {}) });
  },
  (s, r, id) => {
    // "Ödedi": kimliği borçtan türetilir (ledger.settleId); iki cihazda aynı borç için basılabilir
    const p = pick(r, s.players), m = pick(r, s.matches);
    void id;
    if (p && m && !s.payments.some((x) => x.id === settleId(p.id, m.id))) s.payments.push({ id: settleId(p.id, m.id), pid: p.id, amount: 500, at: pick(r, DATES)!, mid: m.id });
  },
  (s, r) => { const p = pick(r, s.payments); if (p) p.amount = int(r, 1, 9) * 50; },
  (s, r) => { const p = pick(r, s.payments); if (p) s.payments = s.payments.filter((x) => x !== p); },
  (s, r, id) => {
    const k = int(r, 0, 4);
    if (k === 0) s.settings.price = int(r, 20, 40) * 100;
    else if (k === 1) s.settings.format = pick(r, [5, 6, 7, 8])!;
    else if (k === 2) s.settings.lang = s.settings.lang === "tr" ? "en" : "tr";
    else if (k === 3) s.settings.templates[pick(r, ["invite", "squad", "pay"] as const)!] = "Şablon " + id;
    else s.settings.slots = [{ d: int(r, 0, 6), t: "21:00" }];
  },
  (s, r, id) => s.matches.push(match("m" + id, { date: pick(r, DATES)!, price: int(r, 20, 40) * 100 })),
  (s, r) => { const m = pick(r, s.matches); if (m) s.matches = s.matches.filter((x) => x !== m); },
  (s, r, id) => {
    const m = pick(r, s.matches);
    if (!m) return;
    const k = int(r, 0, 3);
    if (k === 0) m.note = "Not " + id;
    else if (k === 1) m.price = int(r, 20, 40) * 100;
    else if (k === 2) m.reserved = !m.reserved;
    else m.status = pick(r, ["open", "played", "cancelled"] as const)!;
  },
  (s, r) => {
    // Takım kur: oynayanlar rastgele iki takıma (bütün değer)
    const m = pick(r, s.matches);
    if (!m) return;
    const play = lineup(s, m).playing;
    const a: string[] = [], b: string[] = [];
    play.forEach((x) => (r() < 0.5 ? a : b).push(x));
    m.teams = { a, b };
  },
  (s, r) => {
    const m = pick(r, s.matches), p = pick(r, s.players);
    if (m && p) m.goals[p.id] = int(r, 1, 3);
  },
  (s, r) => {
    if (r() < 0.6) s.skipped.push("2026-11-" + String(int(r, 10, 28)) + " 21:00");
    else { const k = pick(r, s.skipped); s.skipped = s.skipped.filter((x) => x !== k); }
  },
  (s, r, id) => {
    if (r() < 0.6) s.expenses.push({ id: "e" + id, at: pick(r, DATES)!, amount: int(r, 1, 9) * 50, cat: pick(r, ["ball", "bib", "water", "other"] as const)!, note: "" });
    else { const e = pick(r, s.expenses); s.expenses = s.expenses.filter((x) => x !== e); }
  },
  (s, r, id) => {
    const a = pick(r, s.players), b = pick(r, s.players);
    if (a && b && a !== b && r() < 0.6) s.pairRules.push({ id: "r" + id, a: a.id, b: b.id, together: r() < 0.5 });
    else { const x = pick(r, s.pairRules); s.pairRules = s.pairRules.filter((y) => y !== x); }
  },
  (s, r, id) => {
    const p = pick(r, s.players);
    if (p && r() < 0.6) s.charges.push({ id: "c" + id, pid: p.id, amount: int(r, 1, 5) * 100, at: pick(r, DATES)!, note: "Ek " + id });
    else { const c = pick(r, s.charges); s.charges = s.charges.filter((x) => x !== c); }
  },
];

function randomBase(rnd: Rnd): State {
  const ps = roster(6);
  const ms = [match("m1", { date: "2026-10-13" }), match("m2", { date: "2026-10-15" }), match("m3", { date: "2026-10-08", status: "played" })];
  const s = state(ps, ms);
  for (const m of ms) for (const p of ps) if (rnd() < 0.6) setAtt(m, p.id, pick(rnd, ATTS)!, true);
  s.payments = [pay("pay-a", "p0"), pay("pay-b", "p1", "m3")];
  s.expenses = [{ id: "e-a", at: "2026-10-01", amount: 200, cat: "ball", note: "Top" }];
  s.pairRules = [{ id: "r-a", a: "p0", b: "p1", together: true }];
  s.charges = [{ id: "c-a", pid: "p2", amount: 100, at: "2026-10-08", note: "Yelek" }];
  s.skipped = ["2026-11-03 21:00", "2026-11-05 21:00"];
  const m3 = ms[2];
  const play = lineup(s, m3).playing;
  m3.teams = { a: play.filter((_, i) => i % 2 === 0), b: play.filter((_, i) => i % 2 === 1) };
  const out = migrate(s);
  out.updatedAt = T0;
  return out;
}

function edit(b: State, rnd: Rnd, tag: string, t: number): State {
  const s = fork(b, t);
  const n = int(rnd, 0, 12);
  for (let i = 0; i < n; i++) pick(rnd, OPS)!(s, rnd, tag + i);
  return s;
}

/* Düzleştirme: her yaprak değer bir yol; kayıtlar id ile, sıralı kümeler üye olarak, bütün değerler JSON. */
const ENTITY = new Set(["players", "matches", "payments", "expenses", "pairRules", "fields", "charges", "discipline", "matches.*.guests", "matches.*.cars", "matches.*.games"]);
const SETS = new Set(["skipped", "matches.*.order"]);
const UNITS = new Set(["matches.*.teams", "matches.*.bill", "matches.*.draw", "matches.*.queue", "matches.*.clock"]);
const stable = (x: unknown): string =>
  JSON.stringify(x, (_k, v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

/** seqs: sıralı kümelerin sırası (yalnızca "kayıt düzenlendi mi" sorusu için; sıra değişikliği de düzenlemedir). */
interface Flat { leaves: Map<string, string>; entities: Set<string>; seqs: Map<string, string> }
function flatten(s: State): Flat {
  const leaves = new Map<string, string>(), entities = new Set<string>(), seqs = new Map<string, string>();
  const walk = (x: unknown, key: string, schema: string): void => {
    if (schema === "updatedAt" || schema === "v" || x === undefined) return;
    if (UNITS.has(schema)) return void leaves.set(key, stable(x));
    if (Array.isArray(x)) {
      if (SETS.has(schema)) {
        seqs.set(key, JSON.stringify(x));
        return x.forEach((v) => leaves.set(key + "/#" + String(v), "1"));
      }
      if (ENTITY.has(schema)) {
        return x.forEach((el: { id: string }) => {
          entities.add(key + "/" + el.id);
          walk(el, key + "/" + el.id, schema + ".*");
        });
      }
      return void leaves.set(key, stable(x));
    }
    if (x && typeof x === "object") {
      for (const [k, v] of Object.entries(x)) walk(v, key ? key + "/" + k : k, schema ? schema + "." + k : k);
      return;
    }
    leaves.set(key, JSON.stringify(x));
  };
  walk(s, "", "");
  return { leaves, entities, seqs };
}

/** Tek tarafta yapılıp sonuçta kaybolan düzenlemeleri (ve kural dışı çatışma çözümlerini) listeler. */
function problems(b: State, l: State, r: State, out: State): string[] {
  const B = flatten(b), Lf = flatten(l), Rf = flatten(r), M = flatten(out);
  const errs: string[] = [];
  const changed = (f: Flat, k: string) => f.leaves.get(k) !== B.leaves.get(k);
  const keys = new Set([...B.leaves.keys(), ...Lf.leaves.keys(), ...Rf.leaves.keys()]);
  // Bir tarafın sildiği, diğerinin düzenlediği kayıt: düzenleyenin hali aynen kalmalı
  const kept: string[] = [];
  for (const [X, Y] of [[Lf, Rf], [Rf, Lf]]) {
    for (const e of B.entities) {
      if (X.entities.has(e) || !Y.entities.has(e)) continue;
      const under = [...keys].filter((k) => k.startsWith(e + "/"));
      const reordered = [...Y.seqs.keys()].some((k) => k.startsWith(e + "/") && Y.seqs.get(k) !== B.seqs.get(k));
      if (!reordered && !under.some((k) => changed(Y, k))) continue;
      kept.push(e);
      for (const k of under) if (M.leaves.get(k) !== Y.leaves.get(k)) errs.push("silinen ama düzenlenen kayıt kayboldu: " + k);
    }
  }
  const lWins = l.updatedAt > r.updatedAt;
  for (const k of keys) {
    if (kept.some((e) => k.startsWith(e + "/"))) continue;
    const lc = changed(Lf, k), rc = changed(Rf, k);
    if (!lc && !rc) continue;
    const ord = /^matches\/([^/]+)\/order\/#(.+)$/.exec(k);
    // Yanıtı iki tarafta da değişen kişinin sıradaki yeri, kazanan yanıta göre belirlenir
    if (ord) {
      const ak = "matches/" + ord[1] + "/att/" + ord[2];
      if (changed(Lf, ak) && changed(Rf, ak)) continue;
    }
    const lv = Lf.leaves.get(k), rv = Rf.leaves.get(k);
    let want: string | undefined;
    if (lc && !rc) want = lv;
    else if (rc && !lc) want = rv;
    else if (lv === rv) want = lv;
    else if (lv === undefined) want = rv;
    else if (rv === undefined) want = lv;
    else want = lWins ? lv : rv;
    if (M.leaves.get(k) !== want) errs.push(k + ": beklenen " + want + ", gelen " + M.leaves.get(k));
  }
  return errs;
}

/**
 * Sıra konumları: base'deki iki kişiden hiçbirine dokunulmadıysa base sırası, yalnızca
 * bir cihaz dokunduysa (çıkıp yeniden yazılma, sona geçme) o cihazdaki göreli sıra
 * korunmalı. Döndürür: [hatalar, tek taraflı denetlenen çift sayısı].
 */
function orderProblems(b: State, l: State, r: State, out: State): [string[], number] {
  const errs: string[] = [];
  let oneSided = 0;
  const tl = touchedBy.get(l) || new Set<string>(), tr = touchedBy.get(r) || new Set<string>();
  const pos = (xs: string[]) => new Map(xs.map((x, i) => [x, i]));
  for (const bm of b.matches) {
    const lm = l.matches.find((m) => m.id === bm.id), rm = r.matches.find((m) => m.id === bm.id), om = out.matches.find((m) => m.id === bm.id);
    if (!lm || !rm || !om) continue;
    const Bp = pos(bm.order), Lp = pos(lm.order), Rp = pos(rm.order), Op = pos(om.order);
    const common = bm.order.filter((x) => Lp.has(x) && Rp.has(x) && Op.has(x));
    for (let i = 0; i < common.length; i++) {
      for (let j = i + 1; j < common.length; j++) {
        const e = common[i], f = common[j];
        const by = (t: Set<string>) => t.has(bm.id + "|" + e) || t.has(bm.id + "|" + f);
        const byL = by(tl), byR = by(tr);
        if (byL && byR) continue;
        const src = byL ? Lp : byR ? Rp : Bp;
        if (byL || byR) oneSided++;
        if (src.get(e)! < src.get(f)! !== Op.get(e)! < Op.get(f)!) errs.push(bm.id + ": " + e + "/" + f + " sırası " + (byL ? "yerel" : byR ? "uzak" : "base") + " ile uyuşmuyor");
      }
    }
  }
  return [errs, oneSided];
}

function invariants(s: State): string[] {
  const errs: string[] = [];
  for (const m of s.matches as Match[]) {
    if (new Set(m.order).size !== m.order.length) errs.push(m.id + ": sırada tekrar");
    if (m.order.some((id) => m.att[id] !== "in")) errs.push(m.id + ": sırada 'Var' olmayan");
    if (Object.keys(m.att).some((id) => m.att[id] === "in" && !m.order.includes(id))) errs.push(m.id + ": sırada olmayan 'Var'");
    if (m.teams.a.some((id) => m.teams.b.includes(id))) errs.push(m.id + ": iki takımda birden");
  }
  if (new Set(s.matches.map((m) => m.id)).size !== s.matches.length) errs.push("tekrarlanan maç kimliği");
  return errs;
}

describe("rastgele özellik testi (tohumlu)", () => {
  it("tek tarafta yapılan hiçbir düzenleme kaybolmaz; sonuç normalize'dan geçer ve değişmezler korunur", () => {
    let cases = 0, oneSided = 0, shared = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const rnd = seeded(seed);
      const b = randomBase(rnd);
      for (let i = 0; i < 20; i++) {
        const tl = int(rnd, 1_001, 1_010), tr = int(rnd, 1_001, 1_010);
        const l = edit(b, rnd, "L" + i + "_", tl);
        const r = edit(b, rnd, "R" + i + "_", tr);
        const snap = JSON.stringify([b, l, r]);
        const out = merge3(b, l, r);
        const where = "tohum " + seed + ", deneme " + i;
        expect(JSON.stringify([b, l, r]), where).toBe(snap);
        expect(() => normalize(clone(out)), where).not.toThrow();
        expect(normalize(clone(out)), where).toEqual(out);
        expect(problems(b, l, r, out), where).toEqual([]);
        const [orderErrs, n] = orderProblems(b, l, r, out);
        expect(orderErrs, where).toEqual([]);
        oneSided += n;
        // İki tarafta da basılan "Ödedi" (aynı kimlik) tek kayıt kalır
        const pd = (s: State) => new Set(s.payments.filter((p) => p.id.startsWith("pd-") && !b.payments.some((q) => q.id === p.id)).map((p) => p.id));
        const both = [...pd(l)].filter((x) => pd(r).has(x));
        for (const x of both) expect(out.payments.filter((p) => p.id === x), where).toHaveLength(1);
        shared += both.length;
        expect(invariants(out), where).toEqual([]);
        expect(out.updatedAt, where).toBe(Math.max(tl, tr));
        // Sonuç üzerinde yeniden birleştirme hiçbir şeyi değiştirmez
        expect(merge3(out, out, out), where).toEqual(out);
        cases++;
      }
    }
    expect(cases).toBe(1200);
    // Denetimler gerçekten çalıştı: tek taraflı sıra değişikliği ve iki tarafta basılan "Ödedi" görüldü
    expect(oneSided).toBeGreaterThan(0);
    expect(shared).toBeGreaterThan(0);
  });
});

describe("şema v5 alanları: sakatlık, puan cetveli, turnuva, korner", () => {
  const sheet = (id: string, seats: string[][], rows: number[][]) => ({ id, t: 0, key: seats.flat().join(","), game: "okey", low: false, start: 0, seats, rows, done: false });

  it("iki cihazda işaretlenen sakatlar birleşir", () => {
    const b = base();
    const l = fork(b, TL), r = fork(b, TR);
    m1(l).injured.p0 = true;
    m1(r).injured.p1 = true;
    expect(m1(merge3(b, l, r)).injured).toEqual({ p0: true, p1: true });
  });

  it("farklı masaların puan cetvelleri ikisi de kalır; aynı masada yarım cetvel oluşmaz", () => {
    const b = base();
    m1(b).sheets = [sheet("s1", [["p0"], ["p1"]], [[5, 3]])];
    const l = fork(b, TL), r = fork(b, TR);
    // Yerel: yeni masa + s1'e bir el (iki kişilik); uzak: s1'e üçüncü oyuncuyu ekledi (eller aynı)
    m1(l).sheets.push(sheet("s2", [["p2"], ["p3"]], [[1, 2]]));
    m1(l).sheets[0].rows.push([2, 2]);
    m1(r).sheets[0] = { ...sheet("s1", [["p0"], ["p1"], ["p2"]], [[5, 3]]) };
    const out = merge3(b, l, r);
    expect(ids(m1(out).sheets)).toEqual(["s1", "s2"]);
    // s1 bütün olarak kazanan taraftan (uzak, updatedAt büyük): oyuncular ve eller aynı cetvelden
    expect(m1(out).sheets[0]).toEqual(m1(r).sheets[0]);
    expect(m1(out).sheets[1].rows).toEqual([[1, 2]]);
  });

  it("turnuvada iki cihazın verdiği farklı maç kararları birleşir", () => {
    const b = base();
    m1(b).bracket = { seeds: [["p0"], ["p1"], ["p2"], ["p3"]], picks: {} };
    const l = fork(b, TL), r = fork(b, TR);
    m1(l).bracket!.picks["0-0"] = { key: "p0|p1", win: "a" };
    m1(r).bracket!.picks["0-1"] = { key: "p2|p3", win: "b" };
    expect(m1(merge3(b, l, r)).bracket!.picks).toEqual({ "0-0": { key: "p0|p1", win: "a" }, "0-1": { key: "p2|p3", win: "b" } });
  });

  it("korner serisi bütün alınır (iki takımda birden seri oluşmaz)", () => {
    const b = base();
    m1(b).corners = { a: 0, b: 2 };
    const l = fork(b, TL), r = fork(b, TR);
    // Yerel: A korner kullandı (B'nin serisi sıfırlandı); uzak: B üçüncü kornerini kullandı
    m1(l).corners = { a: 1, b: 0 };
    m1(r).corners = { a: 0, b: 3 };
    expect(m1(merge3(b, l, r)).corners).toEqual({ a: 0, b: 3 });
  });

  it("eski sürümdeki cihazın buluttaki yeni veriye dokunmaması için sürüm korunur; v4 veri birleşince güncel sürüm olur", () => {
    const b = base();
    const old = { ...clone(b), v: 4 } as State;
    // @ts-expect-error: v4 verisinde bu alanlar yoktu
    old.matches.forEach((m) => { delete m.injured; delete m.sheets; delete m.log; });
    const out = merge3(null, migrate(old), fork(b, TR));
    expect(out.v).toBe(SCHEMA_VERSION);
    expect(m1(out).injured).toEqual({});
    expect(m1(out).sheets).toEqual([]);
    expect(m1(out).log).toEqual([]);
  });
});

describe("şema v6 alanları: katılım günlüğü", () => {
  const entry = (id: string, pid: string, ev: LogEntry["ev"], at: number, extra: Partial<LogEntry> = {}): LogEntry => ({ id, at, pid, ev, ...extra });

  it("iki cihazın yazdığı kayıtlar birleşir, hiçbiri kaybolmaz", () => {
    const b = base();
    m1(b).log = [entry("e0", "p0", "in", 100, { n: 1 })];
    const l = fork(b, TL), r = fork(b, TR);
    setAtt(m1(l), "p2", "in", true);
    m1(l).log.push(entry("eL", "p2", "in", 200, { n: 3 }));
    setAtt(m1(r), "p1", "out", true);
    m1(r).log.push(entry("eR", "p1", "out", 300, { from: "in" }));
    const out = merge3(b, l, r);
    expect(ids(m1(out).log)).toEqual(["e0", "eL", "eR"]);
    expect(m1(out).att).toEqual({ p0: "in", p1: "out", p2: "in" });
  });

  it("bir cihazın girdiği haber saati, diğer cihazın yeni kaydıyla birlikte korunur", () => {
    const b = base();
    m1(b).log = [entry("e0", "p0", "late", 100, { from: "in" })];
    const l = fork(b, TL), r = fork(b, TR);
    m1(l).log[0].said = 40;
    m1(r).log.push(entry("eR", "p3", "in", 300, { n: 2 }));
    const out = m1(merge3(b, l, r)).log;
    expect(out).toEqual([entry("e0", "p0", "late", 100, { from: "in", said: 40 }), entry("eR", "p3", "in", 300, { n: 2 })]);
  });

  it("bir cihazda süresi dolup boşaltılan günlük, diğer cihaz dokunmadıysa boş kalır", () => {
    const b = base();
    m1(b).status = "played";
    m1(b).log = [entry("e0", "p0", "in", 100, { n: 1 }), entry("e1", "p1", "in", 110, { n: 2 })];
    const l = fork(b, TL), r = fork(b, TR);
    m1(l).log = [];
    r.players[0].rating = 5;
    expect(m1(merge3(b, l, r)).log).toEqual([]);
  });

  it("gönderilen mesaj kayıtları mesaj mesaj birleşir; aynı mesajda yeni olan kalır", () => {
    const b = base();
    m1(b).sent = { invite: 100 };
    const l = fork(b, TL), r = fork(b, TR);
    m1(l).sent.teams = 200;
    m1(l).sent.teamsSig = 77;
    m1(l).sent.invite = 210;
    m1(r).sent.squad = 300;
    m1(r).sent.invite = 310;
    expect(m1(merge3(b, l, r)).sent).toEqual({ invite: 310, teams: 200, teamsSig: 77, squad: 300 });
  });

  it("v5 cihazının verisi birleşince v6 olur ve günlük alanı eklenir", () => {
    const b = base();
    const old = { ...clone(b), v: 5 } as State;
    // @ts-expect-error: v5 verisinde günlük yoktu
    old.matches.forEach((m) => { delete m.log; delete m.sent; });
    const r = fork(b, TR);
    m1(r).log = [entry("eR", "p0", "in", 300, { n: 1 })];
    const out = merge3(null, migrate(old), r);
    expect(out.v).toBe(SCHEMA_VERSION);
    expect(ids(m1(out).log)).toEqual(["eR"]);
    expect(m1(out).sent).toEqual({});
  });

  it("otomatik planlanan maç açılırken günlüğe kayıt düşmez: iki cihazın ayrı ayrı açtığı maç ikilenmez", () => {
    const mk = () => {
      const s = migrate(state([player("f1", "Sabit Sami", 3, "", { fixed: true }), player("p9", "Diğer Deniz")], []));
      s.settings.slots = [{ d: 2, t: "21:00" }];
      return s;
    };
    const b = mk();
    b.updatedAt = T0;
    const now = new Date(2026, 9, 11, 12, 0);
    const open = (t: number) => {
      const c = fork(b, t);
      const before = attSnapshot(c);
      ensureUpcoming(c, now);
      logChanges(c, before, t);
      return c;
    };
    const l = open(TL), r = open(TR);
    expect(l.matches.length).toBeGreaterThan(0);
    expect(l.matches.every((m) => m.log.length === 0 && m.att.f1 === "in")).toBe(true);
    const out = merge3(b, l, r);
    expect(out.matches.length).toBe(l.matches.length);
    expect(out.matches.every((m) => m.log.length === 0)).toBe(true);
  });

  it("sabit kişi başı ücret bir cihazda, IBAN öbüründe değişirse ikisi de kalır", () => {
    const b = base();
    const l = fork(b, TL), r = fork(b, TR);
    l.settings.fixedShare = 320;
    r.settings.iban = "TR00 DENEME";
    const out = merge3(b, l, r);
    expect([out.settings.fixedShare, out.settings.iban]).toEqual([320, "TR00 DENEME"]);
  });

  it("karar bekleyenler: eşikler ve \"Geç\" ertelemeleri iki cihazda ayrı ayrı değişirse hepsi kalır", () => {
    const b = base();
    b.snooze = { "late:p0": "2026-10-01", "noshow:p3": "2026-11-01" };
    const l = fork(b, TL), r = fork(b, TR);
    l.settings.lateLimit = 4;
    l.snooze["noshow:p1"] = "2026-11-10";
    r.settings.noShowLimit = 0;
    r.snooze = { "noshow:p3": "2026-11-01", "late:p2": "2026-11-12" }; // süresi geçen temizlendi
    const out = merge3(b, l, r);
    expect([out.settings.lateLimit, out.settings.noShowLimit]).toEqual([4, 0]);
    expect(out.snooze).toEqual({ "noshow:p3": "2026-11-01", "noshow:p1": "2026-11-10", "late:p2": "2026-11-12" });
    // Aynı öneri iki cihazda farklı günlere ertelenirse son değişiklik kazanır
    const l2 = fork(out, TL), r2 = fork(out, TR);
    l2.snooze["noshow:p1"] = "2026-11-20";
    r2.snooze["noshow:p1"] = "2026-11-25";
    expect(merge3(out, l2, r2).snooze["noshow:p1"]).toBe("2026-11-25");
  });

  it("iki cihazın ayrı ayrı öğrendiği banka adları birleşir; silinen ad geri gelmez", () => {
    const b = base();
    b.players[0].bank = ["ESKI GONDEREN"];
    const l = fork(b, TL), r = fork(b, TR);
    l.players[0].bank = ["ESKI GONDEREN", "DENEME KISI"];
    r.players[0].bank = ["ORNEK AD"];
    r.players[1].bank = ["UYDURMA SOYAD"];
    const out = merge3(b, l, r);
    expect(out.players[0].bank).toEqual(["DENEME KISI", "ORNEK AD"]);
    expect(out.players[1].bank).toEqual(["UYDURMA SOYAD"]);
    // Alanı hiç olmayan veriyle (eski cihaz) birleşince öğrenilenler kaybolmaz: düzenleme silmeye üstün
    const old = clone(b);
    delete old.players[0].bank;
    expect(merge3(b, l, old).players[0].bank).toEqual(["ESKI GONDEREN", "DENEME KISI"]);
  });
});

describe("şema v10: tenis etkinliği ve set skorları", () => {
  const tennisBase = (): State => {
    const m = allIn(match("m1", { kind: "tennis", agree: { fmt: "1", sets: "bo3" } }), ["p0", "p1", "p2", "p3"]);
    const s = migrate(state(roster(4), [m]));
    s.updatedAt = T0;
    return s;
  };
  const game = (id: string, a: string, b: string, pts: string[]): Game => ({ id, type: "tennis", label: id, a: [a], b: [b], cfg: { to: 6, last: 6, bestOf: 3, by2: true, serve: "" }, pts, first: "a", done: pts.length === 2, at: "2026-12-12" });

  it("iki cihazda girilen farklı maçlar birleşir; tür, oyun türü ve set kayıtları korunur", () => {
    const b = tennisBase();
    const l = fork(b, TL), r = fork(b, TR);
    m1(l).games.push(game("gL", "p0", "p1", ["s6-4", "s6-3"]));
    m1(r).games.push(game("gR", "p2", "p3", ["s7-6", "s6-7"]));
    const out = merge3(b, l, r);
    expect(m1(out).kind).toBe("tennis");
    expect(ids(m1(out).games)).toEqual(["gL", "gR"]);
    expect(m1(out).games.map((g) => [g.type, g.pts])).toEqual([["tennis", ["s6-4", "s6-3"]], ["tennis", ["s7-6", "s6-7"]]]);
    expect(out.v).toBe(SCHEMA_VERSION);
  });

  it("aynı maçın skoru iki cihazda düzeltilirse yarım set karışımı oluşmaz: maç bütün olarak tek cihazdan gelir", () => {
    const b = tennisBase();
    m1(b).games = [game("g1", "p0", "p1", ["s6-4"])];
    const l = fork(b, TL), r = fork(b, TR);
    m1(l).games[0].pts = ["s6-4", "s6-2"];
    m1(r).games[0].pts = ["s4-6", "s3-6"];
    const out = m1(merge3(b, l, r)).games[0].pts;
    expect([["s6-4", "s6-2"], ["s4-6", "s3-6"]]).toContainEqual(out);
  });

  it("canlı tutulan sayılar ve çiftlerde değiştirilen servis sırası öbür cihaza geçer (Kural 22.5)", () => {
    const b = tennisBase();
    m1(b).games = [{ ...game("g1", "p0", "p1", ["s6-4"]), a: ["p0", "p2"], b: ["p1", "p3"] }];
    const l = fork(b, TL), r = fork(b, TR);
    m1(l).games[0].pts = ["s6-4", "a", "a", "b"];
    m1(l).games[0].a = ["p2", "p0"];
    const out = m1(merge3(b, l, r)).games[0];
    expect(out.pts).toEqual(["s6-4", "a", "a", "b"]);
    expect(out.a).toEqual(["p2", "p0"]);
  });
});

describe("şema v11: tenis kort sırası (Kural 22.2)", () => {
  const base = (): State => {
    const m = allIn(match("m1", { kind: "tennis", agree: { fmt: "2", org: "rot", courts: "1", hours: "120" } }), ["p0", "p1", "p2", "p3", "p4"]);
    const s = migrate(state(roster(5), [m]));
    s.updatedAt = T0;
    return s;
  };
  const plan = (first: string): CourtPlan => ({ courts: 1, slot: 24, size: 2, rounds: [
    { m: [{ a: [first, "p1"], b: ["p2", "p3"] }], rest: ["p4"] },
    { m: [{ a: ["p4", "p2"], b: [first, "p3"] }], rest: ["p1"] },
  ] });
  const game = (id: string, slot: string): Game => ({ id, type: "tennis", label: id, a: ["p0", "p1"], b: ["p2", "p3"], cfg: { to: 4, last: 4, bestOf: 1, by2: true, serve: "" }, pts: ["a"], first: "a", done: false, at: "2026-12-19", slot });

  it("bir cihazda çıkarılan plan ve öbüründe açılan maç birleşir; maçın turdaki yeri korunur", () => {
    const b = base();
    m1(b).plan = plan("p0");
    const l = fork(b, TL), r = fork(b, TR);
    m1(r).games.push(game("g1", "0-0"));
    m1(l).games.push(game("g2", "1-0"));
    const out = m1(merge3(b, l, r));
    expect(out.plan).toEqual(plan("p0"));
    expect(out.games.map((g) => [g.id, g.slot]).sort()).toEqual([["g1", "0-0"], ["g2", "1-0"]]);
    expect(merge3(b, l, r).v).toBe(SCHEMA_VERSION);
  });

  it("iki cihazda ayrı ayrı yeniden çıkarılan plan karışmaz: turlar bütün olarak tek cihazdan gelir", () => {
    const b = base();
    m1(b).plan = plan("p0");
    const l = fork(b, TL), r = fork(b, TR);
    // Biri yalnızca turları, öbürü yalnızca tur süresini değiştirdi: alan alan birleşse karışık plan çıkardı
    m1(l).plan = plan("p4");
    m1(r).plan = { ...plan("p0"), slot: 30 };
    const out = m1(merge3(b, l, r)).plan!;
    expect([plan("p4"), { ...plan("p0"), slot: 30 }]).toContainEqual(out);
  });
});
