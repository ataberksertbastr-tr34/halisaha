/**
 * Premium sürüm: kulüp çubuğu ve maç günü başlığı, masa tenisi turnuvası
 * (Kural 20.1), tenis canlı skor ve set skorları (22.2–22.7), tenis kort sırası ve turnuvası (22.1–22.2), kıraathane puan cetveli (21.1–21.2), korner serisi (7.6),
 * sakatlık (8.3) ve kapanış listesi (3.3, 10.1). 360 px, konsol hatası yok.
 */
import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { deadZones, importBackupText, noHorizontalScroll, openResults, test, watchErrors } from "./helpers";

const V2 = readFileSync(resolve("tests/fixtures/backup-v2-legacy.json"), "utf8");
const CLEAN = ["Kaleci Kemal", "Orta Ömer", "Defans Doğan", "Eldiven Ercan"];

async function newEvent(page: Page, kind: string): Promise<void> {
  await page.locator('#tabs [data-v="match"]').click();
  await page.locator('[data-a="newEvent"]').first().click();
  await page.locator(`[data-a="createEvent"][data-v="${kind}"]`).click();
  await expect(page.locator("#modal")).toBeHidden();
  // Etkinlik ileride: sonuç bölümü kapalı, testte açılır
  await openResults(page);
}

/** Paylaşım menüsü yerine paylaşılanı biriktirir; sonuncusu lastShared ile okunur. */
async function mockShare(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (window as unknown as { __shared: unknown[] }).__shared = [];
    navigator.share = async (d?: ShareData) => {
      (window as unknown as { __shared: unknown[] }).__shared.push(d);
    };
  });
}

async function lastShared(page: Page): Promise<string> {
  return page.evaluate(() => {
    const a = (window as unknown as { __shared: { text: string }[] }).__shared;
    return a[a.length - 1]?.text || "";
  });
}

async function signUp(page: Page, names: string[]): Promise<void> {
  for (const n of names) {
    await page.locator("#q-att").fill(n);
    await page.locator("#q-att").press("Enter");
    await expect(page.locator("#list-att li", { hasText: n }).locator('[data-s="in"]')).toHaveAttribute("aria-pressed", "true");
  }
}

test("üst bölüm: Etkinlik'te maç günü başlığı, diğer sayfalarda kulüp çubuğu", async ({ page }) => {
  const errors = watchErrors(page);
  await importBackupText(page, V2);
  await page.locator('#tabs [data-v="match"]').click();
  await expect(page.locator("#hero")).not.toHaveClass(/compact/);
  await expect(page.locator("#hero .hero-day")).toBeVisible();
  await expect(page.locator("#hero .hm-bar")).toHaveAttribute("role", "progressbar");
  // Giriş yapılmamışken "Bu cihazda kayıtlı" üstte görünmez (Daha → Yedekleme'de)
  await expect(page.locator("#hero #sync")).toBeHidden();
  for (const tab of ["teams", "pay", "players", "more"]) {
    await page.locator(`#tabs [data-v="${tab}"]`).click();
    await expect(page.locator("#hero")).toHaveClass(/compact/);
    await expect(page.locator("#hero .hero-next")).toBeVisible();
    await noHorizontalScroll(page);
  }
  // Kulüp çubuğundaki rozet Etkinlik sekmesine götürür
  await page.locator("#hero .hero-next").click();
  await expect(page.locator('#tabs [data-v="match"]')).toHaveAttribute("aria-current", "page");
  await expect(page.locator("#hero")).not.toHaveClass(/compact/);
  expect(errors).toEqual([]);
});

