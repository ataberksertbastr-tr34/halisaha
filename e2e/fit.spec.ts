import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";
import { importBackupText, noHorizontalScroll, test, watchErrors } from "./helpers";

const V2 = readFileSync(resolve("tests/fixtures/backup-v2-legacy.json"), "utf8");

/** "…" ile kesilen yazılar (text-overflow: ellipsis taşanlar). Ekran okuyucuya özel gizli başlıklar sayılmaz. */
function truncated(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>("#hero *, #view *, #tabs *"))
      .filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).textOverflow === "ellipsis")
      .map((el) => el.innerText.trim().replace(/\s+/g, " ").slice(0, 40)),
  );
}

for (const scheme of ["light", "dark"] as const) {
  test(`360 px (${scheme}): hiçbir sayfada yazı "…" ile kesilmez; "borçlu" etiketi görünür`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.emulateMedia({ colorScheme: scheme });
    await importBackupText(page, V2);

    for (const h of ["match", "teams", "players", "more", "settings", "stats", "rules", "discipline", "announce"]) {
      await page.goto("/#/" + h);
      await page.evaluate(() => document.querySelectorAll("#view details").forEach((d) => ((d as HTMLDetailsElement).open = true)));
      expect(await truncated(page), h).toEqual([]);
      await noHorizontalScroll(page);
    }
    for (const sub of ["match", "people", "cash"]) {
      await page.goto("/#/pay");
      await page.locator(`[data-a="payTab"][data-v="${sub}"]`).click();
      expect(await truncated(page), "pay " + sub).toEqual([]);
    }

    // Katılım listesinde borçlu oyuncunun etiketi satırın içinde ve görünür (Kural 2.4)
    await page.goto("/#/match");
    const tag = page.locator("#list-att li .tag.debt").first();
    await expect(tag).toBeVisible();
    const [tr, mr] = await tag.evaluate((el) => [el.getBoundingClientRect().right, el.closest(".meta")!.getBoundingClientRect().right]);
    expect(tr).toBeLessThanOrEqual(mr + 0.5);

    // Futbol dışı etkinlik: ince çubuktaki rozette etkinlik adı tam okunur
    await page.locator('[data-a="newEvent"]').first().click();
    await page.locator('[data-a="createEvent"][data-v="tabletennis"]').click();
    await expect(page.locator("#modal")).toBeHidden();
    await page.locator('#tabs [data-v="teams"]').click();
    await expect(page.locator("#hero .hero-next span")).toContainText("Masa tenisi");
    expect(await truncated(page), "etkinlik rozeti").toEqual([]);
    expect(errors).toEqual([]);
  });
}
