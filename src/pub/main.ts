/**
 * Oyuncu durum sayfası (durum.html#<kimlik>): organizatörün yayınladığı yaklaşan etkinliklerin
 * kadrosunu ve yedek sırasını salt okunur gösterir. Uygulamanın kendisini ve Firebase SDK'sını
 * yüklemez; tek belgeyi oturumsuz okur (firestore.rules: pub/{id} herkese açık okunur).
 * Dakikada bir ve sayfa öne gelince yenilenir.
 *
 * "Ben kimim?": oyuncu sayfadaki adlardan kendini seçer; seçim yalnızca kendi tarayıcısında saklanır.
 * Her kartın başında kadroda mı, yedekte kaçıncı mı olduğu yazar ve kendi adı vurgulanır.
 *
 * Kişi başı ücret: kesinleşmeden "~" ile tahmin, kesinleşme anından sonra ödenecek pay (Kural 2.1–2.3, 15.4).
 */
import "./pub.css";
import { fontsReady } from "../ui/fonts";
import { activeConfig, EMULATOR, EMULATOR_HOST } from "../sync/config";
import { firestoreBase, readPub } from "../sync/firestore";
import { mePlan, meStatus, pubNames, validPubId, type PubEvent, type PubName, type PubPage, type PubPlanMatch } from "../domain/pubpage";

type Lang = "tr" | "en";
const TXT = {
  tr: {
    sub: "Kadro durumu", loading: "Yükleniyor…", none: "Yaklaşan etkinlik yok.", closed: "Bu sayfa kapalı ya da bağlantı yanlış. Organizatöre sor.",
    offline: "İnternet yok; bağlantı gelince yenilenir.", error: "Sayfa yüklenemedi. Biraz sonra yeniden dene.", refresh: "Yenile",
    squad: "Kadro", wait: "Yedek sırası", maybe: "Belki: {n} kişi", teams: "Takımlar", map: "Haritada aç", guest: "misafir",
    locked: "Kadro kesinleşti", lockAt: "Kadro {d} kesinleşir", left: "{n} kişi eksik", full: "Kadro dolu", going: "{n} kişi",
    updated: "Güncellendi: {d}", how: "Yazılmak ya da çıkmak için organizatöre WhatsApp'tan yaz. Kesinleşmeden sonra çekilen, yerine kimse gelmezse payını öder (Kural {r}).",
    me: "Ben kimim?", mePick: "Adını seç", meHint: "Adını seçersen her etkinlikte kadroda mı, yedekte kaçıncı mı olduğun kartın başında yazar.",
    meSaved: "Seçimin yalnızca bu telefonda saklanır.", meIn: "Kadrodasın ({n}.)", meTeam: "Kadrodasın ({n}.) · {t}",
    meWait: "Yedekte {n}. sıradasın", meOut: "Kadroda da yedekte de adın yok", you: "sen",
    fee: "Kişi başı {p}", feeEst: "Kişi başı ~{p}", feeEstLock: "Tahmini; kadro kesinleşince netleşir.", feeEstOpen: "Tahmini; katılan sayısına göre değişir.",
    feePay: "Ücret başlamadan önce organizatörün IBAN'ına gönderilir (Kural {r}).", free: "ücretsiz",
    plan: "Kort sırası", round: "{n}. tur", court: "{n}. kort", rest: "Bekler: {n}", mePlay: "Kortta: {p} tur", meRest: "Bekliyorsun: {p} tur",
    days: ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"],
  },
  en: {
    sub: "Squad status", loading: "Loading…", none: "No upcoming events.", closed: "This page is closed or the link is wrong. Ask the organiser.",
    offline: "No internet; the page refreshes once you are back online.", error: "Could not load the page. Try again shortly.", refresh: "Refresh",
    squad: "Squad", wait: "Waitlist", maybe: "Maybe: {n}", teams: "Teams", map: "Open map", guest: "guest",
    locked: "Squad locked", lockAt: "Squad locks {d}", left: "{n} spots left", full: "Squad full", going: "{n} going",
    updated: "Updated: {d}", how: "To join or drop out, message the organiser on WhatsApp. Dropping out after the lock means paying your share unless someone replaces you (Rule {r}).",
    me: "Who am I?", mePick: "Pick your name", meHint: "Pick your name to see at the top of each event whether you are in the squad or where you are on the waitlist.",
    meSaved: "Your choice is saved on this phone only.", meIn: "You're in the squad (#{n})", meTeam: "You're in the squad (#{n}) · {t}",
    meWait: "You're #{n} on the waitlist", meOut: "You're not in the squad or on the waitlist", you: "you",
    fee: "{p} per person", feeEst: "~{p} per person", feeEstLock: "Estimate; final once the squad locks.", feeEstOpen: "Estimate; depends on how many join.",
    feePay: "Send it to the organiser's IBAN before the start (Rule {r}).", free: "free",
    plan: "Court rotation", round: "Round {n}", court: "Court {n}", rest: "Waiting: {n}", mePlay: "On court: round {p}", meRest: "Waiting: round {p}",
    days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  },
};

