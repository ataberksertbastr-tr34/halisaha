/**
 * Oyuncu durum sayfası: yayınlanan veri yalnızca kadro ve sıradır (kişisel veri yok), yaklaşan
 * etkinliklerle sınırlıdır, takımlar yalnızca paylaşıldıysa görünür. İsimler uydurmadır.
 */
import { describe, expect, it } from "vitest";
import { mePlan, meStatus, newPubId, pubNames, pubSnapshot, validPubId } from "../src/domain/pubpage";
import { planGameCfg, planSig, slotId } from "../src/domain/courtplan";
import { newGame } from "../src/domain/scoring";
import { ensureUpcoming } from "../src/domain/schedule";
import { teamsSig } from "../src/domain/todo";
import { migrate } from "../src/domain/migrate";
import { merge3 } from "../src/sync/merge";
import { setLang } from "../src/i18n";
import type { State } from "../src/domain/types";
import { allIn, match, player, state } from "./helpers/factory";

setLang("tr");
const TODAY = "2026-10-11";
const NOW = new Date(2026, 9, 11, 12, 0);

/** 2+1 format (kontenjan 6): yedi kişi "Var", biri misafir; biri Belki. */
function setup(): State {
  const ps = [
    player("a", "Ali Deneme", 5, "GK", { phone: "0555 000 00 01", bank: ["ALİ DENEME"] }), player("b", "Berk Deneme", 1), player("c", "Cem Deneme"),
    player("d", "Deniz Deneme"), player("e", "Ege Deneme"), player("f", "Fatih Deneme"), player("h", "Hakan Deneme"),
  ];
  const m = match("m1", { date: "2026-10-15", time: "21:00", format: 2, guests: [{ id: "g1", name: "Misafir Mert", rating: 3, pos: "", host: "b" }] });
  allIn(m, ["a", "b", "c", "d", "e", "g1", "f"]);
  m.att.h = "maybe";
  const s = state(ps, [m], { iban: "TR11 2222", ibanName: "Organizatör Deneme" });
  s.fields.push({ id: "f1", name: "Deneme Halı Saha", address: "Gizli Sokak 5", link: "https://maps.app.goo.gl/deneme", phone: "0212 000 00 00", price: 3000, lat: null, lng: null });
  m.fieldId = "f1";
  return s;
}

describe("yayınlanan veri", () => {
  it("kadro sırasıyla, yedek sırasıyla, misafir işaretli; kesinleşme anı ve kuralı", () => {
    const s = setup();
    const p = pubSnapshot(s, NOW, TODAY);
    expect(p.v).toBe(1);
    expect(p.lang).toBe("tr");
    expect(p.events).toHaveLength(1);
    const e = p.events[0];
    expect(e).toMatchObject({ icon: "⚽", title: "Halı saha maçı", date: "2026-10-15", time: "21:00", venue: "Deneme Halı Saha", map: "https://maps.app.goo.gl/deneme", cap: 6, lockRule: "1.4", maybe: 1 });
    expect(e.playing).toEqual([{ n: "Ali Deneme", f: 1 }, { n: "Berk Deneme" }, { n: "Cem Deneme" }, { n: "Deniz Deneme" }, { n: "Ege Deneme" }, { n: "Misafir Mert", g: 1 }]);
    expect(e.wait).toEqual([{ n: "Fatih Deneme" }]);
    expect(e.lockAt).toBe(new Date(2026, 9, 14, 21, 0).getTime());
    expect(e.teams).toBeUndefined();
  });

  it("telefon, IBAN, seviye, mevki, adres, banka adı, borç ve getiren yazılmaz", () => {
    const s = setup();
    const json = JSON.stringify(pubSnapshot(s, NOW, TODAY));
    for (const secret of ["0555", "TR11", "Organizatör Deneme", "Gizli Sokak", "0212", "ALİ DENEME", "GK", "rating", "host", "phone", "\"b\"", "3000"]) expect(json).not.toContain(secret);
  });

  it("takımlar yalnızca paylaşıldıysa ve paylaşıldığı gibi duruyorsa", () => {
    const s = setup();
    const m = s.matches[0];
    m.teams = { a: ["a", "b", "c"], b: ["d", "e", "g1"] };
    expect(pubSnapshot(s, NOW, TODAY).events[0].teams).toBeUndefined();
    m.sent.teams = 1;
    m.sent.teamsSig = teamsSig(m);
    const t = pubSnapshot(s, NOW, TODAY).events[0].teams!;
    expect([t.a.name, t.b.name, t.a.color, t.b.color]).toEqual(["Sarılar", "Turuncular", "#E6CF3A", "#EE7A2C"]);
    expect(t.b.ids).toEqual([{ n: "Deniz Deneme" }, { n: "Ege Deneme" }, { n: "Misafir Mert", g: 1 }]);
    // Paylaşıldıktan sonra takas: eski hâli yayınlanmaz, yenisi de paylaşılmadan görünmez
    m.teams = { a: ["a", "b", "d"], b: ["c", "e", "g1"] };
    expect(pubSnapshot(s, NOW, TODAY).events[0].teams).toBeUndefined();
  });

  it("yalnızca açık ve yaklaşan ilk üç etkinlik (14 gün); maç saatinden 3 saat sonrasına kadar görünür", () => {
    const s = setup();
    const mk = (id: string, date: string, extra = {}) => s.matches.push(match(id, { date, time: "21:00", ...extra }));
    mk("old", "2026-10-08");
    mk("cancel", "2026-10-13", { status: "cancelled" });
    mk("played", "2026-10-12", { status: "played" });
    mk("ev", "2026-10-17", { kind: "paintball", title: "Şile Paintball", cap: 12, time: "11:00" });
    mk("m2", "2026-10-20");
    mk("m3", "2026-10-22");
    mk("far", "2026-10-26");
    expect(pubSnapshot(s, NOW, TODAY).events.map((e) => e.date)).toEqual(["2026-10-15", "2026-10-17", "2026-10-20"]);
    const ev = pubSnapshot(s, NOW, TODAY).events[1];
    expect([ev.icon, ev.title, ev.lockRule, ev.cap]).toEqual(["🎯", "Şile Paintball", "15.3", 12]);
    // Maç günü 23:30'da hâlâ görünür, ertesi sabah görünmez
    expect(pubSnapshot(s, new Date(2026, 9, 15, 23, 30), "2026-10-15").events[0].date).toBe("2026-10-15");
    expect(pubSnapshot(s, new Date(2026, 9, 16, 9, 0), "2026-10-16").events[0].date).toBe("2026-10-17");
  });
});

