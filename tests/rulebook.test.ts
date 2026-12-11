/**
 * Kural kitabının Word ve PDF hâli (Kurallar → "Kural kitabını paylaş (PDF)"):
 * Word dosyası KURALLAR.md ile madde madde aynı olmalı, PDF de o Word dosyasından
 * üretilmiş olmalı (scripts/kurallar-pdf.sh). KURALLAR.md değişip Word/PDF
 * güncellenmezse bu test düşer.
 */
import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { parseRules, stripMd } from "../src/domain/rules";

const root = new URL("../", import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root));
const DOCX = "kurallar/Hali_Saha_ve_Etkinlik_Kurallari.docx";
const PDF = "public/kurallar.pdf";
const book = parseRules(read("KURALLAR.md").toString("utf8"));

/** ZIP içinden tek dosya (bağımlılıksız: merkezi dizin + deflate). */
function unzip(zip: Buffer, name: string): string {
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = zip.readUInt32LE(eocd + 16);
  const n = zip.readUInt16LE(eocd + 10);
  for (let i = 0; i < n; i++) {
    const method = zip.readUInt16LE(p + 10), size = zip.readUInt32LE(p + 20);
    const nl = zip.readUInt16LE(p + 28), el = zip.readUInt16LE(p + 30), cl = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    if (zip.toString("utf8", p + 46, p + 46 + nl) === name) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const raw = zip.subarray(start, start + size);
      return (method === 8 ? inflateRawSync(raw) : raw).toString("utf8");
    }
    p += 46 + nl + el + cl;
  }
  throw new Error(name + " yok");
}

const unxml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
/** Tırnak, kesme ve tire biçimleri Word'de tipografik olabilir. */
const same = (s: string) => s.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/\s+/g, " ").trim();

const xml = unzip(read(DOCX), "word/document.xml");
/** Word'deki paragrafların düz metni (sekme boşluk sayılır). */
const paras = xml.split("</w:p>").map((p) => same(unxml((p.match(/<w:t(?:\s[^>]*)?>[^<]*<\/w:t>|<w:tab\/>/g) || []).map((x) => (x === "<w:tab/>" ? " " : x.replace(/<[^>]+>/g, ""))).join(""))));
const has = (s: string) => paras.includes(same(s));

describe("kural kitabı Word dosyası KURALLAR.md ile aynı", () => {
  it("her madde numarası, başlığı ve metniyle; fazlası yok", () => {
    const items = book.sections.flatMap((s) => s.items);
    expect(items.length).toBeGreaterThanOrEqual(130);
    const missing = items.filter((x) => !has(x.id + " " + x.title + ". " + stripMd(x.text))).map((x) => x.id);
    expect(missing).toEqual([]);
    // "16.2 · 17.2" yaptırımlar tablosundaki kural sütunu, madde değil
    const inDoc = paras.map((p) => /^(\d+\.\d+) [^\s·]/.exec(p)?.[1]).filter(Boolean);
    expect(inDoc.sort()).toEqual(items.map((x) => x.id).sort());
  });

  it("bölüm başlıkları ve İçindekiler", () => {
    for (const s of book.sections) {
      const nn = s.num.padStart(2, "0");
      // Yabancı adlar (Paintball, Airsoft) Türkçe büyük İ'siz yazılır
      expect(has(nn + " " + s.title.toLocaleUpperCase("tr")) || has(nn + " " + s.title.toUpperCase()), "başlık " + s.num).toBe(true);
      const last = s.items[s.items.length - 1].id;
      const range = s.items.length > 1 ? "Kural " + s.items[0].id + " – " + last : "Kural " + last;
      // İçindekiler tablosunda numara, ad ve aralık ayrı hücrelerde
      expect(paras.some((p, i) => p === nn && paras[i + 1] === same(s.title) && paras[i + 2] === same(range)), "içindekiler " + s.num).toBe(true);
    }
  });

  it("altın kurallar, notlar, güncelleme tarihi ve yaptırımlar tablosu", () => {
    for (const g of book.golden) expect(has(stripMd(g.text)), g.id).toBe(true);
    for (const n of book.notes) expect(has(stripMd(n)), n).toBe(true);
    const date = /Güncelleme: (.+)$/.exec(book.subtitle)?.[1] || "";
    expect(date).toMatch(/\d{4}$/);
    expect(has("GÜNCELLEME: " + date.toLocaleUpperCase("tr"))).toBe(true);
    for (const r of book.sanctions) {
      expect(has(r.violation), r.violation).toBe(true);
      expect(has(r.sanction), r.sanction).toBe(true);
      expect(has(r.rules.join(" · ")), r.rules.join()).toBe(true);
    }
  });

  it("dosyada kişi adı yok (son düzenleyen Predators)", () => {
    const core = unzip(read(DOCX), "docProps/core.xml");
    expect(core).toContain("<cp:lastModifiedBy>Predators</cp:lastModifiedBy>");
    expect(core).toContain("<dc:creator>Predators</dc:creator>");
  });
});

describe("paylaşılan PDF güncel Word dosyasından üretilmiş", () => {
  it("kurallar/pdf.sha256 Word ve PDF ile eşleşir (scripts/kurallar-pdf.sh)", () => {
    const sums = Object.fromEntries(read("kurallar/pdf.sha256").toString("utf8").trim().split("\n").map((l) => l.split(/\s+/).reverse()));
    const sha = (p: string) => createHash("sha256").update(read(p)).digest("hex");
    expect(sums[DOCX]).toBe(sha(DOCX));
    expect(sums[PDF]).toBe(sha(PDF));
    expect(read(PDF).subarray(0, 5).toString()).toBe("%PDF-");
  });
});