test("masa tenisi turnuvası: kura, skor tabelası, tur atlama ve şampiyon (Kural 20.1)", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __shared: unknown[] }).__shared = [];
    navigator.share = async (d?: ShareData) => {
      (window as unknown as { __shared: unknown[] }).__shared.push(d);
    };
  });
  const errors = watchErrors(page);
  await importBackupText(page, V2);
  await newEvent(page, "tabletennis");
  await signUp(page, CLEAN.slice(0, 3));
  await page.locator('select[data-f="m.agree"][data-k="org"]').selectOption("cup");
  await expect(page.locator("#toast")).toContainText("5 oyunda 3");
  await expect(page.locator('select[data-f="m.agree"][data-k="bo"]')).toHaveValue("5");
  await page.locator('#tabs [data-v="teams"]').click();
  await page.locator('[data-a="cupStart"]').click();
  // 3 katılımcı: 4'lük tablo, bir bay, yarı final ve final
  await expect(page.locator(".cup-r")).toHaveCount(2);
  await expect(page.locator(".cmatch .cm-st", { hasText: "Bay geçti" })).toHaveCount(1);
  await noHorizontalScroll(page);
  expect(await deadZones(page, "turnuva tablosu")).toEqual([]);
  // Yarı finali skor tabelasında oyna: 3 oyun 11-0
  await page.locator('[data-a="cupPlay"]').first().click();
  const a = page.locator(".sb-side.a");
  await expect(a).toBeVisible();
  expect(await deadZones(page, "skor tabelası")).toEqual([]);
  for (let i = 0; i < 33; i++) await a.click();
  await expect(a).toHaveClass(/win/);
  await page.locator('#modal [data-a="closeModal"]').last().click();
  await expect(page.locator(".cmatch.done")).toHaveCount(2);
  // Final: elle bitir
  await page.locator('[data-a="cupPlay"]').last().click();
  await page.locator("#modal details summary").click();
  await page.locator('[data-a="ptEnd"][data-w="b"]').click();
  await page.locator('#modal [data-a="closeModal"]').last().click();
  await expect(page.locator(".champ .champ-n")).toBeVisible();
  await page.locator('[data-a="cupShare"]').click();
  const shared = await page.evaluate(() => {
    const a = (window as unknown as { __shared: { text: string }[] }).__shared;
    return a[a.length - 1]?.text || "";
  });
  expect(shared).toContain("Şampiyon");
  expect(shared).toContain("Final");
  // Sonuç bölümünde şampiyon görünür
  await page.locator('#tabs [data-v="match"]').click();
  await expect(page.locator("#h-res ~ .champ, .section .champ")).toBeVisible();
  expect(errors).toEqual([]);
});