describe("otomatik açılmış maçlar", () => {
  it("organizatörün el sürmediği otomatik maç görünmez; içine yazılan ya da daveti gönderilen görünür", () => {
    // Salı ve Perşembe 21:00: 13, 15, 20, 22 Ekim kendiliğinden açılır
    const s = state([player("a", "Ali Deneme"), player("s", "Sabit Selim", 3, "", { fixed: true })]);
    ensureUpcoming(s, NOW);
    const at = (d: string) => s.matches.find((m) => m.date === d)!;
    expect(pubSnapshot(s, NOW, TODAY).events).toEqual([]);
    at("2026-10-15").att.a = "in";
    at("2026-10-15").order.push("a");
    at("2026-10-20").sent = { invite: NOW.getTime() };
    expect(pubSnapshot(s, NOW, TODAY).events.map((e) => e.date)).toEqual(["2026-10-15", "2026-10-20"]);
    // Elle açılan maç boş olsa da görünür
    s.matches.push(match("elle", { date: "2026-10-17", time: "11:00" }));
    expect(pubSnapshot(s, NOW, TODAY).events.map((e) => e.date)).toEqual(["2026-10-15", "2026-10-17", "2026-10-20"]);
  });
});

describe("sayfa kimliği ve ayarı", () => {
  it("rastgele, 24 karakter, karışabilecek harfler yok; biçim denetimi", () => {
    const id = newPubId();
    expect(id).toMatch(/^[a-z2-9]{24}$/);
    expect(id).not.toMatch(/[lo01]/);
    expect(newPubId()).not.toBe(id);
    expect(validPubId(id)).toBe(true);
    for (const bad of ["", "kisa", "BUYUKHARFLERLEOLMAZ12345", "nokta.ile/olmaz-12345678", "a".repeat(41)]) expect(validPubId(bad)).toBe(false);
  });

  it("eski veride kapalı; bozuk kimlik kapatır; eşitlemede iki cihazdan biri açtıysa açık kalır", () => {
    expect(migrate({ v: 5, settings: {}, players: [], matches: [] }).settings.pubId).toBe("");
    expect(migrate({ v: 6, settings: { pubId: "../baska-yol" }, players: [], matches: [] }).settings.pubId).toBe("");
    const b = migrate(setup());
    b.updatedAt = 1000;
    const l = { ...(JSON.parse(JSON.stringify(b)) as State), updatedAt: 2000 }, r = { ...(JSON.parse(JSON.stringify(b)) as State), updatedAt: 3000 };
    const id = newPubId();
    l.settings.pubId = id;
    r.players[0].rating = 4;
    const out = merge3(b, l, r);
    expect([out.settings.pubId, out.players[0].rating]).toEqual([id, 4]);
  });
});

