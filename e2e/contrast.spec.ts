import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page } from "@playwright/test";
import { importBackupText, test } from "./helpers";

const V2 = readFileSync(resolve("tests/fixtures/backup-v2-legacy.json"), "utf8");

/**
 * WCAG 2.x kontrast oranı: yazı rengi ile arkasındaki zemin (yarı saydam katmanlar sayfa zeminine karıştırılarak).
 * Gradyanlı koyu çerçeveler (maç günü başlığı) burada ölçülmez; zeminleri düz renk olan yerler ölçülür.
 */
async function contrast(page: Page, sel: string, pseudo = ""): Promise<number> {
  return page.evaluate(([sel, pseudo]) => {
    const el = document.querySelector(sel) as HTMLElement | null;
    if (!el) throw new Error("bulunamadı: " + sel);
    const parse = (s: string): number[] => {
      const m = s.match(/rgba?\(([^)]+)\)/);
      if (!m) throw new Error("renk okunamadı: " + s);
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    };
    const over = (top: number[], under: number[]): number[] => {
      const a = top[3];
      return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1);
    };
    // Zemin: kendinden yukarı doğru saydam olmayan ilk zemine kadar katmanları üst üste koy
    const layers: number[][] = [];
    for (let n: Element | null = el; n; n = n.parentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] >= 1) break;
    }
    let bg = [255, 255, 255, 1];
    for (const l of layers.reverse()) bg = over(l, bg);
    const fg = over(parse(getComputedStyle(el, pseudo || null).color), bg);
    const lum = (c: number[]) => {
      const [r, g, b] = c.slice(0, 3).map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [x, y] = [lum(fg), lum(bg)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }, [sel, pseudo] as const);
}

for (const scheme of ["light", "dark"] as const) {
  test(`okunurluk (${scheme}): mevki etiketi, para renkleri, ipucu yazısı, "Muaf tut" ve sekmeler en az 4,5:1`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await importBackupText(page, V2);

    // Mevki etiketi kendi koyu yazısıyla kalır; paradaki "alacaklı" yeşili ona bulaşmaz
    await page.goto("/#/players");
    for (const pos of ["GK", "DEF", "DM", "MID", "AM", "FWD"]) {
      const sel = `#view .pos.pos-${pos}`;
      if (!(await page.locator(sel).count())) continue;
      expect(await contrast(page, sel), pos).toBeGreaterThanOrEqual(4.5);
    }
    expect(await page.locator("#view .pos.pos-MID").first().evaluate((e) => getComputedStyle(e).color)).toBe("rgb(22, 24, 29)");

    // Arama kutusunun ipucu (placeholder) yazısı
    expect(await contrast(page, '#view input[type="search"]', "::placeholder")).toBeGreaterThanOrEqual(4.5);
    // Sekme çubuğundaki seçili olmayan sekme adı
    expect(await contrast(page, "#tabs .tab:not([aria-current]) span:last-child")).toBeGreaterThanOrEqual(4.5);

    // Ödemeler › Maç: sakin "Muaf tut" düğmesi soluk ama okunur
    await page.goto("/#/pay");
    await expect(page.locator('#view .linkbtn.quiet[data-a="exempt"]').first()).toBeVisible();
    expect(await contrast(page, '#view .linkbtn.quiet[data-a="exempt"]')).toBeGreaterThanOrEqual(4.5);

    // Ödemeler › Kişiler: borç kırmızı, toplam alacak yeşil; ikisi de okunur
    await page.locator('[data-a="payTab"][data-v="people"]').click();
    expect(await contrast(page, "#view .money-sum .loss")).toBeGreaterThanOrEqual(4.5);
    expect(await contrast(page, "#view .money-sum .gain")).toBeGreaterThanOrEqual(4.5);
  });
}
