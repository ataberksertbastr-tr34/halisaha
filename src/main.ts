/** Uygulama girişi: veriyi yükler, olayları bağlar, ilk ekranı çizer. */
import "./styles/main.css";
import { setLang, t } from "./i18n";
import { applyExternal, commit, replaceState, setChangeHook, setLockHook, setPersister, setRenderer, store, storeVersion, ui } from "./app/store";
import { needsReservation, reschedule, unfinished } from "./domain/schedule";
import { fieldOf, telHref } from "./domain/fields";
import { dayName } from "./domain/messages";
import { ddmm } from "./domain/dates";
import { eventTitle, isFootball } from "./domain/kinds";
import { syncFromLocation } from "./app/router";
import { dispatch, needsConfirm } from "./app/actions";
import { guestPrefill, importFromFile, onEnter, onField, pitchHandlers } from "./app/handlers";
import { bindPitchDrag } from "./ui/pitchDrag";
import { flush, getMeta, listenOtherTabs, loadIssue, loadState, lockedSnapshot, onSaveError, onStorageBlocked, requestPersistence, saveState, storageMode } from "./data/persist";
import { DAY, hasData, reminderDue, daysSince } from "./data/backup";
import { initSync, onSyncChange, schedulePublish, setLanguage as setSyncLanguage, syncChanged, syncView } from "./sync";
import { refreshSyncSection, syncAlertBanner, syncInviteBanner } from "./ui/views/sync";
import { refreshPubSection } from "./ui/views/pubpage";
import { dismissIosMove, iosMoveBanner } from "./ui/views/iosmove";
import { ruleNewsBanner } from "./ui/views/ruleNews";
import "./app/syncActions";
import "./app/imageActions";
import { renderApp } from "./ui/shell";
import { closeModal, handlePopForModal, isModalOpen } from "./ui/modal";
import { runToastAction, toast } from "./ui/toast";
import { addBanner, bannerHTML, renderBanners } from "./ui/banner";
import { rememberFold } from "./ui/fold";
import { refreshHeroStatus } from "./ui/shell";
import { IC } from "./ui/icons";
import { registerActions } from "./app/actions";
import { applyUpdate, forceUpdate, initPWA, isIOS, isStandalone, promptInstall, pwa } from "./pwa/register";
import { esc } from "./domain/text";
import { applyFilter } from "./ui/components";
import { updateTemplatePreview } from "./ui/views/templates";
import { onEventField } from "./app/eventHandlers";
import { elapsed, tickClock } from "./ui/clock";
import { HAPTIC_ACTIONS, haptic, hideSplash, reducedMotion } from "./ui/motion";
import { fontsReady } from "./ui/fonts";

/** Arama kutusu: yazarken yeniden çiz, imleci koru (kurallar, disiplin). */
function liveSearch(id: string, set: (q: string) => void, q: string): void {
  set(q);
  const input = document.getElementById(id) as HTMLInputElement | null;
  const pos = input?.selectionStart ?? q.length;
  renderApp();
  const again = document.getElementById(id) as HTMLInputElement | null;
  if (again) {
    again.focus({ preventScroll: true });
    again.setSelectionRange(pos, pos);
  }
}
import type { FilterKey } from "./app/store";

