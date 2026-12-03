/**
 * Kural kitabı değişince "neler değişti" duyurusu (Kural 12.2).
 * Maddelerin son görülen hâli yalnızca bu cihazda tutulur (eşitlenen veriye girmez, şema
 * değişmez). İlk açılışta kitap sessizce kaydedilir; sonraki bir güncellemede değişen maddeler
 * Duyurular'da ve Kurallar sayfasının üstünde gösterilir. Duyurulunca ya da kapatılınca kart kalkar.
 */
import { lang, t } from "../../i18n";
import { esc } from "../../domain/text";
import { changeIds, ruleChanges, ruleNewsText, ruleSnapshot, type RuleChanges, type RuleSnap } from "../../domain/rules";
import { bannerHTML } from "../banner";
import { ruleChip } from "../components";
import { IC } from "../icons";
import { ruleBook } from "./rules";

const KEY = "halisaha.rulesSeen";
/** Depolama kapalıysa (gizli sekme vb.) oturum boyunca bellekte */
let mem: string | null = null;
/** Son hesaplanan sonuç, kaydın metnine göre (her çizimde yeniden karşılaştırma yapılmaz) */
let cache: { raw: string | null; c: RuleChanges | null } | null = null;

function valid(o: unknown): o is RuleSnap {
  if (!o || typeof o !== "object" || Array.isArray(o)) return false;
  return Object.values(o).every((v) => Array.isArray(v) && v.length === 2 && typeof v[0] === "string" && typeof v[1] === "string");
}

function stored(): string | null {
  try {
    return localStorage.getItem(KEY) ?? mem;
  } catch {
    return mem; // depolama kapalı
  }
}

function parse(raw: string): RuleSnap | null {
  try {
    const o = JSON.parse(raw);
    return valid(o) ? o : null;
  } catch {
    return null;
  }
}

function save(s: RuleSnap): void {
  mem = JSON.stringify(s);
  try {
    localStorage.setItem(KEY, mem);
  } catch {
    /* depolama kapalı: bu oturum boyunca bellekte */
  }
}

/** Duyurulmamış değişiklikler; yoksa null. İlk açılışta kitabı sessizce kaydeder. */
export function ruleNews(): RuleChanges | null {
  const raw = stored();
  if (cache && cache.raw === raw) return cache.c;
  const seen = raw ? parse(raw) : null;
  if (!seen) {
    // İlk açılış (ya da okunamayan kayıt): bugünkü kitap görülmüş sayılır, kart çıkmaz
    save(ruleSnapshot(ruleBook()));
    return null;
  }
  const c = ruleChanges(ruleBook(), seen);
  const out = c.items.length || c.removed.length ? c : null;
  cache = { raw, c: out };
  return out;
}

export function ruleNewsMessage(c: RuleChanges): string {
  return ruleNewsText(ruleBook(), c, lang() === "en" ? "en" : "tr");
}

/** Duyuruldu ya da kapatıldı: kitabın bugünkü hâli görülmüş sayılır. */
export function markRulesSeen(): void {
  save(ruleSnapshot(ruleBook()));
}

/** Değişen maddelerin etiketleri; altın kural yıldızla. Çok uzarsa "+n". */
export function ruleNewsChips(c: RuleChanges, max = 12): string {
  const ids = changeIds(c);
  const chip = (id: string) => (id.startsWith("A")
    ? '<button type="button" class="rchip" data-a="nav" data-v="rules" data-id="' + esc(id) + '" aria-label="' + esc(t("goldenRule") + " " + id.slice(1)) + '">★' + esc(id.slice(1)) + "</button>"
    : ruleChip(id));
  // Çıkarılan madde artık kitapta yok: etiketi düz yazı
  const removed = new Set(c.removed.map((x) => x.id));
  const one = (id: string) => (removed.has(id) ? '<s class="rgone"><span class="visually-hidden">' + esc(t("ruleRemoved")) + " </span>" + esc(id.startsWith("A") ? "★" + id.slice(1) : id) + "</s>" : chip(id));
  return '<span class="rnews">' + ids.slice(0, max).map(one).join("") + (ids.length > max ? '<small class="muted">+' + (ids.length - max) + "</small>" : "") + "</span>";
}

/** Kurallar ve Daha sayfalarının üstündeki şerit: değişen maddeler, Duyur ve kapat. */
export function ruleNewsBanner(): string {
  const c = ruleNews();
  if (!c) return "";
  return bannerHTML({
    icon: IC.megaphone, title: esc(t("ruleNewsTitle")),
    text: esc(t("ruleNewsIds")) + " " + ruleNewsChips(c),
    actions: '<button type="button" class="btn sm primary" data-a="ruleNewsShare">' + IC.share + esc(t("ruleNewsShare")) + '</button><button type="button" class="btn sm ghost" data-a="ruleNewsSkip">' + esc(t("ruleNewsSkip")) + "</button>",
  });
}
