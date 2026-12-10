/**
 * Veri migration sistemi.
 *
 * Eski uygulamanın (legacy/index.html) "Yedeği kopyala" çıktısı şema v1 ve v2
 * olabilir; ikisi de burada eksiksiz güncel şemaya taşınır. Kural:
 *  - Bilinmeyen alanlar silinmez (ileri uyumluluk).
 *  - Her şema değişikliği yeni bir adım (STEPS) ve test ister.
 *  - Daha yeni bir uygulamadan gelen yedek reddedilir (veri kaybını önlemek için).
 */
import { defaults, SCHEMA_VERSION } from "./schema";
import type { Att, Bracket, Car, CourtPlan, Draw, Expense, ExtraCharge, Field, Game, GameType, Infraction, Kind, LogEntry, LogEv, Match, PairRule, Payment, Player, Pos, Queue, Sanction, Sheet, Side, State } from "./types";
import { KINDS } from "./types";
import { payersOf, shareOf } from "./money";
import { clampRating, uid } from "./text";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Raw = any;

export class BackupError extends Error {
  constructor(public code: "invalid" | "future", message?: string) {
    super(message || code);
    this.name = "BackupError";
  }
}

const POS_OK = new Set(["", "GK", "DEF", "DM", "MID", "AM", "FWD"]);
const ATT_OK = new Set(["in", "maybe", "out", "late"]);
const STATUS_OK = new Set(["open", "played", "cancelled"]);
const KIND_OK = new Set<string>(KINDS);
const GAME_OK = new Set(["sets", "tennis", "tavla", "rounds", "result"]);
const SANCTION_OK = new Set(["warn", "bench", "ban", "expel", "kindBan", "dropDay", "dropGame", "remove", "damage"]);
const LOG_OK = new Set(["in", "wait", "up", "down", "maybe", "out", "late", "clear"]);

const isObj = (x: unknown): x is Record<string, any> => !!x && typeof x === "object" && !Array.isArray(x);
const arr = <T = Raw>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
const num = (x: unknown, d = 0) => {
  const n = Number(x);
  return Number.isFinite(n) ? n : d;
};
const str = (x: unknown) => (x == null ? "" : String(x));

/**
 * v1 → v2 (eski uygulamadaki migrate() ile birebir aynı mantık; idempotent):
 *  - settings.field (metin) → fields[] kaydı + defaultFieldId
 *  - oyuncu/misafir gk:true → pos:"GK"
 *  - maç field (isim) → fieldId
 */
function legacyV1toV2(s: Raw): Raw {
  const d = defaults();
  const old = isObj(s.settings) ? s.settings : {};
  s.settings = Object.assign(d.settings, old);
  if (!Array.isArray(s.settings.slots)) s.settings.slots = d.settings.slots;
  s.fields = arr(s.fields);
  if (typeof s.settings.field === "string") {
    const name = s.settings.field.trim();
    if (name && !s.fields.some((f: Raw) => f && f.name === name)) {
      const f = { id: uid(), name, address: "", link: "", phone: "", price: num(s.settings.price), lat: null, lng: null };
      s.fields.push(f);
      if (!s.settings.defaultFieldId) s.settings.defaultFieldId = f.id;
    }
    delete s.settings.field;
  }
  s.players = arr(s.players);
  s.players.forEach((p: Raw) => {
    if (!isObj(p)) return;
    if (!p.pos) p.pos = p.gk ? "GK" : "";
    delete p.gk;
    if (p.phone == null) p.phone = "";
  });
  s.matches = arr(s.matches);
  s.matches.forEach((m: Raw) => {
    if (!isObj(m)) return;
    m.att = m.att || {}; m.order = m.order || []; m.guests = m.guests || []; m.paid = m.paid || {};
    m.exempt = m.exempt || {}; m.teams = m.teams || { a: [], b: [] };
    arr(m.guests).forEach((g: Raw) => {
      if (!isObj(g)) return;
      if (!g.pos) g.pos = g.gk ? "GK" : "";
      delete g.gk;
    });
    if (!m.fieldId && m.field) {
      const f = s.fields.find((x: Raw) => x && x.name === m.field);
      if (f) m.fieldId = f.id;
    }
  });
  s.updatedAt = s.updatedAt || 0;
  return s;
}