test("tenis: çiftler kurası, canlı skor, set skoruyla sonuç, maç tie-break'i ve tekler (Kural 22.2–22.7)", async ({ page }) => {
  await mockShare(page);
  const errors = watchErrors(page);
  await importBackupText(page, V2);
  await page.locator('#tabs [data-v="match"]').click();
  await page.locator('[data-a="newEvent"]').first().click();
  const card = page.locator('[data-a="createEvent"][data-v="tennis"]');
  await expect(card).toContainText("Tenis");
  await expect(card).toContainText("tie-break");
  await noHorizontalScroll(page);
  await card.click();
  await expect(page.locator("#modal")).toBeHidden();
  await openResults(page);
  await signUp(page, CLEAN);
  await expect(page.locator('select[data-f="m.agree"][data-k="fmt"]')).toHaveValue("2");
  await expect(page.locator('select[data-f="m.agree"][data-k="sets"]')).toHaveValue("bo3");

  // Çiftler: kura iki takım kurar
  await page.locator('#tabs [data-v="teams"]').click();
  await expect(page.locator(".section", { hasText: "Takım kurası" })).toContainText("Çiftler");
  await page.locator('[data-a="drawTeams"]').click();
  await expect(page.locator(".dgroup:not(.rest)")).toHaveCount(2);
  await page.locator('[data-a="drawShare"]').click();
  const draw = await lastShared(page);
  expect(draw).toMatch(/^🎾 Tenis · .+\n🎲 Takım kurası\n\n• Takım 1: .+ & .+\n• Takım 2: .+ & .+\n\n\(Kural 22\.2\)$/);
  await page.locator('[data-a="newGamePick"]').click();
  await expect(page.locator("#modal #sheet-title")).toHaveText("Yeni maç");
  await expect(page.locator("#gp-label")).toHaveValue("1. maç");
  // İlk servisi 2. taraf atar (Kural 22.5)
  await page.locator('[data-a="gpServe"][data-v="b"]').click();
  await page.locator('[data-a="createGame"]').click();

  // Canlı skor: sayıyı kazanan tarafa dokunulur (Kural 22.3–22.7)
  const A = page.locator("#modal .tn-side.a"), B = page.locator("#modal .tn-side.b");
  const alert = page.locator("#modal .sb-alert");
  await expect(page.locator("#modal")).toContainText("3 sette 2 · 6 oyunluk setler, 6-6'da tie-break");
  await expect(B.locator(".tn-srv")).toContainText("sağdan");
  await expect(A.locator(".tn-ball")).toHaveCount(0);
  await noHorizontalScroll(page);
  expect(await deadZones(page, "tenis skoru")).toEqual([]);
  for (let i = 0; i < 3; i++) {
    await A.click();
    await B.click();
  }
  await expect(A.locator(".sb-big")).toHaveText("40");
  await expect(B.locator(".sb-big")).toHaveText("40");
  await expect(alert).toContainText("Beraberlik");
  await A.click();
  await expect(A.locator(".sb-big")).toHaveText("AV");
  await expect(alert).toContainText("Break sayısı");
  await page.locator('#modal [data-a="ptUndo"]').click();
  await expect(A.locator(".sb-big")).toHaveText("40");
  await A.click();
  await A.click();
  // Oyun 1. tarafın: 1-0, taraflar değişir (Kural 22.7), servis karşıya geçer
  await expect(page.locator("#modal .tn-board tbody tr").first().locator("td").first()).toHaveText("1");
  await expect(page.locator("#modal .tn-change")).toContainText("Taraf değiştirin");
  await expect(A.locator(".tn-srv")).toContainText("sağdan");
  await expect(A.locator(".sb-big")).toHaveText("0");
  // Çiftler: servisi eşi atabilir (Kural 22.5)
  const who = (await A.locator(".tn-srv").textContent()) || "";
  await page.locator('#modal [data-a="tnPartner"]').click();
  await expect(A.locator(".tn-srv")).not.toHaveText(who);
  await noHorizontalScroll(page);

  // Set skorları elle de girilir; kurala uymayan skor kaydedilmez
  const fill = async (sets: [number, number][]) => {
    const d = page.locator("#modal details", { hasText: "Set skorlarını elle gir" });
    if (!(await d.evaluate((e) => (e as HTMLDetailsElement).open))) await d.locator("summary").click();
    for (let i = 0; i < sets.length; i++) {
      await page.locator("#tn-a-" + i).fill(String(sets[i][0]));
      await page.locator("#tn-b-" + i).fill(String(sets[i][1]));
    }
    await page.locator('#modal [data-a="tnSave"]').click();
  };
  await fill([[6, 5], [6, 3]]);
  await expect(page.locator("#toast")).toContainText("1. set olamaz");
  await expect(page.locator("#modal .tn-l")).toHaveText(["1. set", "2. set", "3. set"]);
  await expect(page.locator("#modal .champ")).toHaveCount(0);
  await fill([[6, 4], [3, 6], [7, 6]]);
  await expect(page.locator("#modal .champ .champ-k")).toContainText("6-4, 3-6, 7-6");
  await expect(page.locator("#modal .tn-board tbody tr.w")).toHaveCount(1);
  await page.locator('#modal [data-a="closeModal"]').last().click();
  await expect(page.locator(".games .g-score").first()).toHaveText("6-4, 3-6, 7-6");

  // Üçüncü set yerine maç tie-break'i (10 sayı)
  await page.locator('#tabs [data-v="match"]').click();
  await page.locator('select[data-f="m.agree"][data-k="sets"]').selectOption("bo3m");
  await openResults(page);
  await page.locator('#h-res ~ * [data-a="newGamePick"], .section [data-a="newGamePick"]').first().click();
  await page.locator('[data-a="createGame"]').click();
  await expect(page.locator("#modal .tn-l").last()).toHaveText("Maç tie-break'i");
  await fill([[6, 4], [4, 6], [10, 8]]);
  await expect(page.locator("#modal .champ .champ-k")).toContainText("6-4, 4-6, 10-8");
  await page.locator('#modal [data-a="closeModal"]').last().click();

  // Tekler: kura yok, maç iki oyuncu arasında; süre bitince kazanan elle seçilir
  await page.locator('select[data-f="m.agree"][data-k="fmt"]').selectOption("1");
  await page.locator('#tabs [data-v="teams"]').click();
  await expect(page.locator(".section h2", { hasText: "Tekler" })).toBeVisible();
  await expect(page.locator('[data-a="drawTeams"]')).toHaveCount(0);
  await page.locator('[data-a="newGamePick"]').click();
  await expect(page.locator("#gp-a option")).toHaveCount(4);
  await page.locator('[data-a="createGame"]').click();
  await fill([[6, 4], [3, 2]]);
  await expect(page.locator("#modal .champ")).toHaveCount(0);
  await expect(page.locator("#modal .tn-board tbody tr").first().locator("td")).toHaveText(["6", "3", "", "0"]);
  await page.locator("#modal details summary", { hasText: "Süre bitti" }).click();
  await page.locator('#modal [data-a="ptEnd"][data-w="a"]').click();
  await expect(page.locator("#modal .champ .champ-k")).toContainText("6-4, 3-2");
  await page.locator('#modal [data-a="closeModal"]').last().click();
  await expect(page.locator(".games li")).toHaveCount(3);
  await noHorizontalScroll(page);

  // Etkinlik bitince tenis tablosu: 2 çiftler + 1 tekler maçı, 4 oyuncu (Kural 22.3)
  await page.locator('#tabs [data-v="match"]').click();
  await page.locator('[data-a="finish"]').click();
  await page.locator('#tabs [data-v="more"]').click();
  await page.locator('#view [data-a="nav"][data-v="stats"]').click();
  await page.locator('[data-a="season"][data-v="all"]').click();
  const tn = page.locator("section", { has: page.locator("#h-tn") });
  await expect(tn.locator("h2")).toHaveText("Tenis tablosu");
  await expect(tn.locator("tbody tr")).toHaveCount(4);
  const col = async (i: number) => (await tn.locator(`tbody tr td:nth-of-type(${i})`).allTextContents()).map(Number).reduce((a, b) => a + b, 0);
  expect(await col(2)).toBe(10);
  expect(await col(3)).toBe(5);
  expect(await col(3) + (await col(4))).toBe(10);
  await expect(tn.locator("tbody tr").first().locator("td").nth(4)).toHaveText(/^\d+-\d+$/);
  await noHorizontalScroll(page);
  await tn.locator("tbody tr").first().locator(".plink").click();
  await expect(page.locator(".pcard")).toContainText(/Tenis: \d maç, \d galibiyet · setler \d+-\d+ · oyunlar \d+-\d+/);
  expect(errors).toEqual([]);
});

