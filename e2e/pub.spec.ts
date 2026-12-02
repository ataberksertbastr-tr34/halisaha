/**
 * Oyuncu durum sayfası (durum.html): Firestore yanıtı testte uydurulur (organizatörün projesine
 * bağlanılmaz). Yayınlama ve gerçek okuma emülatörle e2e/sync.spec.ts'te sınanır. İsimler uydurmadır.
 */
import { expect, type Page } from "@playwright/test";
import { deadZones, noHorizontalScroll, test, watchErrors } from "./helpers";
import type { PubPage } from "../src/domain/pubpage";

const ID = "testsayfasi23456789abcdef";
const PAGE: PubPage = {
  v: 1,
  lang: "tr",
  events: [
    {
      icon: "⚽", title: "Halı saha maçı", date: "2026-10-13", time: "21:00", venue: "Deneme Halı Saha", map: "https://maps.app.goo.gl/deneme",
      cap: 4, lockAt: new Date("2026-10-12T21:00:00+03:00").getTime(), lockRule: "1.4",
      playing: [{ n: "Ali Test" }, { n: "Berk Test" }, { n: "Misafir Mert", g: 1 }, { n: "Cem Test" }],
      wait: [{ n: "Deniz Test" }, { n: "Ege Test" }],
      maybe: 1,
      teams: {
        a: { name: "Sarılar", color: "#E6CF3A", ids: [{ n: "Ali Test" }, { n: "Cem Test" }] },
        b: { name: "Turuncular", color: "#EE7A2C", ids: [{ n: "Berk Test" }, { n: "Misafir Mert", g: 1 }] },
      },
    },
    {
      icon: "🏐", title: "Voleybol", date: "2026-10-17", time: "11:00", venue: "", map: "",
      cap: 0, lockAt: 0, lockRule: "15.3", playing: [{ n: "Deniz Test" }, { n: "Fatih Test" }], wait: [], maybe: 0,
    },
  ],
};

async function serve(page: Page, data: PubPage): Promise<void> {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST, OPTIONS" };
  await page.route(/firestore\.googleapis\.com\/.*:batchGet/, (r) =>
    r.request().method() === "OPTIONS"
      ? r.fulfill({ status: 204, headers: cors })
      : r.fulfill({ headers: cors, contentType: "application/json", body: JSON.stringify([{ found: { fields: { data: { stringValue: JSON.stringify(data) }, at: { integerValue: String(Date.now()) } } } }]) }),
  );
}