/**
 * v2 → v3:
 *  - Ödeme işaretleri (m.paid[id] = true) hesap defterine taşınır: her biri o
 *    maça yazılmış, maçın payı kadar bir ödeme kaydı olur. Eski uygulamada
 *    etkisiz olan işaretler (ödeyen olmayan / iptal maç) taşınmaz → borçlar aynen kalır.
 *  - Oynanmış maçların ödeme listesi ve payı dondurulur (m.bill).
 *  - Yeni alanlar varsayılanlarla eklenir (sabit oyuncu, kilit, gol, maçın oyuncusu,
 *    gelmedi, rezervasyon, şablonlar, giderler, eşleşme kuralları).
 */
function v2to3(s: Raw): Raw {
  const d = defaults();
  s.settings = Object.assign(d.settings, isObj(s.settings) ? s.settings : {});
  s.players.forEach((p: Raw) => {
    if (isObj(p)) p.fixed = !!p.fixed;
  });
  const payments: Payment[] = arr<Payment>(s.payments);
  const st = s as State;
  s.matches.forEach((m: Raw) => {
    if (!isObj(m)) return;
    m.locks = isObj(m.locks) ? m.locks : {};
    m.goals = isObj(m.goals) ? m.goals : {};
    m.mvp = str(m.mvp);
    m.noshow = isObj(m.noshow) ? m.noshow : {};
    m.reserved = !!m.reserved;
    const paid = isObj(m.paid) ? m.paid : {};
    delete m.paid;
    if (m.status === "cancelled") return;
    const payers = payersOf(st, m as Match);
    const share = shareOf(st, m as Match);
    if (m.status === "played") m.bill = { payers, share };
    payers.forEach((id) => {
      if (paid[id] && share > 0) payments.push({ id: uid(), pid: id, amount: share, at: str(m.date), mid: str(m.id) });
    });
  });
  s.payments = payments;
  s.expenses = arr(s.expenses);
  s.pairRules = arr(s.pairRules);
  s.skipped = arr(s.skipped);
  return s;
}

/**
 * v3 → v4 (Predators: etkinlikler ve disiplin):
 *  - Tüm eski maçlar halı saha maçıdır (kind: "football"), kesinleşme 24 saat.
 *  - Yeni alanlar varsayılanlarla eklenir: oyundan alınanlar, hazırlık listesi,
 *    ön anlaşmalar, araç paylaşımı, oyunlar; kişiye yazılan ek borçlar ve
 *    disiplin kayıtları; takım adları/renkleri, borç engeli, 1.6 cezası.
 *  - Hiçbir hesap değişmez: maç payları ve ödemeler aynen kalır.
 */
function v3to4(s: Raw): Raw {
  s.matches.forEach((m: Raw) => {
    if (!isObj(m)) return;
    if (!m.kind) m.kind = "football";
    if (m.lockH == null) m.lockH = 24;
  });
  s.charges = arr(s.charges);
  s.discipline = arr(s.discipline);
  return s;
}

/**
 * v4 → v5 (turnuva, puan cetveli, sakatlık, korner serisi):
 *  - Her etkinliğe boş sakatlık listesi ve puan cetveli eklenir.
 *  - Turnuva tablosu ve korner serisi isteğe bağlıdır; eski veride yoktur.
 *  - Hiçbir hesap değişmez.
 */
function v4to5(s: Raw): Raw {
  s.matches.forEach((m: Raw) => {
    if (!isObj(m)) return;
    if (!isObj(m.injured)) m.injured = {};
    if (!Array.isArray(m.sheets)) m.sheets = [];
  });
  return s;
}

/**
 * v5 → v6 (katılım günlüğü, gönderilen mesajlar):
 *  - Her etkinliğe boş katılım günlüğü eklenir; geçmişe dönük kayıt üretilmez
 *    (eski yanıtların ne zaman verildiği bilinmiyor).
 *  - Her etkinliğe boş "gönderilen mesajlar" kaydı eklenir (eski paylaşımlar bilinmiyor).
 *  - Hiçbir hesap değişmez.
 */