let lang: Lang = "tr";
const tx = (k: Exclude<keyof (typeof TXT)["tr"], "days">, v: Record<string, string | number> = {}) => {
  let s = TXT[lang][k];
  for (const x in v) s = s.split("{" + x + "}").join(String(v[x]));
  return s;
};

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const p2 = (n: number) => String(n).padStart(2, "0");

function day(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return TXT[lang].days[dt.getDay()] + " " + p2(d) + "." + p2(m);
}
function when(ms: number): string {
  const d = new Date(ms);
  return TXT[lang].days[d.getDay()].slice(0, 3) + " " + p2(d.getDate()) + "." + p2(d.getMonth() + 1) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes());
}
const safeUrl = (u: string) => (/^https:\/\//i.test(u) ? u : "");
/** Uygulamadaki gibi: 1.250 ₺, 187,5 ₺ */
const nf = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 });
const tl = (n: number) => nf.format(Math.round(n * 100) / 100) + " ₺";

/** Kendini seçen oyuncunun adı mı (misafir kaydı sayılmaz). */
const isMe = (x: PubName, me: string) => !!me && !x.g && x.n === me;

function li(x: PubName, me: string): string {
  const tags = [x.g ? tx("guest") : "", x.f ? tx("free") : "", isMe(x, me) ? tx("you") : ""].filter(Boolean).join(", ");
  return (isMe(x, me) ? '<li class="me">' : "<li>") + esc(x.n) + (tags ? '<span class="pb-g">(' + esc(tags) + ")</span>" : "") + "</li>";
}
const names = (list: PubName[], me: string) => list.map((x) => li(x, me)).join("");

/**
 * Kişi başı ücret (Kural 2.1–2.3, 15.4). Kesinleşmeden önce "~" ile tahmin; kesinleşme anından sonra
 * yayındaki ödeyenlere göre pay. Sabit ücret hep kesindir. Ücret yoksa (0) satır çıkmaz.
 */
function feeLine(e: PubEvent, locked: boolean): string {
  const v = (locked ? e.feeLocked : e.fee) || 0;
  if (v <= 0) return "";
  const est = !e.feeFixed && !locked;
  return '<p class="pb-fee"><b>' + esc(tx(est ? "feeEst" : "fee", { p: tl(v) })) + '</b></p><p class="pb-sub pb-fee-how">' +
    esc((est ? tx(e.lockAt ? "feeEstLock" : "feeEstOpen") + " " : "") + tx("feePay", { r: e.feeRule || "2.3" })) + "</p>";
}

/** Kartın başındaki "Kadrodasın (7.)" / "Yedekte 2. sıradasın" satırı. */
function meLine(e: PubEvent, me: string): string {
  if (!me) return "";
  const st = meStatus(e, me);
  const text = st.k === "in" ? (st.team ? tx("meTeam", { n: st.n, t: st.team }) : tx("meIn", { n: st.n })) : st.k === "wait" ? tx("meWait", { n: st.n }) : tx("meOut");
  return '<p class="pb-me-st ' + st.k + '">' + esc(text) + "</p>" + mePlanLine(e, me);
}

/** Kort sırasında oynadığı ve beklediği turlar (Kural 22.2). */
function mePlanLine(e: PubEvent, me: string): string {
  const x = mePlan(e, me);
  if (!x) return "";
  const list = (ns: number[]) => ns.map((n) => n + (lang === "tr" ? "." : "")).join(", ");
  const parts = [x.play.length ? tx("mePlay", { p: list(x.play) }) : "", x.rest.length ? tx("meRest", { p: list(x.rest) }) : ""].filter(Boolean);
  return '<p class="pb-me-plan">' + esc(parts.join(" · ")) + "</p>";
}