test("tenis kort sırası: bekleyenlerle eşit kort süresi, kısa set ve paylaşım (Kural 22.1–22.2)", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __shared: unknown[] }).__shared = [];
    navigator.share = async (d?: ShareData) => {
      (window as unknown as { __shared: unknown[] }).__shared.push(d);
    };
  });
  const errors = watchErrors(page);
  await importBackupText(page, V2);
  await newEvent(page, "tennis");
  await signUp(page, [...CLEAN, "Ali Aslan"]);
  await page.locator('select[data-f="m.agree"][data-k="org"]').selectOption("rot");
  await expect(page.locator('select[data-f="m.agree"][data-k="courts"]')).toHaveValue("1");
  await expect(page.locator('select[data-f="m.agree"][data-k="hours"]')).toHaveValue("120");
  // Kontenjan 4: beşinci kişi yedekte, kort sırası uyarır
  await page.locator('#tabs [data-v="teams"]').click();
  await expect(page.locator("#h-plan")).toHaveText("Kort sırası");
  await expect(page.locator(".section.cup .warnline")).toContainText("Yedekte 1 kişi");
  await page.locator('#tabs [data-v="match"]').click();
  await page.locator('input[data-f="m.cap"]').fill("6");
  await page.locator('input[data-f="m.cap"]').press("Tab");
  await page.locator('#tabs [data-v="teams"]').click();
  await expect(page.locator(".section.cup .warnline")).toHaveCount(0);
  await expect(page.locator(".section.cup")).toContainText("5 kişi · Çiftler · 1 kort · 2 saat");
  // 5 kişi, 1 kort çiftler: 5 tur × 24 dk, herkes 4 tur oynar, her tur biri bekler
  await expect(page.locator("#plan-r")).toHaveValue("5");
  await expect(page.locator("#plan-r option:checked")).toHaveText("5 tur × 24 dk · herkes 4 tur oynar");
  await page.locator('[data-a="planMake"]').click();
  await expect(page.locator("#toast")).toContainText("Kort sırası çıkarıldı");
  await expect(page.locator(".cup-r")).toHaveCount(5);
  await expect(page.locator(".cup-r").nth(0)).toHaveText("1. tur · 19:00");
  await expect(page.locator(".cup-r").nth(1)).toHaveText("2. tur · 19:24");
  await expect(page.locator(".cup-meta")).toHaveText("1 kort · 5 tur × 24 dk · herkes 4 tur oynar");
  await expect(page.locator(".section.cup")).toContainText("tek kısa set");
  const rest = await page.locator(".plan-rest").allTextContents();
  expect(rest).toHaveLength(5);
  expect(new Set(rest).size).toBe(5);
  await expect(page.locator('[data-a="planMake"]')).toHaveAttribute("data-confirm", "1");
  await noHorizontalScroll(page);
  expect(await deadZones(page, "kort sırası")).toEqual([]);

  // Turdaki maç tek kısa setle açılır (Kural 22.2)
  await page.locator('[data-a="planPlay"]').first().click();
  await expect(page.locator("#modal #sheet-title")).toContainText("1. tur · 1. kort");
  await expect(page.locator("#modal")).toContainText("Tek set · 4 oyunluk setler, 4-4'te tie-break");
  await page.locator("#modal details", { hasText: "Set skorlarını elle gir" }).locator("summary").click();
  await page.locator("#tn-a-0").fill("4");
  await page.locator("#tn-b-0").fill("2");
  await page.locator('#modal [data-a="tnSave"]').click();
  await expect(page.locator("#modal .champ .champ-k")).toContainText("4-2");
  await page.locator('#modal [data-a="closeModal"]').last().click();
  await expect(page.locator(".cmatch").first()).toHaveClass(/done/);
  await expect(page.locator(".cmatch").first().locator(".cm-st")).toHaveText("4-2");
  // Aynı maça yeniden dokununca yeni oyun açılmaz
  await page.locator('[data-a="planPlay"]').first().click();
  await expect(page.locator("#modal .champ")).toBeVisible();
  await page.locator('#modal [data-a="closeModal"]').last().click();

  await page.locator('[data-a="planShare"]').click();
  const shared = await page.evaluate(() => {
    const a = (window as unknown as { __shared: { text: string }[] }).__shared;
    return a[a.length - 1]?.text || "";
  });
  expect(shared).toContain("1 kort · 5 tur × 24 dk · herkes 4 tur oynar");
  expect(shared).toContain("1. tur · 19:00");
  expect(shared).toContain("• 1. kort:");
  expect(shared).toContain("4-2 ✓");
  expect(shared).toContain("Bekler:");
  expect(shared).toContain("(Kural 22.2)");
  // Paylaşılan sıra imzasıyla işaretlenir: oyuncu sayfası yalnızca paylaşıldığı gibiyse gösterir
  const sent = () =>
    page.evaluate(
      () =>
        new Promise<Record<string, number>>((ok, fail) => {
          const q = indexedDB.open("halisaha");
          q.onerror = () => fail(q.error);
          q.onsuccess = () => {
            const g = q.result.transaction("kv").objectStore("kv").get("state");
            g.onsuccess = () => {
              q.result.close();
              ok((g.result.matches as { kind: string; sent: Record<string, number> }[]).find((x) => x.kind === "tennis")!.sent);
            };
          };
        }),
    );
  await expect.poll(async () => { const x = await sent(); return x.plan > 0 && x.planSig > 0; }).toBe(true);
  // Kort sırası görseli cihazda çizilir
  await page.locator('[data-a="imgPlan"]').click();
  await expect(page.locator("#modal #sheet-title")).toHaveText("Kort sırası görseli");
  await expect(page.locator("#sq-img")).toBeVisible();
  expect(await page.locator("#sq-img").evaluate((i) => (i as HTMLImageElement).naturalWidth)).toBe(1080);
  await page.locator('#modal [data-a="closeModal"]').last().click();
  // Sonuç bölümü kalan maçları sayar
  await page.locator('#tabs [data-v="match"]').click();
  await expect(page.locator(".section", { hasText: "Kort sırasında" })).toContainText("Kort sırasında 4 maç kaldı.");
  await expect(page.locator(".games li")).toHaveCount(1);
  await noHorizontalScroll(page);
  expect(errors).toEqual([]);
});