async function boot(): Promise<void> {
  // Yazı tipleri veriyle birlikte yüklenir; ilk ekran ikisi de hazır olunca çizilir (yazı atlamasın)
  const fonts = fontsReady();
  const s = await loadState();
  replaceState(s);
  setLang(store.s.settings.lang);
  // Veri uygulamanın daha yeni bir sürümüyle kaydedilmiş: güncellemeden hiçbir şey açılmaz, yazılmaz
  if (loadIssue() === "future") {
    initPWA();
    return showFuture();
  }
  onStorageBlocked(showFuture);
  setPersister((st) => {
    saveState(st);
    if (!getMeta().persisted && hasData(st)) requestPersistence();
  });
  setLockHook(lockedSnapshot);
  onSaveError(() => toast(t("saveFailed")));
  listenOtherTabs((next) => {
    if (isModalOpen()) return;
    replaceState(next);
    renderApp();
    toast(t("otherTab"));
  });
  setRenderer(renderApp);
  syncFromLocation();
  bindEvents();
  setupStorageWarning();
  setupSync();
  setupPWA();
  setupBackupReminder();
  setupReservationReminder();
  setupResultReminder();
  // Kural kitabı güncellendi (Kural 12.2): Kurallar ve Daha sayfalarında; Duyurular'da kart olarak
  addBanner(ruleNewsBanner, ["rules", "more"]);
  // Eşitleme daveti en sonda: yeni sürüm, yedek ve saha hatırlatmalarını ekranın dışına itmesin.
  // iPhone: Safari ile ana ekrandaki uygulamanın verileri ayrı (eşitleme davetinden önce)
  addBanner(iosMoveBanner);
  addBanner(syncInviteBanner);
  autoSchedule();
  await fonts;
  renderApp();
  // Açılış ekranı (yalnızca ana ekrandan açılınca görünür): uygulama çizilince kalkar
  hideSplash();
  // Uygulama ertesi gün öne geldiğinde yeni maç günlerini planla, hatırlatmaları tazele
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      autoSchedule();
      renderApp();
    }
  });
  if (hasData(store.s)) requestPersistence().then(() => undefined);
  // Asıl depo açılamadığı bir oturumda girilenler geri yüklendi
  if (loadIssue() === "recovered") toast(t("storageRecovered"), undefined, 8000);
}

/**
 * Veri uygulamanın daha yeni bir sürümüyle kaydedilmiş (başka pencere ya da cihaz güncellendi):
 * eski kod veriyi bozmasın diye hiçbir şey yazılmaz; tek yol güncellemek.
 */
function showFuture(): void {
  closeModal(false);
  for (const id of ["banner", "tabs"]) document.getElementById(id)!.innerHTML = "";
  document.getElementById("hero")!.innerHTML = '<div class="hero-in"><div class="brand"><span class="brand-name">Predators<small>' + esc(t("organizer")) + "</small></span></div></div>";
  document.getElementById("view")!.innerHTML = '<section class="section" role="alert" aria-labelledby="h-future"><h2 id="h-future">' + esc(t("futureTitle")) + "</h2>" +
    '<p class="muted">' + esc(t("futureText")) + '</p><button type="button" class="btn primary block" id="future-update">' + IC.download + esc(t("update")) + "</button></section>";
  document.getElementById("future-update")!.addEventListener("click", () => {
    toast(t("updating"));
    forceUpdate(flush);
  });
}

/** Asıl depo (IndexedDB) açılamadı: değişiklikler acil kopyaya yazılıyor; kapatıp açmak ve yedek almak önerilir. */
function setupStorageWarning(): void {
  addBanner(() =>
    storageMode() === "local"
      ? bannerHTML({
          icon: IC.alert, tone: "warn", title: esc(t("storageLocalTitle")), text: esc(t("storageLocalText")),
          actions: '<button type="button" class="btn sm primary" data-a="reloadPage">' + esc(t("retry")) + '</button><button type="button" class="btn sm" data-a="shareBackup">' + esc(t("shareBackup")) + "</button>",
        })
      : "",
  );
}

/**
 * Yapıştırılan liste ya da banka metni kendiliğinden önizlenir ("Önizle" dokunuşu gerekmez).
 * Yalnızca birden çok satır tek seferde geldiğinde: elle yazarken araya girmez.
 */
const pasteLen = new WeakMap<HTMLTextAreaElement, number>();
function autoPreview(el: HTMLTextAreaElement): void {
  const before = pasteLen.get(el) ?? el.defaultValue.length;
  pasteLen.set(el, el.value.length);
  const lines = el.value.split(/\r?\n/).filter((l) => l.trim()).length;
  if (el.value.length - before < 20 || lines < 2) return;
  dispatch(el.id === "plist" ? "pastePreview" : "bankPreview", {} as DOMStringMap, el);
}

/** Ekranda yazılıp henüz kaydedilmemiş (değeri ilk hâlinden farklı) bir metin alanı var mı. */
function hasDraft(): boolean {
  // Arama kutuları hariç: değerleri arayüz durumunda tutulur, yeniden çizimde kaybolmaz.
  const els = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("#view input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=search]):not([data-q]):not(#q-rules), #view textarea");
  return Array.from(els).some((el) => el.value !== el.defaultValue);
}

