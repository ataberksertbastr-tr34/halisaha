/**
 * Eski uygulamanın "Yedeği kopyala" çıktısının (şema v1 ve v2) eksiksiz
 * içe aktarıldığını doğrular. v2 fikstürü gerçek eski uygulamada üretildi
 * (scripts/gen-legacy-fixture.ts), v1 fikstürü eski migrate() mantığına göre
 * elle hazırlandı. İsimler uydurmadır.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { BackupError, migrate, parseBackup } from "../src/domain/migrate";
import { SCHEMA_VERSION } from "../src/domain/schema";
import { shareOf, estShare, payersOf, billOf } from "../src/domain/money";
import { debts } from "../src/domain/ledger";
import { lineup } from "../src/domain/lineup";
import { computeStats } from "../src/domain/stats";
import { fieldOf } from "../src/domain/fields";
import { legacyMigrate, makeLegacy } from "./helpers/legacy";

const read = (f: string) => readFileSync(new URL("./fixtures/" + f, import.meta.url), "utf8");
const V1 = read("backup-v1.json");
const V2 = read("backup-v2-legacy.json");
const FAR_FUTURE = "2099-01-01";

describe("v6 → v7: defansif ve ofansif orta saha", () => {
  const v6 = {
    v: 6, settings: {}, fields: [],
    players: [
      { id: "a", name: "Ali Deneme", rating: 3, pos: "DEF" }, { id: "b", name: "Berk Deneme", rating: 3, pos: "MID" },
      { id: "c", name: "Cem Deneme", rating: 3, pos: "XX" },
    ],
    matches: [{ id: "m", date: "2026-10-15", time: "21:00", att: { a: "in" }, order: ["a"], guests: [{ id: "g", name: "Misafir Deneme", pos: "FWD" }] }],
  };

  it("v6 verisi aynen v7'ye taşınır; eski mevkiler korunur, tanınmayan mevki boşalır", () => {
    const s = migrate(v6);
    expect(s.v).toBe(SCHEMA_VERSION);
    expect(s.players.map((p) => p.pos)).toEqual(["DEF", "MID", ""]);
    expect(s.matches[0].guests[0].pos).toBe("FWD");
  });

  it("v7'de defansif ve ofansif orta saha (oyuncu ve misafir) korunur", () => {
    const v7 = JSON.parse(JSON.stringify(v6));
    v7.v = 7;
    v7.players[0].pos = "DM";
    v7.players[1].pos = "AM";
    v7.matches[0].guests[0].pos = "DM";
    const s = migrate(v7);
    expect(s.players.map((p) => p.pos)).toEqual(["DM", "AM", ""]);
    expect(s.matches[0].guests[0].pos).toBe("DM");
    // Yedekten geri yükleme de aynı
    expect(parseBackup(JSON.stringify(s)).players.map((p) => p.pos)).toEqual(["DM", "AM", ""]);
  });
});

describe("v7 → v8: sabit kişi başı ücret", () => {
  it("eski veride sabit ücret yok (0): saha ücreti bölünür; geçerli değer korunur, geçersiz 0 olur", () => {
    const v7 = { v: 7, settings: { price: 3840 }, players: [], matches: [] };
    const s = migrate(v7);
    expect(s.v).toBe(SCHEMA_VERSION);
    expect(s.settings.fixedShare).toBe(0);
    expect(s.settings.price).toBe(3840);
    expect(migrate({ ...v7, v: 8, settings: { fixedShare: 320 } }).settings.fixedShare).toBe(320);
    expect(migrate({ ...v7, v: 8, settings: { fixedShare: -5 } }).settings.fixedShare).toBe(0);
    expect(migrate({ ...v7, v: 8, settings: { fixedShare: "abc" } }).settings.fixedShare).toBe(0);
  });
});

describe("v8 → v9: karar bekleyenler (tekrarlanan ihlal önerisi)", () => {
  it("eski veride varsayılan eşikler (3 geç ödeme, 2 habersiz gelmeme) ve boş erteleme; diğer ayarlar korunur", () => {
    const v8 = { v: 8, settings: { price: 3840, fixedShare: 320, debtBlock: false }, players: [], matches: [] };
    const s = migrate(v8);
    expect(s.v).toBe(SCHEMA_VERSION);
    expect([s.settings.lateLimit, s.settings.noShowLimit]).toEqual([3, 2]);
    expect([s.settings.price, s.settings.fixedShare, s.settings.debtBlock]).toEqual([3840, 320, false]);
    expect(s.snooze).toEqual({});
  });

  it("geçerli eşik ve ertelemeler korunur, geçersizler düzelir; yedekten geri yüklemede kaybolmaz", () => {
    const raw = {
      v: 9, players: [], matches: [],
      settings: { lateLimit: 0, noShowLimit: "4" },
      snooze: { "late:p1": "2026-12-01", "noshow:p2": "2026-11-20", "noshow:p3": "yarın", "baska:p4": "2026-12-01", "late:": "2026-12-01", "late:p5": 7 },
    };
    const s = migrate(raw);
    expect([s.settings.lateLimit, s.settings.noShowLimit]).toEqual([0, 4]);
    expect(s.snooze).toEqual({ "late:p1": "2026-12-01", "noshow:p2": "2026-11-20" });
    expect(migrate({ ...raw, settings: { lateLimit: -2, noShowLimit: 99 } }).settings).toMatchObject({ lateLimit: 0, noShowLimit: 5 });
    expect(migrate({ ...raw, settings: { lateLimit: "abc", noShowLimit: null } }).settings).toMatchObject({ lateLimit: 3, noShowLimit: 2 });
    expect(migrate({ ...raw, snooze: ["late:p1"] }).snooze).toEqual({});
    const back = parseBackup(JSON.stringify(s));
    expect([back.settings.lateLimit, back.settings.noShowLimit, back.snooze]).toEqual([0, 4, { "late:p1": "2026-12-01", "noshow:p2": "2026-11-20" }]);
  });
});

describe("v9 → v10: tenis (Bölüm 22)", () => {
  const sets = { id: "g1", type: "sets", label: "1. oyun", a: ["p1"], b: ["p2"], cfg: { to: 25, last: 15, bestOf: 3, by2: true, serve: "rally" }, pts: ["a", "b", "a2"], first: "a", done: false, at: "2026-09-05" };
  it("eski veride değişen bir şey yok; güncel sürüme taşınır", () => {
    const v9 = { v: 9, settings: { price: 3840 }, players: [{ id: "p1", name: "Deneme Bir" }], matches: [{ id: "e1", kind: "volleyball", date: "2026-09-05", time: "20:00", status: "played", games: [sets] }] };
    const s = migrate(v9);
    expect(s.v).toBe(SCHEMA_VERSION);
    expect(s.matches[0].kind).toBe("volleyball");
    expect(s.matches[0].games[0]).toMatchObject({ type: "sets", pts: ["a", "b", "a2"] });
    expect(s.settings.price).toBe(3840);
  });

  it("tenis etkinliği, tenis oyunu ve set kayıtları korunur; bozuk kayıtlar ve bilinmeyen tür ayıklanır", () => {
    const tennis = { id: "g2", type: "tennis", label: "1. maç", a: ["p1"], b: ["p2"], cfg: { to: 6, last: 10, bestOf: 3, by2: true, serve: "" }, pts: ["s6-4", "s4-6", "s10-8", "s6", "x", "a"], first: "a", done: true, at: "2026-12-12" };
    const raw = { v: 10, settings: {}, players: [], matches: [
      { id: "t1", kind: "tennis", date: "2026-12-12", time: "19:00", agree: { fmt: "1", sets: "bo3m" }, games: [tennis] },
      { id: "x1", kind: "badminton", date: "2026-12-13", time: "19:00" },
    ] };
    const s = migrate(raw);
    const m = s.matches.find((x) => x.id === "t1")!;
    expect(m.kind).toBe("tennis");
    expect(m.agree).toEqual({ fmt: "1", sets: "bo3m" });
    expect(m.games[0]).toMatchObject({ type: "tennis", cfg: { to: 6, last: 10, bestOf: 3 }, pts: ["s6-4", "s4-6", "s10-8", "a"] });
    expect(s.matches.find((x) => x.id === "x1")!.kind).toBe("football");
    const back = parseBackup(JSON.stringify(s));
    expect(back.matches.find((x) => x.id === "t1")!.games[0].pts).toEqual(["s6-4", "s4-6", "s10-8", "a"]);
  });

});

describe("v10 → v11: tenis kort sırası (Kural 22.2)", () => {
  const tennisMatch = (extra: Record<string, unknown>) => ({ id: "t1", kind: "tennis", date: "2026-12-19", time: "19:00", agree: { org: "rot", courts: "1", hours: "120" }, ...extra });

  it("eski veride değişen bir şey yok; sürüm 11 olur", () => {
    const v10 = { v: 10, settings: { price: 3840 }, players: [{ id: "p1", name: "Deneme Bir" }], matches: [tennisMatch({ games: [{ id: "g1", type: "tennis", label: "1. maç", a: ["p1"], b: ["p2"], cfg: { to: 6, last: 6, bestOf: 3, by2: true, serve: "" }, pts: ["s6-4", "a"], first: "a", done: false, at: "2026-12-19" }] })] };
    const s = migrate(v10);
    expect(SCHEMA_VERSION).toBe(11);
    expect(s.v).toBe(11);
    expect(s.matches[0].plan).toBeUndefined();
    expect(s.matches[0].games[0].slot).toBeUndefined();
    expect(s.matches[0].games[0].pts).toEqual(["s6-4", "a"]);
    expect(s.matches[0].agree).toEqual({ org: "rot", courts: "1", hours: "120" });
  });

  it("kort sırası ve oyunun turdaki yeri korunur; bozuk kayıtlar ayıklanır", () => {
    const plan = { courts: 1, slot: 24, size: 2, rounds: [
      { m: [{ a: ["p1", "p2"], b: ["p3", "p4"] }, { a: ["p5"], b: [] }, "x"], rest: ["p5", 7] },
      { m: [{ a: ["p5", "p1"], b: ["p2", "p3"] }], rest: ["p4"] },
      "bozuk",
    ] };
    const game = (slot: unknown) => ({ id: "g" + String(slot), type: "tennis", label: "1. tur · 1. kort", a: ["p1", "p2"], b: ["p3", "p4"], cfg: { to: 4, last: 4, bestOf: 1, by2: true, serve: "" }, pts: ["a"], first: "a", done: false, at: "2026-12-19", slot });
    const s = migrate({ v: 11, settings: {}, players: [], matches: [tennisMatch({ plan, games: [game("0-0"), game("x-y"), game(3)] })] });
    const m = s.matches[0];
    expect(m.plan).toEqual({ courts: 1, slot: 24, size: 2, rounds: [
      { m: [{ a: ["p1", "p2"], b: ["p3", "p4"] }], rest: ["p5", "7"] },
      { m: [{ a: ["p5", "p1"], b: ["p2", "p3"] }], rest: ["p4"] },
    ] });
    expect(m.games.map((g) => g.slot)).toEqual(["0-0", undefined, undefined]);
    const back = parseBackup(JSON.stringify(s));
    expect(back.matches[0].plan).toEqual(m.plan);
    expect(back.matches[0].games[0].slot).toBe("0-0");
  });

  it("v12 (gelecek sürüm) verisi açılmaz", () => {
    expect(() => migrate({ v: 12, players: [], matches: [] })).toThrow(BackupError);
  });
});

describe("v2 yedeği (gerçek eski uygulama çıktısı)", () => {
  const raw = JSON.parse(V2);
  const s = parseBackup(V2);

  it("güncel şema sürümüne taşınır", () => {
    expect(s.v).toBe(SCHEMA_VERSION);
  });

  it("tüm oyuncular tüm alanlarıyla korunur", () => {
    expect(s.players).toHaveLength(raw.players.length);
    raw.players.forEach((p: Record<string, unknown>) => {
      const n = s.players.find((x) => x.id === p.id)!;
      expect(n).toBeTruthy();
      expect(n.name).toBe(p.name);
      expect(n.rating).toBe(p.rating);
      expect(n.pos).toBe(p.pos);
      expect(n.phone).toBe(p.phone);
      expect(n.active).toBe(p.active !== false);
    });
    expect(s.players.find((p) => p.name === "Veli Vural")!.active).toBe(false);
    expect(s.players.find((p) => p.name === "Forvet Fırat")!.phone).toBe("0555 000 00 01");
  });

  it("sahalar ve ayarlar korunur", () => {
    expect(s.fields).toEqual(raw.fields);
    expect(s.settings.iban).toBe(raw.settings.iban);
    expect(s.settings.ibanName).toBe(raw.settings.ibanName);
    expect(s.settings.price).toBe(3400);
    expect(s.settings.defaultFieldId).toBe(raw.settings.defaultFieldId);
    expect(s.settings.slots).toEqual(raw.settings.slots);
    expect(s.settings.gkFree).toBe(true);
    expect(s.settings.round).toBe(true);
  });

  it("maçlar: katılım, sıra, misafir, takımlar, skor, muafiyet, durum aynen", () => {
    expect(s.matches).toHaveLength(raw.matches.length);
    raw.matches.forEach((m: Record<string, unknown>) => {
      const n = s.matches.find((x) => x.id === m.id)!;
      for (const k of ["date", "time", "fieldId", "price", "format", "status", "att", "order", "guests", "exempt", "teams", "score"]) {
        expect(n[k as keyof typeof n], k).toEqual(m[k]);
      }
    });
  });

  it("borçlar, paylar ve istatistikler eski uygulamayla birebir aynı", () => {
    const LS = legacyMigrate(raw);
    const L = makeLegacy(LS, FAR_FUTURE);
    const mine = debts(s, FAR_FUTURE).map((d) => [d.id, d.total, d.n]);
    const theirs = L.debts().map((d: { id: string; total: number; n: number }) => [d.id, d.total, d.n]);
    expect(mine).toEqual(theirs);
    expect(mine.length).toBeGreaterThan(0);
    s.matches.forEach((m) => {
      const lm = LS.matches.find((x: { id: string }) => x.id === m.id);
      expect(shareOf(s, m)).toBe(L.shareOf(lm));
      expect(estShare(s, m)).toBe(L.estShare(lm));
      expect(payersOf(s, m)).toEqual(L.payersOf(lm));
      expect(lineup(s, m)).toEqual(L.lineup(lm));
    });
    expect(computeStats(s)).toEqual(L.computeStats());
  });

  it("ödeme işaretleri, maçın payı kadar o maça yazılmış ödeme kaydına dönüşür (v2→v3)", () => {
    const flags: [string, string][] = [];
    raw.matches.forEach((m: { id: string; paid: Record<string, boolean> }) => Object.keys(m.paid).forEach((id) => flags.push([m.id, id])));
    expect(flags.length).toBe(3);
    expect(s.payments.map((p) => [p.mid, p.pid]).sort()).toEqual(flags.sort());
    s.payments.forEach((p) => {
      const m = s.matches.find((x) => x.id === p.mid)!;
      expect(p.amount).toBe(shareOf(s, m));
      expect(p.at).toBe(m.date);
    });
    expect(s.matches.some((m) => "paid" in m)).toBe(false);
  });

  it("oynanmış maçın ödeme listesi ve payı dondurulur", () => {
    const m1 = s.matches.find((m) => m.status === "played")!;
    expect(m1.bill).toEqual({ payers: payersOf(s, m1), share: shareOf(s, m1) });
    expect(s.matches.find((m) => m.status === "open")!.bill).toBeUndefined();
  });

  it("yedek listesindeki misafir ödeme yapanlar arasında değildir", () => {
    const m1 = s.matches.find((m) => m.status === "played")!;
    const { wait } = lineup(s, m1);
    expect(wait).toHaveLength(1);
    expect(m1.guests.find((g) => g.id === wait[0])!.name).toBe("Misafir Mert");
    expect(payersOf(s, m1)).not.toContain(wait[0]);
  });
});

describe("v1 yedeği (eski şema)", () => {
  const raw = JSON.parse(V1);
  const s = parseBackup(V1);

  it("eski saha metni kayıtlı sahaya dönüşür ve varsayılan olur", () => {
    expect(s.fields).toHaveLength(1);
    expect(s.fields[0].name).toBe("Eski Saha Spor Kompleksi");
    expect(s.fields[0].price).toBe(2800);
    expect(s.settings.defaultFieldId).toBe(s.fields[0].id);
    expect((s.settings as unknown as Record<string, unknown>).field).toBeUndefined();
  });

  it("gk:true → mevki Kaleci; eksik telefon/seviye/aktif doldurulur", () => {
    expect(s.players.find((p) => p.id === "p1")!.pos).toBe("GK");
    expect(s.players.find((p) => p.id === "p9")!.pos).toBe("GK");
    expect(s.players.find((p) => p.id === "p2")!.pos).toBe("");
    expect(s.players.every((p) => p.phone === "")).toBe(true);
    expect(s.players.find((p) => p.id === "p7")!.rating).toBe(3);
    expect(s.players.find((p) => p.id === "p5")!.active).toBe(true);
    expect(s.players.find((p) => p.id === "p8")!.active).toBe(false);
    expect(s.players.some((p) => "gk" in p)).toBe(false);
  });

  it("maç saha isimleri sahaya bağlanır; kayıtsız saha adı korunur", () => {
    const m1 = s.matches.find((m) => m.id === "m1")!;
    expect(m1.fieldId).toBe(s.fields[0].id);
    const m2 = s.matches.find((m) => m.id === "m2")!;
    expect(m2.fieldId).toBe("");
    expect(fieldOf(s, m2)!.name).toBe("Komşu Saha");
  });

  it("eksik maç alanları (muafiyet, takımlar, format) eski davranışla doldurulur", () => {
    const m3 = s.matches.find((m) => m.id === "m3")!;
    expect(m3.exempt).toEqual({});
    expect(m3.teams).toEqual({ a: [], b: [] });
    expect(s.matches.find((m) => m.id === "m2")!.format).toBe(6);
    expect(s.matches.find((m) => m.id === "m1")!.guests[0].pos).toBe("");
  });

  it("tüm oyuncu, maç, katılım ve ödemeler korunur", () => {
    expect(s.players.map((p) => p.id)).toEqual(raw.players.map((p: { id: string }) => p.id));
    expect(s.matches.map((m) => m.id)).toEqual(raw.matches.map((m: { id: string }) => m.id));
    raw.matches.forEach((m: { id: string; att: object; order: string[]; paid: object; score?: object; status: string }) => {
      const n = s.matches.find((x) => x.id === m.id)!;
      expect(n.att).toEqual(m.att);
      expect(n.order).toEqual(m.order);
      // Ödeme işaretleri deftere taşındı: ödeyen olanlar birebir kayıt olarak var
      const payers = billOf(s, n).payers;
      const expected = Object.keys(m.paid).filter((id) => payers.includes(id)).sort();
      expect(s.payments.filter((p) => p.mid === m.id).map((p) => p.pid).sort()).toEqual(expected);
      expect(n.status).toBe(m.status);
      expect(n.score).toEqual(m.score ?? null);
    });
  });

  it("borçlar, paylar (yuvarlamasız) ve istatistikler eski uygulamayla aynı", () => {
    const LS = legacyMigrate(raw);
    const L = makeLegacy(LS, FAR_FUTURE);
    expect(debts(s, FAR_FUTURE).map((d) => [d.id, d.total, d.n])).toEqual(L.debts().map((d: { id: string; total: number; n: number }) => [d.id, d.total, d.n]));
    s.matches.forEach((m) => {
      const lm = LS.matches.find((x: { id: string }) => x.id === m.id);
      expect(shareOf(s, m)).toBe(L.shareOf(lm));
      expect(lineup(s, m)).toEqual(L.lineup(lm));
    });
    expect(computeStats(s)).toEqual(L.computeStats());
    // Yuvarlama kapalı: 2800 / 7 ödeyen = 400; ikinci maç 3000 / 4 = 750 (geç iptal dahil, kaleciler hariç)
    expect(shareOf(s, s.matches[0])).toBe(400);
    expect(shareOf(s, s.matches[1])).toBe(750);
  });

  it("sürüm alanı olmayan v1 de aynı şekilde taşınır", () => {
    const noV = { ...raw };
    delete noV.v;
    const s2 = migrate(noV);
    expect(s2.v).toBe(SCHEMA_VERSION);
    expect(s2.players).toHaveLength(raw.players.length);
    expect(s2.fields[0].name).toBe("Eski Saha Spor Kompleksi");
  });
});

describe("migration güvenceleri", () => {
  it("idempotent: taşınmış veri tekrar taşınınca değişmez", () => {
    const once = parseBackup(V2);
    const twice = migrate(JSON.parse(JSON.stringify(once)));
    expect(twice).toEqual(once);
    const v1once = parseBackup(V1);
    expect(migrate(JSON.parse(JSON.stringify(v1once)))).toEqual(v1once);
  });

  it("yeni yedek → yeniden yükleme turu kayıpsız", () => {
    const s = parseBackup(V2);
    expect(parseBackup(JSON.stringify(s))).toEqual(s);
  });

  it("bilinmeyen alanlar silinmez", () => {
    const raw = JSON.parse(V2);
    raw.extraTopLevel = { a: 1 };
    raw.players[0].note = "not";
    const s = migrate(raw) as unknown as Record<string, unknown> & { players: Record<string, unknown>[] };
    expect(s.extraTopLevel).toEqual({ a: 1 });
    expect(s.players[0].note).toBe("not");
  });

  it("geçersiz metinler reddedilir", () => {
    expect(() => parseBackup("")).toThrow(BackupError);
    expect(() => parseBackup("merhaba")).toThrow(BackupError);
    expect(() => parseBackup("[]")).toThrow(BackupError);
    expect(() => parseBackup('{"players":[]}')).toThrow(BackupError);
    expect(() => parseBackup('{"players":{},"matches":[]}')).toThrow(BackupError);
  });

  it("baştaki/sondaki boşluk ve BOM sorun değil (WhatsApp'tan kopyalama)", () => {
    expect(parseBackup("﻿  \n" + V2 + "\n ").players.length).toBe(17);
  });

  it("daha yeni sürümden gelen yedek veri kaybını önlemek için reddedilir", () => {
    const raw = JSON.parse(V2);
    raw.v = SCHEMA_VERSION + 1;
    try {
      parseBackup(JSON.stringify(raw));
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(BackupError);
      expect((e as BackupError).code).toBe("future");
    }
  });

  it("boş/geçersiz girdi varsayılan duruma döner (eski davranış)", () => {
    expect(migrate(null).players).toEqual([]);
    expect(migrate("x").matches).toEqual([]);
  });
});