test("tenis turnuvası: tekler eleme tablosu, tenis skoru ve şampiyon (Kural 22.2)", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { __shared: unknown[] }).__shared = [];
    navigator.share = async (d?: ShareData) => {
      (window as unknown as { __shared: unknown[] }).__shared.push(d);
    };
  });
  const errors = watchErrors(page);
  await importBackupText(page, V2);
  await newEvent(page, "tennis");
  await signUp(page, CLEAN.slice(0, 3));
  await page.locator('select[data-f="m.agree"][data-k="fmt"]').selectOption("1");
  await page.locator('select[data-f="m.agree"][data-k="org"]').selectOption("cup");
  await page.locator('#tabs [data-v="teams"]').click();
  await expect(page.locator('[data-a="drawTeams"]')).toHaveCount(0);
  await page.locator('[data-a="cupStart"]').click();
  await expect(page.locator(".cup-r")).toHaveCount(2);
  await expect(page.locator(".cmatch .cm-st", { hasText: "Bay geçti" })).toHaveCount(1);
  await noHorizontalScroll(page);
  expect(await deadZones(page, "tenis turnuvası")).toEqual([]);
  const fill = async (sets: [number, number][]) => {
    await page.locator("#modal details", { hasText: "Set skorlarını elle gir" }).locator("summary").click();
    for (let i = 0; i < sets.length; i++) {
      await page.locator("#tn-a-" + i).fill(String(sets[i][0]));
      await page.locator("#tn-b-" + i).fill(String(sets[i][1]));
    }
    await page.locator('#modal [data-a="tnSave"]').click();
  };
  // Yarı final: tenis skor tabelası, anlaşılan format (3 sette 2)
  await page.locator('[data-a="cupPlay"]').first().click();
  await expect(page.locator("#modal .tn-side.a")).toBeVisible();
  await expect(page.locator("#modal")).toContainText("3 sette 2");
  await fill([[6, 4], [6, 3]]);
  await expect(page.locator("#modal .champ .champ-k")).toContainText("6-4, 6-3");
  await page.locator('#modal [data-a="closeModal"]').last().click();
  await expect(page.locator(".cmatch.done")).toHaveCount(2);
  // Final
  await page.locator('[data-a="cupPlay"]').last().click();
  await fill([[4, 6], [7, 5], [6, 2]]);
  await page.locator('#modal [data-a="closeModal"]').last().click();
  await expect(page.locator(".champ .champ-n")).toBeVisible();
  await page.locator('[data-a="cupShare"]').click();
  const shared = await page.evaluate(() => {
    const a = (window as unknown as { __shared: { text: string }[] }).__shared;
    return a[a.length - 1]?.text || "";
  });
  expect(shared).toContain("Şampiyon");
  expect(shared).toContain("4-6, 7-5, 6-2");
  expect(shared).toContain("(Kural 22.2)");
  expect(errors).toEqual([]);
});