describe("kişi başı ücret (Kural 2.1–2.3, 15.4)", () => {
  it("tahmin ve kesinleşince ödenecek pay; kaleci ücretsiz işaretli (Kural 2.1)", () => {
    // 3000 ₺, ödeyen beş kişi (kaleci Ali ücretsiz): 600 ₺
    const e = pubSnapshot(setup(), NOW, TODAY).events[0];
    expect(e).toMatchObject({ fee: 600, feeLocked: 600, feeRule: "2.3" });
    expect(e.feeFixed).toBeUndefined();
    expect(e.playing.filter((x) => x.f).map((x) => x.n)).toEqual(["Ali Deneme"]);
  });

  it("az kişi yazılıyken tahmin kontenjana bölünür, kesinleşme anından sonraki pay yazılanlara", () => {
    const s = setup();
    const m = s.matches[0];
    m.att = { a: "in", b: "in" };
    m.order = ["a", "b"];
    // 2+1 kontenjanında ödeyecek dört kişi (iki kaleci hariç) → ~750; kesinleşirse tek ödeyen Berk → 3000
    expect(pubSnapshot(s, NOW, TODAY).events[0]).toMatchObject({ fee: 750, feeLocked: 3000 });
  });

  it("sabit kişi başı ücret tahmin değildir", () => {
    const s = setup();
    s.settings.fixedShare = 250;
    expect(pubSnapshot(s, NOW, TODAY).events[0]).toMatchObject({ fee: 250, feeLocked: 250, feeFixed: 1, feeRule: "2.3" });
  });

  it("ücretsiz etkinlikte ücret ve ücretsiz işareti yok; kaleciler ödüyorsa işaret yok", () => {
    const s = setup();
    s.matches[0].price = 0;
    const e = pubSnapshot(s, NOW, TODAY).events[0];
    expect(e.fee).toBeUndefined();
    expect(e.feeLocked).toBeUndefined();
    expect(e.playing.some((x) => x.f)).toBe(false);
    const t = setup();
    t.settings.gkFree = false;
    const p = pubSnapshot(t, NOW, TODAY).events[0];
    expect(p.playing.some((x) => x.f)).toBe(false);
    expect(p.fee).toBe(500);
  });

  it("etkinlik: kontenjana bölünen tahmin, kesinleşince katılanlara; ödeme kuralı 15.4", () => {
    const s = setup();
    const ev = match("p1", { kind: "paintball", title: "Paintball", date: "2026-10-18", time: "10:00", cap: 10, price: 1000 });
    allIn(ev, ["a", "b", "c", "d"]);
    s.matches.push(ev);
    const e = pubSnapshot(s, NOW, TODAY).events.find((x) => x.date === "2026-10-18")!;
    expect(e).toMatchObject({ fee: 100, feeLocked: 250, feeRule: "15.4" });
    // Kaleci işareti yalnızca halı sahada
    expect(e.playing.some((x) => x.f)).toBe(false);
  });
});

describe("Ben kimim? (oyuncunun kendi seçimi)", () => {
  it("seçilebilecek adlar: kadro ve yedek, misafirler hariç, tekrarsız, Türkçe alfabe sırasıyla", () => {
    const s = setup();
    s.players.push(player("i", "İlker Deneme"), player("c2", "Çağrı Deneme"), player("z", "Zafer Deneme"));
    const m2 = match("m2", { date: "2026-10-17", time: "11:00" });
    allIn(m2, ["a", "i", "c2"]);
    s.matches.push(m2);
    const names = pubNames(pubSnapshot(s, NOW, TODAY));
    expect(names).toEqual(["Ali Deneme", "Berk Deneme", "Cem Deneme", "Çağrı Deneme", "Deniz Deneme", "Ege Deneme", "Fatih Deneme", "İlker Deneme"]);
    // Belki diyen (Hakan) ve hiç yazılmayan (Zafer) listede yok; misafir seçilemez
    expect(names).not.toContain("Misafir Mert");
  });

  it("kadroda kaçıncı, yedekte kaçıncı ya da yok; takımlar paylaşıldıysa takımı", () => {
    const s = setup();
    const e = pubSnapshot(s, NOW, TODAY).events[0];
    expect(meStatus(e, "Cem Deneme")).toEqual({ k: "in", n: 3, team: "" });
    expect(meStatus(e, "Fatih Deneme")).toEqual({ k: "wait", n: 1 });
    expect(meStatus(e, "Hakan Deneme")).toEqual({ k: "out" });
    // Misafirle aynı adı seçen biri misafirin yerini sahiplenmez; boş seçim hiçbir şeye uymaz
    expect(meStatus(e, "Misafir Mert")).toEqual({ k: "out" });
    expect(meStatus(e, "")).toEqual({ k: "out" });
    const m = s.matches[0];
    m.teams = { a: ["a", "b", "c"], b: ["d", "e", "g1"] };
    m.sent.teams = 1;
    m.sent.teamsSig = teamsSig(m);
    const t = pubSnapshot(s, NOW, TODAY).events[0];
    expect(meStatus(t, "Cem Deneme")).toEqual({ k: "in", n: 3, team: t.teams!.a.name });
    expect(meStatus(t, "Deniz Deneme")).toEqual({ k: "in", n: 4, team: t.teams!.b.name });
  });
});

