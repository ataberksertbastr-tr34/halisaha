/**
 * Hareket ve dokunuş hissi: sayfa geçişleri, sekme çizgisi, alt pencerenin kapanışı,
 * titreşim tercihi ve "Hareketi azalt". Görsel süreler değil, davranış sınanır.
 */
import { expect, type Page } from "@playwright/test";
import { noHorizontalScroll, openSection, test, watchErrors } from "./helpers";

// Öbür testler animasyonsuz koşar (e2e/helpers.ts); burada hareketli yol sınanır
test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: "no-preference" }));

const enter = (page: Page) => page.locator("#view").getAttribute("data-enter");
const entering = (page: Page) => page.evaluate(() => document.getAnimations().filter((a) => (a as CSSAnimation).animationName === "viewIn").length);

test("sayfa geçişi: yönüyle girer, aynı sayfa yeniden çizilirken girmez; sekme çizgisi kayar", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await expect(page.locator("#view .section").first()).toBeVisible();
  // İlk çizimde animasyon yok; açılış ekranı uygulama çizilince kalkar
  expect(await enter(page)).toBeNull();
  await expect(page.locator("#splash")).toHaveCount(0);

  const ind = await page.locator(".tab-ind").elementHandle();
  await page.locator('#tabs [data-v="pay"]').click();
  expect(await enter(page)).toBe("fwd");
  // Sağdan kayan içerik geçiş sırasında da yatay kaydırma yaratmaz; geçiş bitince işaret kalkar
  await noHorizontalScroll(page);
  await expect(page.locator("#view")).not.toHaveAttribute("data-enter", /./);
  await expect(page.locator('#tabs [data-v="pay"]')).toHaveAttribute("aria-current", "page");
  await expect(page.locator('#tabs [aria-current="page"]')).toHaveCount(1);
  // Sekme çubuğu yerinde güncellenir: çizgi aynı öğe, üçüncü sekmenin altına kayar (360 / 5 × 2 = 144 px)
  expect(await ind!.evaluate((e) => e.isConnected)).toBe(true);
  await expect.poll(async () => Math.round((await page.locator(".tab-ind").boundingBox())!.x)).toBe(144);

  await page.locator('#tabs [data-v="match"]').click();
  expect(await enter(page)).toBe("back");

  // Alt sayfaya giriş ileri, geri dönüş geri
  await page.locator('#tabs [data-v="more"]').click();
  await page.locator('[data-a="nav"][data-v="settings"]').first().click();
  await expect(page).toHaveURL(/#\/settings/);
  expect(await enter(page)).toBe("fwd");
  await expect(page.locator('#tabs [data-v="more"]')).toHaveAttribute("aria-current", "page");

  expect(await entering(page)).toBeGreaterThan(0);
  // Aynı sayfada bir ayar değişince görünüm yeniden çizilir ama "girmez"
  await openSection(page, "h-app");
  await expect.poll(() => entering(page)).toBe(0);
  await page.locator('[data-a="haptics"]').click();
  expect(await enter(page)).toBeNull();
  expect(await entering(page)).toBe(0);

  await page.goBack();
  await expect(page).toHaveURL(/#\/more/);
  expect(await enter(page)).toBe("back");
  expect(errors).toEqual([]);
});

test("alt pencere kayarak kapanır: görüntüsü dokunulamaz, kimliksiz; #modal anında boşalır", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/#/settings");
  await openSection(page, "h-bk");
  await page.locator('[data-a="importOpen"]').click();
  await expect(page.locator("#mtext")).toBeVisible();
  const r = await page.evaluate(() => {
    document.querySelector<HTMLElement>('#modal .sheet-head [data-a="closeModal"]')!.click();
    const g = document.querySelector<HTMLElement>(".modal-ghost");
    return {
      ghost: !!g,
      sheet: !!g?.querySelector(".sheet"),
      ids: g?.querySelectorAll("[id]").length,
      acts: g?.querySelectorAll("[data-a]").length,
      role: g?.querySelector(".sheet")?.getAttribute("role") ?? null,
      hiddenAria: g?.getAttribute("aria-hidden"),
      inert: g?.inert,
      modalHidden: document.getElementById("modal")!.hidden,
      modalEmpty: document.getElementById("modal")!.innerHTML === "",
    };
  });
  expect(r).toEqual({ ghost: true, sheet: true, ids: 0, acts: 0, role: null, hiddenAria: "true", inert: true, modalHidden: true, modalEmpty: true });
  await expect(page.locator(".modal-ghost")).toHaveCount(0);
  // Kapanıştan hemen sonra aynı pencere yeniden açılabilir
  await page.locator('[data-a="importOpen"]').click();
  await expect(page.locator("#mtext")).toBeVisible();
  await expect(page.locator("#modal .sheet")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("titreşim: onay isteyen düğmede ve önemli işlemlerde; Ayarlar'dan cihazda kapatılır", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { vib: unknown[] }).vib = [];
    navigator.vibrate = ((p: VibratePattern) => {
      (window as unknown as { vib: unknown[] }).vib.push(p);
      return true;
    }) as typeof navigator.vibrate;
  });
  const errors = watchErrors(page);
  const vib = () => page.evaluate(() => (window as unknown as { vib: unknown[] }).vib);
  await page.goto("/#/settings");
  await openSection(page, "h-bk");
  // "Tümünü sil" önce "Emin misin?" der: uyarı titreşimi
  await page.locator('[data-a="reset"]').click();
  await expect(page.locator('[data-a="reset"]')).toHaveClass(/armed/);
  expect(await vib()).toEqual([24]);

  await openSection(page, "h-app");
  const tgl = page.locator('[data-a="haptics"]');
  await expect(tgl).toHaveAttribute("aria-pressed", "true");
  await tgl.click();
  await expect(tgl).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => localStorage.getItem("halisaha.haptics"))).toBe("0");
  await page.locator('[data-a="reset"]').click();
  await expect(page.locator('[data-a="reset"]')).toHaveClass(/armed/);
  expect(await vib()).toEqual([24]);

  // Yeniden açınca bir kez titrer; tercih yeniden yüklemede kalır
  await tgl.click();
  await expect(tgl).toHaveAttribute("aria-pressed", "true");
  expect(await vib()).toEqual([24, 10]);
  await page.reload();
  await openSection(page, "h-app");
  await expect(page.locator('[data-a="haptics"]')).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => localStorage.getItem("halisaha.haptics"))).toBeNull();
  expect(errors).toEqual([]);
});

test.describe("hareketi azalt", () => {
  test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: "reduce" }));

  test("pencere kapanışında ve katlanır bölümde animasyon yok", async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto("/#/settings");
    await openSection(page, "h-bk");
    await page.locator('[data-a="importOpen"]').click();
    await expect(page.locator("#mtext")).toBeVisible();
    const ghost = await page.evaluate(() => {
      document.querySelector<HTMLElement>('#modal .sheet-head [data-a="closeModal"]')!.click();
      return !!document.querySelector(".modal-ghost");
    });
    expect(ghost).toBe(false);
    await openSection(page, "h-app");
    expect(await page.locator('section[aria-labelledby="h-app"] > details').getAttribute("data-anim")).toBeNull();
    // Sayfa geçişi yok: yeni görünüm olduğu yerde belirir
    await page.locator('#tabs [data-v="pay"]').click();
    expect(await enter(page)).toBeNull();
    expect(await entering(page)).toBe(0);
    expect(errors).toEqual([]);
  });
});