test("kıraathane puan cetveli: el el puan, önde olan ve masa sonucu (Kural 21.1–21.2)", async ({ page }) => {
  const errors = watchErrors(page);
  await importBackupText(page, V2);
  await newEvent(page, "kiraathane");
  await signUp(page, CLEAN);
  await page.locator('#tabs [data-v="teams"]').click();
  await page.locator('[data-a="drawGame"][data-v="101"]').click();
  await page.locator('[data-a="drawTables"]').click();
  await page.locator('#tabs [data-v="match"]').click();
  await page.locator('[data-a="sheetOpen"]').first().click();
  await expect(page.locator('[data-a="sheetLow"][data-v="1"]')).toHaveAttribute("aria-checked", "true");
  // Enter bir sonraki kişiye geçer, sonuncuda eli yazar
  for (const [i, v] of ["12", "45", "0", "101"].entries()) {
    await page.locator("#sh-in-" + i).fill(v);
    await page.locator("#sh-in-" + i).press("Enter");
  }
  await expect(page.locator(".sht tbody tr:not(.sh-new)")).toHaveCount(1);
  await page.locator("#sh-in-0").fill("-5");
  await page.locator("#sh-in-1").fill("3");
  await page.locator("#sh-in-2").fill("20");
  await page.locator("#sh-in-3").fill("0");
  await page.locator('[data-a="sheetAdd"]').click();
  await expect(page.locator(".sht tfoot td.lead")).toHaveText("7");
  await expect(page.locator('[data-a="sheetLow"]').first()).toBeDisabled();
  await noHorizontalScroll(page);
  expect(await deadZones(page, "puan cetveli")).toEqual([]);
  await page.locator('[data-a="sheetFinish"]').click();
  await expect(page.locator(".sh-lead")).toContainText("Kazanan");
  await page.locator('#modal .sheet-head [data-a="closeModal"]').click();
  await expect(page.locator(".games .game")).toHaveCount(1);
  await expect(page.locator(".sheetbtn").first()).toContainText("bitti");
  expect(errors).toEqual([]);
});