function v5to6(s: Raw): Raw {
  s.matches.forEach((m: Raw) => {
    if (!isObj(m)) return;
    if (!Array.isArray(m.log)) m.log = [];
    if (!isObj(m.sent)) m.sent = {};
  });
  return s;
}

/**
 * v6 → v7 (defansif ve ofansif orta saha mevkileri):
 *  - Veri değişmez; mevki listesine "DM" ve "AM" eklendi.
 *  - Sürüm, eski uygulamanın yeni mevkileri silmemesi için artar: v6 uygulaması v7 veriyi
 *    görünce hiçbir şeyi değiştirmeden "Önce güncelle" der (yerelde ve eşitlemede).
 */
function v6to7(s: Raw): Raw {
  return s;
}

/**
 * v7 → v8 (sabit kişi başı ücret):
 *  - Ayarlara "sabit kişi başı ücret" eklendi; eski veride 0'dır (saha ücreti bölünür, eskisi gibi).
 *  - Sürüm, eski uygulamanın bu ayarı bilmeden borçları farklı hesaplamaması için artar:
 *    v7 uygulaması v8 veriyi görünce hiçbir şeyi değiştirmeden "Önce güncelle" der.
 */
function v7to8(s: Raw): Raw {
  if (isObj(s.settings) && s.settings.fixedShare == null) s.settings.fixedShare = 0;
  return s;
}

/**
 * v8 → v9 (karar bekleyenler: tekrarlanan ihlal önerisi):
 *  - Ayarlara iki eşik eklendi: son 3 ayda 3 geç ödeme (Kural 2.4), son 5 etkinlikte 2 kez
 *    habersiz gelmeme (Kural 1.6, 9.3). Eski veride varsayılanlar.
 *  - "Geç" denen öneriler için boş "snooze" kaydı.
 *  - Sürüm, eski uygulamanın yeni ayarları ve ertelemeleri bilmeden eşitlemesini önlemek için
 *    artar: v8 uygulaması v9 veriyi görünce hiçbir şeyi değiştirmeden "Önce güncelle" der.
 */
function v8to9(s: Raw): Raw {
  if (isObj(s.settings)) {
    if (s.settings.lateLimit == null) s.settings.lateLimit = 3;
    if (s.settings.noShowLimit == null) s.settings.noShowLimit = 2;
  }
  if (!isObj(s.snooze)) s.snooze = {};
  return s;
}

/**
 * v9 → v10 (tenis, Kural Bölüm 22):
 *  - Yeni etkinlik türü "tennis" ve oyun türü "tennis"; tenis oyununda girilen set skorları
 *    "s6-4" kaydı olarak tutulur. Eski veride değişecek bir şey yok.
 *  - Sürüm yine de artar: v9 uygulaması tanımadığı türü halı saha maçına, tanımadığı oyunu
 *    "sonuç"a çevirip set kayıtlarını siliyordu. v10 veriyi görünce hiçbir şeyi değiştirmeden
 *    "Önce güncelle" der; tenis etkinlikleri eski bir cihazla eşitlenirken bozulmaz.
 */
function v9to10(s: Raw): Raw {
  return s;
}

/**
 * v10 → v11 (tenis kort sırası, Kural 22.2):
 *  - Etkinliğe "plan" (turlar, kortlar, bekleyenler), oyuna "slot" (turdaki yeri) eklendi.
 *    Eski veride değişecek bir şey yok.
 *  - Sürüm yine de artar: v10 uygulaması tanımadığı alanları temizliğe takıp siliyordu;
 *    v11 veriyi görünce "Önce güncelle" der, kort sırası eski bir cihazla eşitlenirken kaybolmaz.
 */
function v10to11(s: Raw): Raw {
  return s;
}

/** Sürüm N'den N+1'e geçiş adımları (v1→v2 yukarıdaki legacyV1toV2'dir). */
const STEPS: Record<number, (s: Raw) => Raw> = {
  2: v2to3,
  3: v3to4,
  4: v4to5,
  5: v5to6,
  6: v6to7,
  7: v7to8,
  8: v8to9,
  9: v9to10,
  10: v10to11,
};

function detectVersion(s: Raw): number {
  const v = Math.floor(num(s.v, 1));
  return v >= 1 ? v : 1;
}