/** Cihazlar arası eşitleme (Firebase). Giriş yapılmamışsa hiçbir şey yüklenmez. */
function setupSync(): void {
  setChangeHook(() => {
    syncChanged();
    setSyncLanguage(store.s.settings.lang);
  });
  initSync({
    getState: () => store.s,
    version: storeVersion,
    apply: (next) => {
      // Açık pencere ya da henüz kaydedilmemiş yazı varken bekle (yeniden çizim yazılanı silmesin).
      if (isModalOpen() || hasDraft()) return false;
      applyExternal(next, t("syncPulled"));
      autoSchedule();
      // Başka cihazdan gelen değişiklik de oyuncu sayfasına yansısın
      schedulePublish();
      return true;
    },
    lock: lockedSnapshot,
    hasData,
    lang: () => store.s.settings.lang,
    canGoogle: () => !(isIOS() && isStandalone()),
  });
  addBanner(syncAlertBanner);
  onSyncChange(() => {
    refreshSyncSection();
    refreshPubSection();
    refreshHeroStatus();
    renderBanners();
  });
}

function autoSchedule(): void {
  // Eski maç günlerinde kalmış boş maçlar da temizlenir (ayar başka cihazda değişmiş olabilir)
  if (reschedule(store.s, new Date()).changed) commit(true);
}

function setupReservationReminder(): void {
  addBanner(() => {
    const m = needsReservation(store.s, new Date())[0];
    if (!m) return "";
    const f = fieldOf(store.s, m);
    const tel = telHref(f?.phone);
    return bannerHTML({
      icon: IC.alert, tone: "warn", title: esc(t("reserveTitle")), text: esc(t("reserveText", { d: dayName(m.date) + " " + ddmm(m.date) + " " + m.time + (f ? ", " + f.name : "") })),
      actions: (tel ? '<a class="btn sm" href="tel:' + esc(tel) + '">' + IC.phone + esc(t("call")) + "</a>" : "") + '<button type="button" class="btn sm primary" data-a="reserve" data-id="' + esc(m.id) + '">' + esc(t("reservedDone")) + "</button>",
    });
  }, ["match"]);
}

/** Saati geçmiş ama bitirilmemiş maç: sonucu, kalıcı sıra cezasını (1.6) ve kesin ödeme listesini bekler. */
function setupResultReminder(): void {
  addBanner(() => {
    const m = unfinished(store.s, new Date())[0];
    if (!m) return "";
    return bannerHTML({
      icon: IC.scoreboard, tone: "warn", title: esc(t("unfinishedTitle")), text: esc(t("unfinishedText", { d: (isFootball(m) ? "" : eventTitle(m) + " · ") + dayName(m.date) + " " + ddmm(m.date) + " " + m.time })),
      actions: '<button type="button" class="btn sm primary" data-a="openResult" data-id="' + esc(m.id) + '">' + esc(t("unfinishedGo")) + "</button>",
    });
  }, ["match"]);
}

function setupBackupReminder(): void {
  addBanner(() => {
    const meta = getMeta();
    const now = Date.now();
    // Eşitleme çalışıyorsa veri bulutta da durur: hatırlatma ayda bire iner.
    const sv = syncView();
    const synced = !!sv.user && now - sv.status.lastSyncAt < 7 * DAY;
    if (!reminderDue(meta, now, hasData(store.s), synced ? 30 : undefined)) return "";
    const text = meta.lastExportAt ? t("reminderText", { n: daysSince(meta.lastExportAt, now) }) : t("reminderNever");
    return bannerHTML({
      icon: IC.download, tone: "warn", title: esc(t("reminderTitle")), text: esc(text),
      actions: '<button type="button" class="btn sm primary" data-a="shareBackup">' + esc(t("shareBackup")) + '</button><button type="button" class="btn sm ghost" data-a="snoozeBackup">' + esc(t("later")) + "</button>",
    });
  });
}