/** Paylaşılmış kort sırası: turun saati, kortlardaki eşleşmeler (kazanan kalın, skor sağda), bekleyenler. */
function planList(e: PubEvent, me: string): string {
  const p = e.plan;
  if (!p || !p.rounds.length) return "";
  const side = (l: PubName[], won: boolean) => {
    const txt = l.map((x) => (isMe(x, me) ? "<u>" + esc(x.n) + "</u>" : esc(x.n))).join(" &amp; ");
    return won ? "<b>" + txt + "</b>" : txt;
  };
  const match = (x: PubPlanMatch, i: number) => {
    const mine = [...x.a, ...x.b].some((y) => isMe(y, me));
    return '<div class="pb-pm' + (mine ? " me" : "") + '">' + (p.courts > 1 ? '<span class="pb-pc">' + esc(tx("court", { n: i + 1 })) + "</span>" : "") +
      '<span class="pb-pn">' + side(x.a, x.w === "a") + " – " + side(x.b, x.w === "b") + "</span>" + (x.s ? '<span class="pb-ps">' + esc(x.s) + "</span>" : "") + "</div>";
  };
  return "<h3>" + esc(tx("plan")) + '</h3><ol class="pb-plan">' + p.rounds.map((r, ri) =>
    '<li><div class="pb-pr"><b>' + esc(tx("round", { n: ri + 1 })) + "</b> " + esc(r.t) + "</div>" + r.m.map(match).join("") +
    (r.rest.length ? '<div class="pb-prest' + (r.rest.some((x) => isMe(x, me)) ? " me" : "") + '">' + esc(tx("rest", { n: r.rest.map((x) => x.n).join(", ") })) + "</div>" : "") + "</li>").join("") + "</ol>";
}