test("halı saha: korner serisi, sakatlık ve kapanış listesi (Kural 7.6, 8.3, 3.3, 10.1)", async ({ page }) => {
  const errors = watchErrors(page);
  await importBackupText(page, V2);
  await page.locator('#tabs [data-v="match"]').click();
  // Yedekteki sıradaki maçta 4 kişi zaten "Var"
  await expect(page.locator(".hero-count b")).toHaveText("4/16");
  await page.locator(".prep summary").click();
  await page.locator('select[data-f="m.agree"][data-k="corners"]').selectOption("yes");
  await openResults(page);
  const ca = page.locator('[data-a="corner"][data-side="a"]');
  await ca.click();
  await ca.click();
  await expect(ca.locator(".cdots i.on")).toHaveCount(2);
  // Rakip korner kullanınca seri sıfırlanır
  await page.locator('[data-a="corner"][data-side="b"]').click();
  await expect(ca.locator(".cdots i.on")).toHaveCount(0);
  await ca.click();
  await ca.click();
  await ca.click();
  await expect(page.locator("#toast")).toContainText("penaltı");
  // Sakatlık
  await page.locator('[data-a="injured"]').first().click();
  await expect(page.locator('[data-a="injured"]').first()).toHaveAttribute("aria-pressed", "true");
  // Kapanış listesi
  const closing = page.locator("details.closing");
  if (!(await closing.getAttribute("open"))) await closing.locator("summary").click();
  await closing.locator('[data-k="post.bibs"]').click();
  await expect(closing.locator('[data-k="post.bibs"]')).toHaveAttribute("aria-checked", "true");
  await expect(closing.locator(".meta")).toContainText("1/4");
  await noHorizontalScroll(page);
  expect(await deadZones(page, "korner, sakatlık, kapanış")).toEqual([]);
  await page.locator('[data-a="finish"]').click();
  await expect(page.locator(".hist", { hasText: "1 sakatlık" })).toHaveCount(1);
  expect(errors).toEqual([]);
});