function normBracket(b: Raw): Bracket {
  const seeds = arr(b.seeds).map((x: Raw) => (Array.isArray(x) ? x.map(str).filter(Boolean) : null)).map((x: string[] | null) => (x && x.length ? x : null));
  // Yuva sayısı 2'nin kuvveti olmalı; değilse eksik yuvalar bay olur
  let n = 2;
  while (n < seeds.length) n *= 2;
  while (seeds.length < n) seeds.push(null);
  const picks: Bracket["picks"] = {};
  if (isObj(b.picks)) {
    for (const k in b.picks) {
      const p = b.picks[k];
      if (!isObj(p) || !/^\d+-\d+$/.test(k)) continue;
      const out: Bracket["picks"][string] = { key: str(p.key) };
      if (p.gid) out.gid = str(p.gid);
      if (p.win === "a" || p.win === "b") out.win = p.win;
      picks[k] = out;
    }
  }
  return { seeds, picks };
}

function normPlan(p: Raw): CourtPlan {
  const ids = (x: Raw): string[] => arr(x).map(str).filter(Boolean);
  const rounds = arr(p.rounds).filter(isObj).map((r: Raw) => ({
    m: arr(r.m).filter(isObj).map((x: Raw) => ({ a: ids(x.a), b: ids(x.b) })).filter((x: { a: string[]; b: string[] }) => x.a.length && x.b.length),
    rest: ids(r.rest),
  }));
  return { courts: Math.max(1, Math.round(num(p.courts, 1))), slot: Math.max(1, Math.round(num(p.slot, 20))), size: num(p.size) === 2 ? 2 : 1, rounds };
}

/**
 * Tip güvenliği için son temizlik: eksik alanları varsayılanla doldurur, hiçbir bilgiyi silmez.
 * Girdiyi yerinde değiştirir; güncel şemadaki (v6) durumlar için idempotenttir (eşitleme de kullanır).
 */