function card(e: PubEvent, now: number, me: string): string {
  const locked = !!e.lockAt && now >= e.lockAt;
  const n = e.playing.length;
  const count = e.cap ? n + "/" + e.cap : String(n);
  const sub = e.cap ? (n >= e.cap ? tx("full") : tx("left", { n: e.cap - n })) : tx("going", { n });
  const map = safeUrl(e.map);
  let h = '<article class="pb-card"><h2>' + esc(e.icon + " " + e.title) + '</h2><div class="pb-when">' + esc(day(e.date) + " · " + e.time) + "</div>";
  if (e.venue) h += '<div class="pb-venue">' + esc(e.venue) + (map ? ' · <a href="' + esc(map) + '" target="_blank" rel="noopener">' + esc(tx("map")) + "</a>" : "") + "</div>";
  h += meLine(e, me);
  h += '<div class="pb-status"><span class="pb-count">' + esc(count) + '</span><span class="pb-sub">' + esc(sub) + "</span>" +
    (e.lockAt ? '<span class="pb-chip ' + (locked ? "lock" : "open") + '">' + esc(locked ? tx("locked") : tx("lockAt", { d: when(e.lockAt) })) + "</span>" : "") + "</div>";
  h += feeLine(e, locked);
  if (e.teams) {
    const team = (t: NonNullable<PubEvent["teams"]>["a"]) => '<div class="pb-team"><b><span class="pb-dot" style="background:' + esc(/^#[0-9a-f]{6}$/i.test(t.color) ? t.color : "#999") + '"></span>' + esc(t.name) + "</b><ul>" +
      t.ids.map((x) => (isMe(x, me) ? '<li class="me">' : "<li>") + esc(x.n) + "</li>").join("") + "</ul></div>";
    h += "<h3>" + esc(tx("teams")) + '</h3><div class="pb-teams">' + team(e.teams.a) + team(e.teams.b) + "</div>";
  }
  h += planList(e, me);
  if (n) h += "<h3>" + esc(tx("squad")) + '</h3><ol class="pb-list">' + names(e.playing, me) + "</ol>";
  if (e.wait.length) h += "<h3>" + esc(tx("wait")) + '</h3><ol class="pb-list">' + names(e.wait, me) + "</ol>";
  if (e.maybe) h += '<p class="pb-sub">' + esc(tx("maybe", { n: e.maybe })) + "</p>";
  h += '<p class="pb-sub">' + esc(tx("how", { r: e.lockRule })) + "</p>";
  return h + "</article>";
}

const root = () => document.getElementById("pb")!;
function message(text: string): void {
  last = null;
  root().innerHTML = '<p class="pb-msg">' + esc(text) + '</p><p class="pb-foot"><button type="button" class="pb-btn" id="pb-refresh">' + esc(tx("refresh")) + "</button></p>";
}

/**
 * "Ben kimim?" seçimi yalnızca bu tarayıcıda, sayfa bağlantısına göre saklanır. Tarayıcı saklamaya
 * izin vermezse (gizli sekme) seçim bu açılış boyunca bellekte kalır; dakikalık yenileme silmez.
 */
const meKey = (id: string) => "predators.pub.me." + id;
const memMe: Record<string, string> = {};
function getMe(id: string): string {
  if (id in memMe) return memMe[id];
  try {
    return localStorage.getItem(meKey(id)) || "";
  } catch {
    return "";
  }
}
function setMe(id: string, name: string): void {
  memMe[id] = name;
  try {
    if (name) localStorage.setItem(meKey(id), name);
    else localStorage.removeItem(meKey(id));
  } catch {
    /* saklanamazsa seçim bellekte, bu açılışla sınırlı kalır */
  }
}

/** Son okunan sayfa: seçim değişince ağa gitmeden yeniden çizilir. */
let last: { id: string; page: PubPage; at: number; me: string } | null = null;

function picker(opts: string[], me: string): string {
  return '<div class="pb-me-row"><label for="pb-me-sel">' + esc(tx("me")) + '</label><select id="pb-me-sel"><option value="">' + esc(tx("mePick")) + "</option>" +
    opts.map((n) => '<option value="' + esc(n) + '"' + (n === me ? " selected" : "") + ">" + esc(n) + "</option>").join("") +
    '</select></div><p class="pb-sub" id="pb-me-hint"></p>';
}

function render(): void {
  if (!last) return;
  const { page, at, me } = last;
  if (!document.getElementById("pb-ev")) root().innerHTML = '<section class="pb-me" id="pb-me" hidden></section><div id="pb-ev"></div>';
  // Seçilen ad bu hafta hiçbir listede yoksa da seçili kalır
  const found = pubNames(page);
  const opts = me && !found.includes(me) ? found.concat(me).sort((a, b) => a.localeCompare(b, "tr")) : found;
  const box = document.getElementById("pb-me")!;
  // Seçici yalnızca ad listesi değişince yeniden kurulur: dakikalık yenileme açık seçiciyi kapatmasın
  const key = lang + "\n" + opts.join("\n");
  if (box.dataset.key !== key) {
    box.dataset.key = key;
    box.innerHTML = picker(opts, me);
  }
  box.hidden = !opts.length;
  const sel = document.getElementById("pb-me-sel") as HTMLSelectElement | null;
  if (sel && sel.value !== me) sel.value = me;
  const hint = document.getElementById("pb-me-hint");
  if (hint) hint.textContent = me ? tx("meSaved") : tx("meHint");
  const now = Date.now();
  document.getElementById("pb-ev")!.innerHTML = (page.events.length ? page.events.map((e) => card(e, now, me)).join("") : '<p class="pb-msg">' + esc(tx("none")) + "</p>") +
    '<p class="pb-foot">' + esc(tx("updated", { d: when(at) })) + '<br><button type="button" class="pb-btn" id="pb-refresh">' + esc(tx("refresh")) + "</button></p>";
}

let busy = false;
/** Yazı tipleri sayfa verisiyle birlikte yüklenir; kartlar ikisi de hazır olunca çizilir (yazı atlamasın). */
const fonts = fontsReady();

async function load(): Promise<void> {
  const id = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  const cfg = activeConfig();
  if (!validPubId(id) || !cfg) return message(tx("closed"));
  if (busy) return;
  busy = true;
  try {
    const doc = await readPub({ projectId: cfg.projectId, apiKey: EMULATOR ? undefined : cfg.apiKey, base: firestoreBase(EMULATOR ? EMULATOR_HOST : undefined) }, id);
    if (!doc) return message(tx("closed"));
    const page = JSON.parse(doc.data) as PubPage;
    lang = page.lang === "en" ? "en" : "tr";
    document.documentElement.lang = lang;
    document.getElementById("pb-sub")!.textContent = tx("sub");
    last = { id, page, at: doc.at, me: getMe(id) };
    await fonts;
    render();
  } catch {
    message(navigator.onLine === false ? tx("offline") : tx("error"));
  } finally {
    busy = false;
  }
}

document.addEventListener("click", (e) => {
  if ((e.target as HTMLElement).closest("#pb-refresh")) void load();
});
document.addEventListener("change", (e) => {
  const t = e.target as HTMLElement;
  if (t.id !== "pb-me-sel" || !last) return;
  last.me = (t as HTMLSelectElement).value;
  setMe(last.id, last.me);
  render();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") void load();
});
window.addEventListener("online", () => void load());
window.addEventListener("hashchange", () => void load());
setInterval(() => {
  if (document.visibilityState === "visible") void load();
}, 60_000);
void load();
