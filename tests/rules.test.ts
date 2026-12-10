/** KURALLAR.md ayrıştırma, arama ve paylaşım metni. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { bookShareText, changeIds, findRule, matchesRule, parseRules, PREDATORS_ABOUT, ruleChanges, ruleNewsText, ruleShareText, ruleSnapshot, sectionOf, sectionShareText } from "../src/domain/rules";

const md = readFileSync(new URL("../KURALLAR.md", import.meta.url), "utf8");
const book = parseRules(md);

describe("kural kitabı", () => {
  it("başlık, alt başlık, 13 altın kural (iki grup) ve 22 bölüm", () => {
    expect(book.title).toBe("Halı Saha ve Etkinlik Kuralları");
    expect(book.subtitle).toMatch(/^Predators/);
    expect(book.intro.length).toBeGreaterThan(40);
    expect(book.golden).toHaveLength(13);
    expect(book.goldenGroups.map((g) => [g.title, g.items.length])).toEqual([["Halı sahada", 10], ["Grupta ve etkinliklerde", 3]]);
    expect(book.golden[2].text).toContain("IBAN");
    expect(book.sections.map((s) => s.num)).toEqual(Array.from({ length: 22 }, (_, i) => String(i + 1)));
    expect(book.notes).toHaveLength(3);
  });
  it("üç kısım: halı saha, grup, etkinlikler", () => {
    expect(book.parts.map((p) => p.num + " " + p.title)).toEqual(["1 Halı Saha", "2 Grup ve Uygulama", "3 Etkinlikler"]);
    expect(book.sections.filter((s) => s.part === "1").map((s) => s.num)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12"]);
    expect(book.sections.filter((s) => s.part === "2").map((s) => s.num)).toEqual(["13", "14"]);
    expect(book.sections.filter((s) => s.part === "3").map((s) => s.title)).toEqual(["Etkinliklerde Genel Kurallar", "Paintball", "Airsoft", "Voleybol", "Ayak Tenisi", "Masa Tenisi", "Kıraathane", "Tenis"]);
    expect(sectionOf(book, "17.4")?.title).toBe("Airsoft");
  });
  it("Bölüm 22: tenis (kort, format, sayı, tie-break, servis, oyun, kararlar, düzen)", () => {
    expect(sectionOf(book, "22.3")?.title).toBe("Tenis");
    expect(book.sections[21].items.map((i) => i.id + " " + i.title)).toEqual([
      "22.1 Kort ve ücret", "22.2 Format ve kort sırası", "22.3 Sayı sistemi", "22.4 Tie-break",
      "22.5 Servis", "22.6 Top oyunda", "22.7 Kararlar", "22.8 Ekipman ve kort düzeni",
    ]);
    expect(findRule(book, "22.3")!.text).toMatch(/15, 30, 40/);
    expect(findRule(book, "22.4")!.text).toMatch(/7 sayıya/);
    expect(findRule(book, "15.1")!.text).toMatch(/masa tenisi, tenis ve kıraathane/);
    expect(book.notes[0]).toMatch(/etkinlikler \(Bölüm 15–22\)/);
  });
  it("vurgulu maddeler: sıfır tolerans ve güvenlik", () => {
    const flagged = book.sections.flatMap((s) => s.items).filter((i) => i.flag).map((i) => i.id + " " + i.flag);
    expect(flagged).toEqual(["9.1 Sıfır tolerans", "16.2 Güvenlik", "17.2 Güvenlik", "17.4 Güvenlik"]);
    expect(findRule(book, "9.1")!.title).toBe("Kavga ve fiziksel saldırı");
    expect(ruleShareText(findRule(book, "9.1")!, "Altın kural")).toMatch(/^⚠️ Kural 9\.1 – Kavga/);
  });
  it("yaptırımlar özet tablosu", () => {
    expect(book.appendixTitle).toBe("Yaptırımlar Özet Tablosu");
    expect(book.sanctions).toHaveLength(16);
    expect(book.sanctions.every((r) => r.rules.length > 0 && r.violation && r.sanction)).toBe(true);
    const fight = book.sanctions.find((r) => r.rules.includes("9.1"))!;
    expect(fight.severe).toBe(true);
    const allIds = new Set(book.sections.flatMap((s) => s.items.map((i) => i.id)));
    expect(book.sanctions.flatMap((r) => r.rules).filter((x) => !allIds.has(x))).toEqual([]);
  });
  it("her madde numarası, başlığı ve metniyle", () => {
    const r = findRule(book, "2.3")!;
    expect(r.title).toBe("Ödeme zamanı (IBAN disiplini)");
    expect(r.text).toMatch(/^Saha ücreti maça çıkmadan önce/);
    expect(book.sections[0].items.map((i) => i.id)).toEqual(["1.1", "1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9"]);
    const total = book.sections.reduce((n, s) => n + s.items.length, 0);
    expect(total).toBe(130); // grep -c "^\*\*N.N " KURALLAR.md
  });
  it("Bölüm 14: uygulama kullanımda, esas alınan kayıt (Kural 14.1–14.4)", () => {
    expect(book.sections[13].items.map((i) => i.id + " " + i.title)).toEqual([
      "14.1 Uygulama", "14.2 Katılım ve duyurular", "14.3 Esas alınan kayıt", "14.4 Test ve geri bildirim",
    ]);
    expect(findRule(book, "14.1")!.text).not.toMatch(/yapım aşaması/);
    expect(findRule(book, "14.3")!.text).toMatch(/uygulamadaki kayıt esas alınır/);
  });
  it("metindeki her \"Kural N.N\" atfı var olan bir maddeye gider", () => {
    const ids = new Set(book.sections.flatMap((s) => s.items.map((i) => i.id)));
    const refs = [...md.matchAll(/Kural (\d+\.\d+)(?:[–-](\d+\.\d+))?/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean) as string[];
    expect(refs.length).toBeGreaterThan(20);
    expect(refs.filter((r) => !ids.has(r))).toEqual([]);
  });
  it("arama Türkçe karakterden bağımsız ve numarayla çalışır", () => {
    const all = book.sections.flatMap((s) => s.items);
    expect(all.filter((i) => matchesRule(i, "kucuk")).length).toBeGreaterThan(0);
    expect(all.filter((i) => matchesRule(i, "ÇİVİLİ")).map((i) => i.id)).toEqual(["4.3"]);
    expect(all.filter((i) => matchesRule(i, "2.3")).map((i) => i.id)).toEqual(["2.3"]);
    expect(all.filter((i) => matchesRule(i, "kural 1.5")).map((i) => i.id)).toEqual(["1.5"]);
    expect(all.filter((i) => matchesRule(i, "geç iptal")).map((i) => i.id)).toContain("1.5");
  });
  it("bölüm paylaşımı: başlık, kısım ve bütün maddeler sırayla, tek mesajda", () => {
    const txt = sectionShareText(book, "17");
    expect(txt.split("\n")[0]).toBe("📖 *Bölüm 17 – Airsoft*");
    expect(txt.split("\n")[1]).toBe("_Kısım 3 · Etkinlikler_");
    const ids = [...txt.matchAll(/\*(17\.\d+) /g)].map((m) => m[1]);
    expect(ids).toEqual(sectionOf(book, "17.1")!.items.map((i) => i.id));
    // Güvenlik maddesi işaretli; markdown yıldızları kalmaz
    expect(txt).toContain("⚠️ *17.2 ");
    expect(txt).not.toContain("**");
    expect(txt.trim().endsWith("— Predators · Halı Saha ve Etkinlik Kuralları")).toBe(true);
    expect(sectionShareText(book, "99")).toBe("");
  });
  it("kitap paylaşımı: Predators tanıtımı, giriş, altın kurallar, 22 bölümün bütün maddeleri ve yaptırımlar", () => {
    const txt = bookShareText(book);
    expect(txt.split("\n")[0]).toBe("📘 *HALI SAHA VE ETKİNLİK KURALLARI*");
    expect(txt).toContain(PREDATORS_ABOUT);
    expect(txt).toContain(book.intro);
    expect(txt).toContain("⭐ *ALTIN KURALLAR*");
    expect(txt).toContain("*KISIM 3 · ETKİNLİKLER*");
    for (const s of book.sections) expect(txt).toContain("📖 *" + s.num + ". " + s.title + "*");
    for (const it of book.sections.flatMap((s) => s.items)) expect(txt).toContain("*" + it.id + " " + it.title);
    expect(txt).toContain("*YAPTIRIMLAR ÖZET TABLOSU*");
    expect(txt).toContain("(Kural 9.1)");
    expect(txt).not.toContain("**");
    // WhatsApp'ın tek mesaj sınırının (65.536) çok altında
    expect(txt.length).toBeLessThan(40_000);
  });
  it("paylaşım metni", () => {
    expect(ruleShareText(findRule(book, "2.3")!, "Altın kural")).toMatch(/^📖 Kural 2\.3 – Ödeme zamanı \(IBAN disiplini\)\nSaha ücreti/);
    expect(ruleShareText(findRule(book, "A5")!, "Altın kural")).toBe("⭐ Altın kural 5\nÇivili krampon, saat, yüzük ve kolye yok.");
  });
});

describe("kural kitabı değişikliği duyurusu (Kural 12.2)", () => {
  const book = parseRules(md);
  const seen = ruleSnapshot(book);
  // Uydurma bir güncelleme: 2.4'ün metni değişir, 14.2 çıkarılır, 3. altın kural değişir, yeni 14.9 eklenir
  const edited = md
    .replace("borcunu kapatmadan bir sonraki maçın kadrosuna yazılamaz", "borcunu kapatmadan hiçbir etkinliğe yazılamaz")
    .replace(/\n\*\*14\.2 [^\n]*\n/, "\n")
    .replace("3. Saha ücreti maçtan önce IBAN’a;", "3. Saha ücreti en geç maç günü IBAN’a;")
    .replace(/(\n\*\*14\.1 )/, "\n**14.9 Deneme maddesi:** Uydurma test maddesi.\n$1");
  const next = parseRules(edited);

  it("parmak izi her maddeyi (altın kurallar dahil) kısa bir özetle tutar", () => {
    const n = book.golden.length + book.sections.reduce((k, s) => k + s.items.length, 0);
    expect(Object.keys(seen)).toHaveLength(n);
    expect(seen["2.4"][1]).toBe("Borçlu oyuncu");
    expect(seen["A3"][1]).toBe("");
    expect(seen["2.4"][0]).toMatch(/^[0-9a-z]{1,7}$/);
    // Aynı kitap: değişiklik yok
    expect(ruleChanges(book, seen)).toEqual({ items: [], removed: [] });
    expect(ruleChanges(book, JSON.parse(JSON.stringify(seen)))).toEqual({ items: [], removed: [] });
  });

  it("yalnızca vurgu ya da boşluk farkı değişiklik sayılmaz; başlık ve bayrak sayılır", () => {
    const bold = parseRules(md.replace("bir sonraki maçın kadrosuna", "bir **sonraki** maçın   kadrosuna"));
    expect(ruleChanges(bold, seen).items).toEqual([]);
    const title = parseRules(md.replace("**2.4 Borçlu oyuncu:**", "**2.4 Borçlu üye:**"));
    expect(changeIds(ruleChanges(title, seen))).toEqual(["2.4"]);
    const flag = parseRules(md.replace("**2.4 Borçlu oyuncu:**", "**2.4 [Sıfır tolerans] Borçlu oyuncu:**"));
    expect(changeIds(ruleChanges(flag, seen))).toEqual(["2.4"]);
  });

  it("değişen, eklenen ve çıkarılan maddeler kitap sırasıyla", () => {
    const c = ruleChanges(next, seen);
    expect(c.items.map((x) => [x.it.id, x.added])).toEqual([["A3", false], ["2.4", false], ["14.9", true]]);
    expect(c.removed).toEqual([{ id: "14.2", title: seen["14.2"][1] }]);
    expect(changeIds(c)).toEqual(["A3", "2.4", "14.9", "14.2"]);
  });

  it("duyuru: yeni hâller, kaldırılanlar, 12.2 notu ve imza tek mesajda", () => {
    const txt = ruleNewsText(next, ruleChanges(next, seen));
    const parts = txt.split("\n\n");
    expect(parts[0]).toBe("📣 *Kural kitabı güncellendi*\nYeni ve değişen maddeler:");
    expect(parts[1]).toBe("⭐ *Altın kural 3:* Saha ücreti en geç maç günü IBAN’a; borcu olan sonraki maça yazılamaz.");
    expect(parts[2]).toBe("*2.4 Borçlu oyuncu:* Önceki maçtan borcu olan oyuncu, borcunu kapatmadan hiçbir etkinliğe yazılamaz. Ödemeyi sürekli geciktiren oyuncu organizasyona davet edilmez.");
    expect(parts[3]).toBe("🆕 *14.9 Deneme maddesi:* Uydurma test maddesi.");
    expect(parts[4]).toBe("Kaldırılan maddeler: *14.2 " + seen["14.2"][1] + "*");
    expect(parts[5]).toBe("Değişiklikler bu duyurudan sonraki ilk maçtan itibaren geçerlidir (Kural 12.2).");
    expect(parts[6]).toBe("— Predators · Halı Saha ve Etkinlik Kuralları");
    expect(txt).not.toContain("**");
  });

  it("yalnızca değişiklik: başlık 'yeni hâli'; bayraklı madde işaretli; İngilizce", () => {
    const flagged = book.sections.flatMap((s) => s.items).find((x) => x.flag)!;
    const b2 = parseRules(md.replace("borcunu kapatmadan bir sonraki", "borcunu kapatmadan sonraki").replace(flagged.text.slice(0, 20), "X " + flagged.text.slice(0, 20)));
    const c = ruleChanges(b2, seen);
    const tr = ruleNewsText(b2, c);
    expect(tr.split("\n\n")[0]).toBe("📣 *Kural kitabı güncellendi*\nDeğişen maddelerin yeni hâli:");
    expect(tr).toContain("⚠️ *" + flagged.id + " " + flagged.title + " (" + flagged.flag + "):* X ");
    const en = ruleNewsText(b2, c, "en");
    expect(en.split("\n\n")[0]).toBe("📣 *Rule book updated*\nNew wording of the changed rules:");
    expect(en).toContain("The changes apply from the first match after this announcement (Rule 12.2).");
    // Yalnızca çıkarma: ara başlık yok
    const only = ruleNewsText(book, { items: [], removed: [{ id: "A11", title: "" }, { id: "14.9", title: "Deneme" }] });
    expect(only.split("\n\n").slice(0, 2)).toEqual(["📣 *Kural kitabı güncellendi*", "Kaldırılan maddeler: *Altın kural 11*, *14.9 Deneme*"]);
  });
});