export function normalize(s: Raw): State {
  const d = defaults();
  const st = s.settings;
  st.price = num(st.price);
  st.format = num(st.format, 7) || 7;
  st.gkFree = st.gkFree !== false;
  st.round = st.round !== false;
  st.lang = st.lang === "en" ? "en" : "tr";
  st.theme = st.theme === "light" || st.theme === "dark" ? st.theme : "system";
  st.iban = str(st.iban); st.ibanName = str(st.ibanName); st.defaultFieldId = str(st.defaultFieldId);
  st.slots = arr(st.slots).filter(isObj).map((x: Raw) => ({ ...x, d: x.d === "" || x.d == null ? "" : num(x.d), t: str(x.t) || "21:00" }));
  if (!st.slots.length) st.slots = d.settings.slots;
  st.templates = isObj(st.templates) ? Object.fromEntries(Object.entries(st.templates).filter(([, v]) => typeof v === "string")) : {};
  st.autoSchedule = st.autoSchedule !== false;
  st.avoidRepeat = st.avoidRepeat !== false;
  st.perf = st.perf !== false;
  st.reserveDays = st.reserveDays == null ? d.settings.reserveDays : Math.max(0, Math.round(num(st.reserveDays, 2)));
  const team = (x: Raw) => ({ name: str(isObj(x) ? x.name : "").slice(0, 24), color: /^#[0-9a-f]{6}$/i.test(str(isObj(x) ? x.color : "")) ? str(x.color) : "" });
  st.teamA = team(st.teamA);
  st.teamB = team(st.teamB);
  st.debtBlock = st.debtBlock !== false;
  st.noShowPenalty = st.noShowPenalty !== false;
  st.inviteDays = Math.min(6, Math.max(1, Math.round(num(st.inviteDays, d.settings.inviteDays)) || d.settings.inviteDays));
  st.remindAt = /^([01]\d|2[0-3]):[0-5]\d$/.test(str(st.remindAt)) ? str(st.remindAt) : d.settings.remindAt;
  st.pubId = /^[a-z0-9]{20,40}$/.test(str(st.pubId)) ? str(st.pubId) : "";
  st.fixedShare = Math.max(0, Math.round(num(st.fixedShare, 0) * 100) / 100);
  const limit = (x: unknown, def: number, max: number) => (x == null || x === "" ? def : Math.min(max, Math.max(0, Math.round(num(x, def)))));
  st.lateLimit = limit(st.lateLimit, d.settings.lateLimit, 9);
  st.noShowLimit = limit(st.noShowLimit, d.settings.noShowLimit, 5);

  s.fields = arr(s.fields).filter(isObj).map((f: Raw): Field => ({
    ...f, id: str(f.id) || uid(), name: str(f.name), address: str(f.address), link: str(f.link), phone: str(f.phone),
    price: num(f.price), lat: f.lat === "" || f.lat == null ? null : num(f.lat), lng: f.lng === "" || f.lng == null ? null : num(f.lng),
  }));

  s.players = arr(s.players).filter(isObj).map((p: Raw): Player => {
    const out: Player = {
      ...p, id: str(p.id) || uid(), name: str(p.name), rating: clampRating(p.rating || 3), pos: (POS_OK.has(p.pos) ? p.pos : "") as Pos,
      phone: str(p.phone), active: p.active !== false, fixed: !!p.fixed,
    };
    const bank = arr(p.bank).map(str).map((x: string) => x.trim()).filter(Boolean);
    if (bank.length) out.bank = [...new Set(bank)];
    else delete out.bank;
    return out;
  });

  s.matches = arr(s.matches).filter(isObj).map((m: Raw): Match => {
    const att: Record<string, Att> = {};
    if (isObj(m.att)) for (const k in m.att) if (ATT_OK.has(m.att[k])) att[k] = m.att[k];
    const flags = (o: Raw) => {
      const r: Record<string, boolean> = {};
      if (isObj(o)) for (const k in o) if (o[k]) r[k] = true;
      return r;
    };
    const sides = (o: Raw) => {
      const r: Record<string, Side> = {};
      if (isObj(o)) for (const k in o) if (o[k] === "a" || o[k] === "b") r[k] = o[k];
      return r;
    };
    const counts = (o: Raw) => {
      const r: Record<string, number> = {};
      if (isObj(o)) for (const k in o) if (num(o[k]) > 0) r[k] = Math.round(num(o[k]));
      return r;
    };
    const teams = isObj(m.teams) ? m.teams : {};
    const strs = (o: Raw) => {
      const r: Record<string, string> = {};
      if (isObj(o)) for (const k in o) if (o[k] != null && typeof o[k] !== "object") r[k] = str(o[k]);
      return r;
    };
    const ids = (x: Raw) => arr(x).map(str).filter(Boolean);
    const stamps = (o: Raw) => {
      const r: Record<string, number> = {};
      if (isObj(o)) for (const k in o) if (num(o[k]) > 0) r[k] = num(o[k]);
      return r;
    };
    const kind = (KIND_OK.has(m.kind) ? m.kind : "football") as Kind;
    return {
      ...m,
      kind, title: str(m.title), cap: Math.max(0, Math.round(num(m.cap))), lockH: m.lockH == null ? 24 : Math.max(0, Math.round(num(m.lockH, 24))),
      id: str(m.id) || uid(), date: str(m.date), time: str(m.time) || "21:00", fieldId: str(m.fieldId),
      price: num(m.price), format: num(m.format) || st.format,
      status: STATUS_OK.has(m.status) ? m.status : "open",
      att, order: arr(m.order).map(str),
      guests: arr(m.guests).filter(isObj).map((g: Raw) => {
        const out = { ...g, id: str(g.id), name: str(g.name), rating: clampRating(g.rating || 3), pos: (POS_OK.has(g.pos) ? g.pos : "") as Pos };
        if (!out.host) delete out.host;
        return out;
      }),
      exempt: flags(m.exempt),
      teams: { a: arr(teams.a).map(str), b: arr(teams.b).map(str) },
      score: isObj(m.score) ? { a: num(m.score.a), b: num(m.score.b) } : null,
      locks: sides(m.locks),
      goals: counts(m.goals),
      mvp: str(m.mvp),
      noshow: flags(m.noshow),
      reserved: !!m.reserved,
      ...(isObj(m.bill) ? { bill: { payers: arr(m.bill.payers).map(str), share: num(m.bill.share) } } : {}),
      removed: strs(m.removed),
      checks: flags(m.checks),
      agree: strs(m.agree),
      note: str(m.note),
      cars: arr(m.cars).filter(isObj).map((c: Raw): Car => ({ id: str(c.id) || uid(), driver: str(c.driver), seats: Math.max(1, Math.round(num(c.seats, 5))), pax: ids(c.pax), fuel: num(c.fuel), toll: num(c.toll) })),
      games: arr(m.games).filter(isObj).map((g: Raw): Game => {
        const cfg = isObj(g.cfg) ? g.cfg : {};
        const out: Game = {
          id: str(g.id) || uid(), type: (GAME_OK.has(g.type) ? g.type : "result") as GameType, label: str(g.label), a: ids(g.a), b: ids(g.b),
          cfg: { to: Math.max(0, num(cfg.to)), last: Math.max(0, num(cfg.last, num(cfg.to))), bestOf: Math.max(1, Math.round(num(cfg.bestOf, 1))), by2: !!cfg.by2, serve: cfg.serve === "rally" || cfg.serve === "tt" ? cfg.serve : "" },
          pts: arr(g.pts).map(str).filter((p: string) => /^[ab]\d?$/.test(p) || /^s\d{1,2}-\d{1,2}$/.test(p)), first: g.first === "b" ? "b" : "a", done: !!g.done, at: str(g.at),
        };
        if (g.win === "a" || g.win === "b" || g.win === "d") out.win = g.win;
        if (typeof g.slot === "string" && /^\d+-\d+$/.test(g.slot)) out.slot = g.slot;
        return out;
      }),
      ...(isObj(m.draw) ? { draw: { game: str(m.draw.game), size: Math.max(1, Math.round(num(m.draw.size, 2))), pairs: !!m.draw.pairs, groups: arr(m.draw.groups).map(ids) } as Draw } : { draw: undefined }),
      ...(isObj(m.queue) ? { queue: { order: ids(m.queue.order), table: ids(m.queue.table), streak: Math.max(0, Math.round(num(m.queue.streak))) } as Queue } : { queue: undefined }),
      ...(isObj(m.clock) ? { clock: { start: num(m.clock.start), acc: Math.max(0, num(m.clock.acc)) } } : { clock: undefined }),
      injured: flags(m.injured),
      sheets: arr(m.sheets).filter(isObj).map((x: Raw): Sheet => ({
        id: str(x.id) || uid(), t: Math.max(0, Math.round(num(x.t))), key: str(x.key), game: str(x.game), low: !!x.low, start: num(x.start),
        seats: arr(x.seats).map(ids).filter((g: string[]) => g.length), rows: arr(x.rows).map((r: Raw) => arr(r).map((v) => num(v))), done: !!x.done,
        ...(x.gid ? { gid: str(x.gid) } : {}),
      })).filter((x: Sheet) => x.seats.length >= 2),
      ...(isObj(m.bracket) && Array.isArray(m.bracket.seeds) ? { bracket: normBracket(m.bracket) } : { bracket: undefined }),
      ...(isObj(m.plan) && Array.isArray(m.plan.rounds) ? { plan: normPlan(m.plan) } : { plan: undefined }),
      ...(isObj(m.corners) ? { corners: { a: Math.max(0, Math.round(num(m.corners.a))), b: Math.max(0, Math.round(num(m.corners.b))) } } : { corners: undefined }),
      log: arr(m.log).filter(isObj).map((x: Raw): LogEntry => {
        const out: LogEntry = { id: str(x.id) || uid(), at: num(x.at), pid: str(x.pid), ev: (LOG_OK.has(x.ev) ? x.ev : "clear") as LogEv };
        if (x.from === "in" || x.from === "wait") out.from = x.from;
        if (num(x.n) > 0) out.n = Math.round(num(x.n));
        if (num(x.said) > 0) out.said = num(x.said);
        if (x.name) out.name = str(x.name);
        return out;
      }).filter((x: LogEntry) => x.pid),
      sent: stamps(m.sent),
    };
  }).map((m: Match) => {
    // Boş isteğe bağlı alanları at (yedek temiz kalsın)
    if (!m.draw) delete m.draw;
    if (!m.queue) delete m.queue;
    if (!m.clock) delete m.clock;
    if (!m.bracket) delete m.bracket;
    if (!m.plan) delete m.plan;
    if (!m.corners) delete m.corners;
    return m;
  });
  s.payments = arr(s.payments).filter(isObj).map((p: Raw): Payment => {
    const out: Payment = { ...p, id: str(p.id) || uid(), pid: str(p.pid), amount: num(p.amount), at: str(p.at) };
    if (p.mid) out.mid = str(p.mid); else delete out.mid;
    if (p.cid) out.cid = str(p.cid); else delete out.cid;
    if (p.note) out.note = str(p.note); else delete out.note;
    return out;
  }).filter((p: Payment) => p.pid);
  s.charges = arr(s.charges).filter(isObj).map((c: Raw): ExtraCharge => {
    const out: ExtraCharge = { ...c, id: str(c.id) || uid(), pid: str(c.pid), amount: num(c.amount), at: str(c.at), note: str(c.note) };
    if (c.mid) out.mid = str(c.mid); else delete out.mid;
    if (c.rule) out.rule = str(c.rule); else delete out.rule;
    return out;
  }).filter((c: ExtraCharge) => c.pid && c.amount);
  s.discipline = arr(s.discipline).filter(isObj).map((r: Raw): Infraction => {
    const out: Infraction = { ...r, id: str(r.id) || uid(), pid: str(r.pid), at: str(r.at), type: str(r.type) || "other", rule: str(r.rule), sanction: (SANCTION_OK.has(r.sanction) ? r.sanction : "warn") as Sanction, note: str(r.note) };
    for (const k of ["mid", "target", "cid"] as const) {
      if (r[k]) out[k] = str(r[k]); else delete out[k];
    }
    if (KIND_OK.has(r.kind)) out.kind = r.kind; else delete out.kind;
    if (num(r.step) > 0) out.step = Math.min(3, Math.round(num(r.step))); else delete out.step;
    return out;
  }).filter((r: Infraction) => r.pid);
  s.expenses = arr(s.expenses).filter(isObj).map((e: Raw): Expense => ({
    ...e, id: str(e.id) || uid(), at: str(e.at), amount: num(e.amount), cat: ["ball", "bib", "water", "other"].includes(e.cat) ? e.cat : "other", note: str(e.note),
  }));
  s.pairRules = arr(s.pairRules).filter(isObj).map((r: Raw): PairRule => ({ ...r, id: str(r.id) || uid(), a: str(r.a), b: str(r.b), together: !!r.together })).filter((r: PairRule) => r.a && r.b && r.a !== r.b);
  s.skipped = arr(s.skipped).map(str);
  s.snooze = isObj(s.snooze) ? Object.fromEntries(Object.entries(s.snooze).filter(([k, v]) => k !== "__proto__" && /^(late|noshow):./.test(k) && /^\d{4}-\d{2}-\d{2}$/.test(str(v)))) : {};
  s.v = SCHEMA_VERSION;
  s.updatedAt = num(s.updatedAt);
  return s as State;
}

/**
 * Her türlü girdiyi güncel şemaya taşır. Geçersiz girdide boş durum döner
 * (eski uygulamayla aynı). Yedek içe aktarımı için parseBackup kullanılmalı.
 */
export function migrate(input: unknown): State {
  if (!isObj(input)) return defaults();
  let s: Raw = JSON.parse(JSON.stringify(input));
  let v = detectVersion(s);
  if (v > SCHEMA_VERSION) throw new BackupError("future");
  // v1→v2 dönüşümü eski uygulamada sürümden bağımsız çalışıyordu; aynı güvenceyi koruyoruz.
  if (v <= 2) s = legacyV1toV2(s);
  if (v < 2) v = 2;
  while (v < SCHEMA_VERSION) {
    s = STEPS[v](s);
    v++;
  }
  return normalize(s);
}

/** Yedek metnini doğrular ve taşır. Eski uygulamadaki kontrolün aynısı: players ve matches dizi olmalı. */
export function parseBackup(text: string): State {
  let obj: unknown;
  try {
    obj = JSON.parse(String(text).trim().replace(/^﻿/, ""));
  } catch {
    throw new BackupError("invalid");
  }
  if (!isObj(obj) || !Array.isArray(obj.players) || !Array.isArray(obj.matches)) throw new BackupError("invalid");
  return migrate(obj);
}