function setupPWA(): void {
  addBanner(() => {
    // Başka pencerede güncellendi: bu pencere eski kodla kaydetmesin diye yenilenmeli
    if (pwa.updatedElsewhere()) return bannerHTML({ icon: IC.download, tone: "warn", title: esc(t("updatedElsewhere")), text: esc(t("updatedElsewhereText")), actions: '<button type="button" class="btn sm primary" data-a="reloadPage">' + esc(t("reloadPage")) + "</button>" });
    // Eşitleme zaten "güncelle" diyorsa aynı işi gören ikinci şerit çıkmaz
    if (!pwa.updateReady() || syncView().status.state === "needsUpdate") return "";
    return bannerHTML({ icon: IC.download, title: esc(t("updateReady")), text: esc(t("updateText")), actions: '<button type="button" class="btn sm primary" data-a="applyUpdate">' + esc(t("update")) + "</button>" });
  });
  registerActions({
    applyUpdate: () => applyUpdate(flush),
    iosMoveDismiss: () => {
      dismissIosMove();
      renderBanners();
    },
    reloadPage: () => {
      flush().finally(() => location.reload());
    },
    install: () => {
      promptInstall().catch(() => toast(t("installHint")));
    },
  });
  pwa.onChange(() => {
    renderBanners();
    refreshHeroStatus();
  });
  window.addEventListener("online", refreshHeroStatus);
  window.addEventListener("offline", refreshHeroStatus);
  initPWA();
}

function bindEvents(): void {
  document.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    const ta = target.closest<HTMLElement>("[data-toast-act]");
    if (ta) {
      runToastAction(Number(ta.dataset.toastAct) || 0);
      return;
    }
    const b = target.closest<HTMLElement>("[data-a]");
    if (b) {
      if (needsConfirm(b, t("sure"))) return haptic("warn");
      const hap = HAPTIC_ACTIONS[b.dataset.a!];
      if (hap) haptic(hap);
      dispatch(b.dataset.a!, b.dataset, b);
      return;
    }
    // Katlanır bölüm elle açılınca içerik kısa bir solmayla gelir (yeniden çizimde gelmez)
    const sm = target.closest("summary");
    if (sm && sm.parentElement instanceof HTMLDetailsElement && !reducedMotion()) sm.parentElement.dataset.anim = "1";
    if (target.id === "modal") closeModal();
  });
  // iPhone Safari :active hâlini yalnızca bir dokunuş dinleyicisi varken uygular (basma tepkisi)
  document.addEventListener("touchstart", () => undefined, { passive: true });
  document.addEventListener("change", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id === "importFile") return importFromFile(el);
    if (el.dataset && el.dataset.f) onField(el);
  });
  document.addEventListener("input", (e) => {
    const el = e.target as HTMLInputElement;
    if (el.id === "tpl-text") return updateTemplatePreview();
    if (el.id === "guestName") return guestPrefill(el.value);
    if (el.id === "plist" || el.id === "bank-text") return autoPreview(el as unknown as HTMLTextAreaElement);
    if (el.id === "q-rules") return liveSearch("q-rules", (q) => (ui.ruleQ = q), el.value);
    if (el.id === "q-disc") return liveSearch("q-disc", (q) => (ui.discQ = q), el.value);
    if (el.dataset && el.dataset.f === "ann.ruleText") return void onEventField(el);
    const k = el.dataset && (el.dataset.q as FilterKey | undefined);
    if (k) {
      ui.f[k].q = el.value;
      applyFilter(k);
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isModalOpen()) closeModal();
    if (e.key === "Enter") onEnter(e);
  });
  // <details data-keep> açık/kapalı durumunu hatırla (toggle olayı kabarcıklanmaz → yakalama)
  document.addEventListener(
    "toggle",
    (e) => {
      const d = e.target as HTMLDetailsElement;
      if (!d.dataset || !d.dataset.keep) return;
      ui.open[d.dataset.keep] = d.open;
      // Ayarlar'ın katlanır bölümleri: hâl uygulama kapanıp açılınca da kalır
      if (d.dataset.fold) rememberFold(d.dataset.keep, d.open, d.dataset.fold === "1");
    },
    true,
  );
  window.addEventListener("popstate", () => {
    if (handlePopForModal()) return;
    syncFromLocation();
    renderApp();
  });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => renderApp());
  bindPitchDrag(pitchHandlers);
  // Maç saati: ekrandaki süreyi her saniye günceller; devre arasında ve sonunda durdurur (Kural 4.1).
  setInterval(() => {
    if (document.visibilityState !== "visible") return;
    tickClock((m) => {
      if (!m.clock) return;
      m.clock = { start: 0, acc: elapsed(m) };
      commit();
    });
  }, 1000);
}

boot().catch((e) => {
  console.error(e);
  document.getElementById("view")!.textContent = "Uygulama açılamadı. Sayfayı yenile.";
});
