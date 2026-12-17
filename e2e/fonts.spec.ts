/**
 * Yazı tipleri: ilk ekran Barlow hazır olunca çizilir (yazı yedek fonttan atlamaz, satırlar kaymaz);
 * HTML'deki ön yüklemelerin hepsi kullanılır (tarayıcı "kullanılmadı" uyarısı vermez).
 */
import { expect, type Page } from "@playwright/test";
import { test, watchErrors } from "./helpers";

/** Barlow ailelerinden yüklenmiş yüz sayısını ilk çizim anında ve sonrasında yazar. */
async function track(page: Page, sel: string): Promise<void> {
  await page.addInitScript((sel) => {
    const w = window as unknown as { atRender: number | null; lateLoads: string[] };
    w.atRender = null;
    w.lateLoads = [];
    const loaded = () => [...document.fonts].filter((f) => f.family.replace(/"/g, "").startsWith("Barlow") && f.status === "loaded").length;
    new MutationObserver(() => {
      const v = document.querySelector(sel);
      if (w.atRender === null && v && v.childElementCount) w.atRender = loaded();
    }).observe(document, { childList: true, subtree: true });
    document.fonts.addEventListener("loadingdone", (e) => {
      if (w.atRender !== null) w.lateLoads.push(...e.fontfaces.map((f) => f.family + " " + f.weight));
    });
  }, sel);
}

function preloadWarnings(page: Page): string[] {
  const out: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "warning" && /preload/i.test(m.text())) out.push(m.text());
  });
  return out;
}

test("uygulama: ilk ekran bütün yazı tipleri (Türkçe harfler dahil) hazır olunca çizilir", async ({ page }) => {
  const errors = watchErrors(page);
  const warns = preloadWarnings(page);
  await track(page, "#view");
  await page.goto("/");
  await expect(page.locator("#view .section").first()).toBeVisible();
  // 5 kalınlık × (latin + latin-ext) = 10 dosya, HTML'de ön yüklü
  expect(await page.locator('link[rel="preload"][as="font"]').count()).toBe(10);
  expect(await page.evaluate(() => (window as unknown as { atRender: number }).atRender)).toBe(10);
  // Tarayıcı kullanılmayan ön yüklemeyi birkaç saniye sonra bildirir
  await page.waitForTimeout(3500);
  expect(await page.evaluate(() => (window as unknown as { lateLoads: string[] }).lateLoads)).toEqual([]);
  expect(warns).toEqual([]);
  expect(errors).toEqual([]);
});

test("oyuncu sayfası: yazı tipleri ön yüklü ve hepsi kullanılıyor", async ({ page }) => {
  const errors = watchErrors(page);
  const warns = preloadWarnings(page);
  await page.goto("/durum.html");
  await expect(page.locator(".pb-msg")).toBeVisible();
  expect(await page.locator('link[rel="preload"][as="font"]').count()).toBe(10);
  await expect.poll(() => page.evaluate(() => [...document.fonts].filter((f) => f.family.replace(/"/g, "").startsWith("Barlow") && f.status === "loaded").length)).toBe(10);
  await page.waitForTimeout(3500);
  expect(warns).toEqual([]);
  expect(errors).toEqual([]);
});
