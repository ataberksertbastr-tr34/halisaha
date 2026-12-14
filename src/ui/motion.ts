/**
 * Hareket ve dokunuş hissi: sayfa geçişinin yönü, alt pencerenin kapanış animasyonu,
 * açılış ekranının kalkması ve önemli işlemlerde kısa titreşim.
 * "Hareketi azalt" açık cihazda animasyon yok (CSS ve burada); titreşim cihazda kapatılabilir.
 */
import { TABS, tabOf, type Route } from "../app/router";
import { isIOS } from "../pwa/register";

export type EnterDir = "" | "fwd" | "back" | "fade";

export function reducedMotion(): boolean {
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * Yeni görünümün hangi yönden gireceği. İlk çizimde ve aynı sayfa yeniden çizilirken
 * animasyon yok (yazarken, işaretlerken ekran oynamasın). Sekmeler arası: sağdaki
 * sekmeye geçiş sağdan, soldakine soldan. Alt sayfaya (oyuncu kartı, kurallar …) giriş
 * sağdan, sekmeye geri dönüş soldan; alt sayfadan alt sayfaya yumuşak geçiş.
 */
export function enterDir(prev: Route | null, next: Route): EnterDir {
  if (!prev) return "";
  if (prev.name === next.name && (prev.arg || "") === (next.arg || "")) return "";
  const depth = (r: Route) => ((TABS as string[]).includes(r.name) ? 0 : 1);
  const dp = depth(prev), dn = depth(next);
  if (dn > dp) return "fwd";
  if (dn < dp) return "back";
  if (dn === 1) return "fade";
  const a = TABS.indexOf(tabOf(prev)), b = TABS.indexOf(tabOf(next));
  return b > a ? "fwd" : b < a ? "back" : "";
}

/**
 * Alt pencere kapanırken: pencerenin görüntüsü (aynı düğüm, kimlikleri ve eylemleri
 * sökülmüş, dokunulamaz) gövdeye taşınır ve aşağı kayarak kaybolur. Asıl #modal anında
 * boşaldığı için kapanıştan hemen sonra açılan pencere ya da yönlendirme beklemez.
 */
export function sheetExit(box: HTMLElement): void {
  if (reducedMotion()) return;
  const sheet = box.querySelector<HTMLElement>(".sheet");
  if (!sheet) return;
  const y = sheet.scrollTop;
  const ghost = document.createElement("div");
  ghost.className = "modal-ghost";
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  ["role", "aria-modal", "aria-labelledby", "tabindex", "data-sheet"].forEach((a) => sheet.removeAttribute(a));
  // Görüntü yalnızca görünür: kimlik, ad ve veri öznitelikleri sökülür, hiçbir sorgu ve eylem ona denk gelmez
  sheet.querySelectorAll("*").forEach((e) => {
    for (const a of Array.from(e.attributes)) if (a.name.startsWith("data-") || a.name === "id" || a.name === "name" || a.name === "for") e.removeAttribute(a.name);
  });
  ghost.appendChild(sheet);
  document.body.appendChild(ghost);
  sheet.scrollTop = y;
  let gone = false;
  const done = () => {
    if (gone) return;
    gone = true;
    ghost.remove();
  };
  ghost.addEventListener("animationend", (e) => {
    if (e.target === ghost) done();
  });
  window.setTimeout(done, 400);
}

/**
 * Açılış ekranı (yalnızca ana ekrandan açılınca görünür): uygulama çizilince, en az
 * kısa bir an göründükten sonra kalkar. CSS'teki gecikmeli kapanış yedektir (JS hata verirse).
 */
export function hideSplash(minMs = 600): void {
  const el = document.getElementById("splash");
  if (!el) return;
  const wait = Math.max(0, minMs - performance.now());
  window.setTimeout(() => {
    el.classList.add("out");
    window.setTimeout(() => el.remove(), 360);
  }, wait);
}

/* ---------- titreşim ---------- */

const HAP_KEY = "halisaha.haptics";
export type Haptic = "tick" | "success" | "warn";
const PATTERN: Record<Haptic, number | number[]> = { tick: 10, success: [12, 60, 18], warn: 24 };

/** Eylem → titreşim: kura ve takım kurma, skor, ödeme, maçı bitirme. */
export const HAPTIC_ACTIONS: Record<string, Haptic> = {
  gen: "success", drawTeams: "success", drawGame: "success", drawPairs: "success", drawTables: "success", cupPlay: "success",
  finish: "success", allPaid: "success",
  goal: "tick", score: "tick", pt: "tick", tableWin: "tick", mvp: "tick", paid: "tick", takePayment: "tick",
};

/** Cihaz titreşim verebilir mi (Android: Vibration API; iPhone: iOS 18 ve sonrası anahtar dokunuşu). */
export function hapticsSupported(): boolean {
  return typeof navigator.vibrate === "function" || isIOS();
}

/** Cihaz tercihi (yerel depo; eşitlenmez, şemaya girmez). Varsayılan açık. */
export function hapticsOn(): boolean {
  try {
    return localStorage.getItem(HAP_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setHapticsOn(on: boolean): void {
  try {
    if (on) localStorage.removeItem(HAP_KEY);
    else localStorage.setItem(HAP_KEY, "0");
  } catch {
    /* depolama kapalı: tercih saklanamaz */
  }
}

export function haptic(kind: Haptic = "tick"): void {
  if (!hapticsOn()) return;
  try {
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate(PATTERN[kind]);
      return;
    }
    if (!isIOS()) return;
    // iPhone (Safari 18+): görünmez bir anahtara dokunmak sistemin dokunuş titreşimini verir
    const label = document.createElement("label");
    label.setAttribute("aria-hidden", "true");
    label.style.display = "none";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.setAttribute("switch", "");
    label.appendChild(input);
    document.head.appendChild(label);
    label.click();
    label.remove();
  } catch {
    /* titreşim desteklenmiyor */
  }
}
