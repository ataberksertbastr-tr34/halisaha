import { expect, test as base, type BrowserContext, type Page } from "@playwright/test";

/**
 * Google'ın giriş betiklerini (apis.google.com) boş yanıtlar. Ayarlar'daki eşitleme bölümü Google girişinin
 * altyapısını önceden kurar; testler organizatörün gerçek Firebase projesine ve dış ağa bağlanmasın,
 * ağı kısıtlı ortamda da konsola hata düşmesin. (Google girişi emülatörle e2e/sync.spec.ts'te sınanır.)
 */
export async function stubGoogle(ctx: BrowserContext): Promise<void> {
  await ctx.route("https://apis.google.com/**", (r) => r.fulfill({ contentType: "text/javascript", body: "" }));
}

/**
 * Testlerin "şimdi"si: tests/fixtures/backup-v2-legacy.json eski uygulamayla 10 Ekim 2026'da üretildi,
 * maçları 13, 15 ve 20 Ekim tarihli. Tarayıcı saati bu andan başlar ve normal akar; böylece testler
 * gerçek tarihten bağımsızdır (fikstürdeki maçlar geçmişte kalınca kırılmaz).
 */
export const TEST_NOW = "2026-10-11T12:00:00+03:00";

/**
 * Her tarayıcı bağlamında (page fikstürü ve browser.newContext) Google betiklerini boş yanıtlayan, saati TEST_NOW'dan başlatan test.
 * Bağlamlar "Hareketi azalt" açık başlar: kapanan alt pencerenin kısa süren görüntüsü seçicilere denk gelmez,
 * geçişler beklenmez. Hareketli yol e2e/motion.spec.ts'te (reducedMotion: "no-preference") sınanır.
 */
export const test = base.extend<object, { stubbedBrowser: void }>({
  stubbedBrowser: [
    async ({ browser }, use) => {
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (options) => {
        const ctx = await newContext({ reducedMotion: "reduce", ...options });
        await stubGoogle(ctx);
        await ctx.clock.install({ time: TEST_NOW });
        return ctx;
      };
      await use();
    },
    { scope: "worker", auto: true },
  ],
});

/** Sayfadaki konsol hatalarını ve yakalanmamış istisnaları toplar. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
  return errors;
}

/**
 * Ayarlar'da katlanır bölümü açar; zaten açıksa dokunmaz. hid: başlığın kimliği (ör. "h-bk").
 * Seyrek kullanılan bölümler kapalı başlar, son hâlleri cihazda hatırlanır.
 */
export async function openSection(page: Page, hid: string): Promise<void> {
  const d = page.locator(`section[aria-labelledby="${hid}"] > details`);
  if ((await d.getAttribute("open")) !== null) return;
  await d.locator(":scope > summary").click();
  await expect(d).toHaveAttribute("open", "");
  // Hâl toggle olayında (bir sonraki görevde) yazılır; sonraki çizim bölümü kapatmasın
  const key = (await d.getAttribute("data-keep"))!;
  await expect.poll(() => page.evaluate((k) => JSON.parse(localStorage.getItem("halisaha.folds") || "{}")[k], key)).toBe(true);
}

/** Yeni uygulamada "Yedekten yükle" → yapıştır → Yükle → onay. */
export async function importBackupText(page: Page, text: string): Promise<void> {
  await page.goto("/#/settings");
  await openSection(page, "h-bk");
  await page.locator('[data-a="importOpen"]').click();
  await page.locator("#mtext").fill(text);
  await page.locator('[data-a="doImport"]').click();
  await expect(page.locator('[data-a="confirmImport"]')).toBeVisible();
  await page.locator('[data-a="confirmImport"]').click();
  await expect(page.locator("#toast")).toContainText("Yedek yüklendi");
}

export async function noHorizontalScroll(page: Page): Promise<void> {
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw, "yatay kaydırma olmamalı").toBeLessThanOrEqual(cw);
}

/**
 * Önce mobil (CLAUDE.md): her dokunulabilir öğe en az 44 × 44 px alan sunmalı. Bir boyutu 44 px'ten
 * küçük olan öğenin merkezinden 20 px öteye dokunulunca o öğeye ya da bitişik başka bir dokunulabilir
 * öğeye denk gelinmeli; boşa giden dokunuşu olan öğeler döner. Kural metnindeki satır içi bağlantılar
 * (.rref) ve kapalı açılır bölümlerin içi sayılmaz; pencere açıksa yalnızca pencerenin içi ölçülür.
 */
export async function deadZones(page: Page, where: string): Promise<string[]> {
  return (await page.evaluate(() => {
    const sel = "button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [data-a]";
    const out = new Set<string>();
    // Pencere (alt sayfa) açıksa yalnızca onun içi: arkadaki sayfaya dokunulamaz
    const root: ParentNode = document.querySelector("#modal:not([hidden])") || document;
    for (const el of Array.from(root.querySelectorAll<HTMLElement>(sel))) {
      if (el.matches(".rref") || el.closest("details:not([open]) > :not(summary)")) continue;
      const r0 = el.getBoundingClientRect();
      if (!r0.width || !r0.height || (r0.width >= 44 && r0.height >= 44)) continue;
      el.scrollIntoView({ block: "center", inline: "center" });
      const q = el.getBoundingClientRect();
      const cx = q.left + q.width / 2, cy = q.top + q.height / 2;
      const pts: [number, number][] = [];
      if (q.width < 44) pts.push([cx - 20, cy], [cx + 20, cy]);
      if (q.height < 44) pts.push([cx, cy - 20], [cx, cy + 20]);
      for (const [x, y] of pts) {
        const h = document.elementFromPoint(x, y) as HTMLElement | null;
        if (h && h !== el && !el.contains(h) && !h.closest(sel)) {
          out.add(el.tagName.toLowerCase() + "." + String(el.className).trim().replace(/\s+/g, ".") + ' "' + (el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 20) + '" ' + Math.round(q.width) + "×" + Math.round(q.height));
          break;
        }
      }
    }
    return [...out];
  })).map((x) => where + ": " + x);
}

/**
 * Sonuç bölümü maç gününden önce kapalı durur; testler etkinliği maç gününden önce oynatır.
 * Kapalıysa başlığına dokunup açar (organizatörün "istersen şimdi aç" yaptığı gibi).
 */
export async function openResults(page: Page): Promise<void> {
  const d = page.locator("details.res-later");
  if (!(await d.count())) return;
  if ((await d.getAttribute("open")) === null) await d.locator(":scope > summary").click();
  await expect(d).toHaveAttribute("open", "");
}