describe("tenis kort sırası (Kural 22.2)", () => {
  /** 5 kişi, 1 kort çiftler; biri misafir. Sıra elle yazılır ki test belirli olsun. */
  function tennis(): State {
    const ps = [player("a", "Ali Deneme"), player("b", "Berk Deneme"), player("c", "Cem Deneme"), player("d", "Deniz Deneme")];
    const m = match("t1", { kind: "tennis", cap: 6, date: "2026-10-15", time: "19:00", agree: { org: "rot" }, guests: [{ id: "g1", name: "Misafir Mert", rating: 3, pos: "", host: "b" }] });
    allIn(m, ["a", "b", "c", "d", "g1"]);
    m.plan = {
      courts: 1, slot: 30, size: 2,
      rounds: [
        { m: [{ a: ["a", "b"], b: ["c", "d"] }], rest: ["g1"] },
        { m: [{ a: ["a", "g1"], b: ["b", "c"] }], rest: ["d"] },
        { m: [{ a: ["g1", "d"], b: ["b", "c"] }], rest: ["a"] },
      ],
    };
    return state(ps, [m]);
  }

  it("yalnızca paylaşıldıysa ve paylaşıldığı gibi duruyorsa; turun saati, taraflar, bekleyen ve bitmiş maçın skoru", () => {
    const s = tennis();
    const m = s.matches[0];
    expect(pubSnapshot(s, NOW, TODAY).events[0].plan).toBeUndefined();
    m.sent.plan = 1;
    m.sent.planSig = planSig(m.plan!);
    const g = newGame(m, "tennis", ["a", "b"], ["c", "d"], "1. tur", m.date);
    g.cfg = planGameCfg(m.plan!, g.cfg);
    g.slot = slotId(0, 0);
    g.pts = ["s4-2"] as never;
    m.games.push(g);
    const p = pubSnapshot(s, NOW, TODAY).events[0].plan!;
    expect([p.courts, p.slot, p.rounds.map((r) => r.t)]).toEqual([1, 30, ["19:00", "19:30", "20:00"]]);
    expect(p.rounds[0]).toEqual({ t: "19:00", m: [{ a: [{ n: "Ali Deneme" }, { n: "Berk Deneme" }], b: [{ n: "Cem Deneme" }, { n: "Deniz Deneme" }], s: "4-2", w: "a" }], rest: [{ n: "Misafir Mert", g: 1 }] });
    expect(p.rounds[1].m[0].s).toBeUndefined();
    expect(JSON.stringify(p)).not.toMatch(/rating|host|phone/);
    // Sıra yeniden çıkarıldı: eski hâli yayınlanmaz, yenisi de paylaşılmadan görünmez
    m.plan!.rounds.reverse();
    expect(pubSnapshot(s, NOW, TODAY).events[0].plan).toBeUndefined();
  });

  it("Ben kimim?: oynadığı ve beklediği turlar; misafir kaydı ve sırada olmayan eşleşmez", () => {
    const s = tennis();
    const m = s.matches[0];
    m.sent.plan = 1;
    m.sent.planSig = planSig(m.plan!);
    const e = pubSnapshot(s, NOW, TODAY).events[0];
    expect(mePlan(e, "Ali Deneme")).toEqual({ play: [1, 2], rest: [3] });
    expect(mePlan(e, "Berk Deneme")).toEqual({ play: [1, 2, 3], rest: [] });
    expect(mePlan(e, "Misafir Mert")).toBeNull();
    expect(mePlan(e, "Kimse Deneme")).toBeNull();
    expect(mePlan(e, "")).toBeNull();
    expect(mePlan({ ...e, plan: undefined }, "Ali Deneme")).toBeNull();
  });
});