test("oyuncu sayfası: Ben kimim? seçilince her kartta kadroda kaçıncı, yedekte kaçıncı ya da yok yazar; seçim bu telefonda kalır", async ({ page }) => {
  const errors = watchErrors(page);
  await serve(page, PAGE);
  await page.goto("/durum.html#" + ID);
  const cards = page.locator(".pb-card");
  await expect(cards).toHaveCount(2);

  // Seçici: oyuncu adları Türkçe sırayla, misafir yok; seçilmeden durum satırı yok
  const sel = page.locator("#pb-me-sel");
  await expect(page.locator(".pb-me label")).toHaveText("Ben kimim?");
  await expect(sel.locator("option")).toHaveText(["Adını seç", "Ali Test", "Berk Test", "Cem Test", "Deniz Test", "Ege Test", "Fatih Test"]);
  await expect(page.locator("#pb-me-hint")).toContainText("kartın başında yazar");
  await expect(page.locator(".pb-me-st")).toHaveCount(0);
  await expect(page.locator("li.me")).toHaveCount(0);

  // Yedekteki biri: ilk kartta yedek sırası, ikincisinde kadro sırası; kendi adı vurgulu
  await sel.selectOption("Deniz Test");
  await expect(cards.nth(0).locator(".pb-me-st")).toHaveText("Yedekte 1. sıradasın");
  await expect(cards.nth(0).locator(".pb-me-st")).toHaveClass(/wait/);
  await expect(cards.nth(1).locator(".pb-me-st")).toHaveText("Kadrodasın (1.)");
  await expect(cards.nth(0).locator("li.me")).toHaveText("Deniz Test(sen)");
  await expect(page.locator("#pb-me-hint")).toHaveText("Seçimin yalnızca bu telefonda saklanır.");

  // Kadrodaki biri: misafir sırayı kaydırır, takımı yazar; olmadığı etkinlikte "adın yok"
  await sel.selectOption("Cem Test");
  await expect(cards.nth(0).locator(".pb-me-st")).toHaveText("Kadrodasın (4.) · Sarılar");
  await expect(cards.nth(0).locator(".pb-me-st")).toHaveClass(/in/);
  await expect(cards.nth(0).locator(".pb-team li.me")).toHaveText("Cem Test");
  await expect(cards.nth(1).locator(".pb-me-st")).toHaveText("Kadroda da yedekte de adın yok");
  await noHorizontalScroll(page);
  expect(await deadZones(page, "oyuncu sayfası")).toEqual([]);

  // Yenile ve yeniden açınca seçim korunur
  await page.locator("#pb-refresh").click();
  await expect(cards.nth(0).locator(".pb-me-st")).toHaveText("Kadrodasın (4.) · Sarılar");
  await page.reload();
  await expect(page.locator("#pb-me-sel")).toHaveValue("Cem Test");
  await expect(cards.nth(0).locator(".pb-me-st")).toHaveText("Kadrodasın (4.) · Sarılar");

  // Bu hafta hiçbir listede olmayan seçili ad seçili kalır, kartlarda "adın yok" yazar
  const next: PubPage = { ...PAGE, events: [{ ...PAGE.events[0], playing: PAGE.events[0].playing.filter((x) => x.n !== "Cem Test") }] };
  await page.unroute(/firestore/);
  await serve(page, next);
  await page.locator("#pb-refresh").click();
  await expect(cards).toHaveCount(1);
  await expect(page.locator("#pb-me-sel")).toHaveValue("Cem Test");
  await expect(cards.nth(0).locator(".pb-me-st")).toHaveText("Kadroda da yedekte de adın yok");

  // Seçimi kaldırınca durum satırları kalkar
  await page.locator("#pb-me-sel").selectOption("");
  await expect(page.locator(".pb-me-st")).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#pb-me-sel")).toHaveValue("");
  expect(errors).toEqual([]);
});

test("oyuncu sayfası (İngilizce): Who am I? ve durum satırı", async ({ page }) => {
  const errors = watchErrors(page);
  await serve(page, { ...PAGE, lang: "en" });
  await page.goto("/durum.html#" + ID);
  await page.locator("#pb-me-sel").selectOption("Ege Test");
  await expect(page.locator(".pb-me label")).toHaveText("Who am I?");
  await expect(page.locator(".pb-card").nth(0).locator(".pb-me-st")).toHaveText("You're #2 on the waitlist");
  await expect(page.locator(".pb-card").nth(0).locator("li.me")).toHaveText("Ege Test(you)");
  expect(errors).toEqual([]);
});

test("oyuncu sayfası: tarayıcı saklamaya izin vermese de seçim yenilemede silinmez", async ({ page }) => {
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    const no = () => {
      throw new DOMException("engelli", "SecurityError");
    };
    Object.defineProperty(window, "localStorage", { get: no, configurable: true });
  });
  await serve(page, PAGE);
  await page.goto("/durum.html#" + ID);
  await page.locator("#pb-me-sel").selectOption("Berk Test");
  await expect(page.locator(".pb-card").nth(0).locator(".pb-me-st")).toHaveText("Kadrodasın (2.) · Turuncular");
  await page.locator("#pb-refresh").click();
  await expect(page.locator(".pb-foot")).toContainText("Güncellendi:");
  await expect(page.locator("#pb-me-sel")).toHaveValue("Berk Test");
  await expect(page.locator(".pb-card").nth(0).locator(".pb-me-st")).toHaveText("Kadrodasın (2.) · Turuncular");
  expect(errors).toEqual([]);
});
