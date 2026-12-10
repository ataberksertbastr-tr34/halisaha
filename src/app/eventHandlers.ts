/**
 * Etkinlik eylemleri: yeni etkinlik, hazırlık listesi, ön anlaşmalar, araç
 * paylaşımı, maç saati, raunt/set/masa sonuçları, kura ve sıra, disiplin,
 * duyurular. Halı saha eylemleri handlers.ts'te.
 */
import { t } from "../i18n";
import { commit, mutate, render, store, today, ui } from "./store";
import { go } from "./router";
import { registerActions } from "./actions";
import type { Game, Kind, Match, Sanction } from "../domain/types";
import { KINDS } from "../domain/types";
import { active, currentMatch, getMatch, getP } from "../domain/lineup";
import { makeEvent } from "../domain/schedule";
import { applyFixed, blockedFor } from "../domain/roster";
import { agreeValue, isFootball, kindOf, L, tennisSingles } from "../domain/kinds";
import { newCar, seatsLeft } from "../domain/cars";
import { addPoint, newGame, other, presetFor, replay, resultGame, scoreLine as scoreLineOf, setTennisSets, undoPoint, winnerOf, type Side } from "../domain/scoring";
import { drawTables, drawTeams, partners, pickSides, queueResult, startQueue, syncQueue, tableGame } from "../domain/draw";
import { addInfraction, decisionText, pendingDecisions, pendingText, removeInfraction, snoozePending, suggest, violation } from "../domain/discipline";
import { openShareSheet } from "../ui/views/templates";
import { newExtra, toggleExtraPaid } from "../domain/ledger";
import { billOf } from "../domain/money";
import { teamName } from "../domain/teamstyle";
import { BIB_COLORS } from "../domain/teamstyle";
import { openGamePicker, openNewEvent } from "../ui/views/newEvent";
import { findGame, openScoreboard, refreshScoreboard } from "../ui/views/scoreboard";
import { discDraft, guestHost, openDiscDialog, refreshDiscDialog } from "../ui/views/discipline";
import { annSet, annToggle, ruleChangeText } from "../ui/views/announce";
import { markRulesSeen, ruleNews, ruleNewsMessage } from "../ui/views/ruleNews";
import { closeModal } from "../ui/modal";
import { shareText } from "../ui/share";
import { sentIf } from "./handlers";
import { copyText } from "../ui/clipboard";
import { toast } from "../ui/toast";
import { elapsed } from "../ui/clock";
import { makeBracket, resolveBracket, champion, setPick } from "../domain/bracket";
import { cupSides, roundLabel } from "../ui/views/teams";
import { capacity, defaultRounds, makePlan, planGame, planGameCfg, planPlays, planWaits, roundOptions, roundStart, slotId } from "../domain/courtplan";
import { tennisCfgText } from "../ui/views/scoreboard";
import { leaders, newSheet, parseScore, sheetFor } from "../domain/sheet";
import { openSheet, refreshSheet, sheetTarget } from "../ui/views/sheet";
import { dayName } from "../domain/messages";
import { ddmm } from "../domain/dates";
import { eventTitle } from "../domain/kinds";

const cur = (): Match | null => currentMatch(store.s, ui.matchId, today());
const val = (sel: string) => (document.querySelector(sel) as HTMLInputElement | null)?.value ?? "";
const nameOf = (m: Match, id: string) => getP(store.s, m, id)?.name || "?";
const first = (m: Match, id: string) => nameOf(m, id).split(" ")[0];

/** Oyun tarafının adı: takımın tamamıysa takım adı, değilse ilk isimler. */
function sideName(m: Match, ids: string[]): string {
  const S = store.s;
  const same = (side: string[]) => ids.length > 0 && ids.length === side.length && ids.every((id) => side.includes(id));
  if (same(m.teams.a)) return teamName(S, "a");
  if (same(m.teams.b)) return teamName(S, "b");
  return ids.map((id) => first(m, id)).join(" & ");
}

/** Yeni oyun için taraf adayları: kura takımları ya da tek tek oyuncular. */
const pickGroups = (m: Match): string[][] => pickSides(store.s, m).groups;

function buzz(): void {
  try {
    navigator.vibrate?.(120);
  } catch {
    /* titreşim yok */
  }
}

/** Masa tenisinde sıradaki iki kişinin oyunu bitince kazanan kalır (Kural 20.7). */
function advanceQueue(m: Match, g: Game): void {
  if (!m.queue || g.a.length !== 1 || g.b.length !== 1) return;
  const q = syncQueue(m.queue, active(store.s, m));
  const [x, y] = q.table;
  const pair = new Set([g.a[0], g.b[0]]);
  if (!x || !y || !pair.has(x) || !pair.has(y)) return;
  const w = winnerOf(g);
  if (w !== "a" && w !== "b") return;
  m.queue = queueResult(q, w === "a" ? g.a[0] : g.b[0], Number(agreeValue(m, "queue")) || 0);
}

/** Disiplin kararı: önizleyip düzenlenebilir, sonra paylaşılır (gruba ya da kişiye). */
function openDecision(id: string): void {
  const text = decisionText(store.s, id);
  if (text) openShareSheet(t("decShare"), text);
}

let gpFirst: Side = "a";

/** Duyuru paylaşıldı ya da kopyalandı: kural kitabı değişiklikleriyse kart kalkar. */
function announced(k: string | undefined): void {
  if (k !== "ruleNews") return;
  markRulesSeen();
  toast(t("ruleNewsDone"));
  render();
}

registerActions({
  newEvent: () => openNewEvent(),
  createEvent: (ds) => {
    const k = ds.v as Kind;
    if (!KINDS.includes(k)) return;
    const S = store.s;
    const m = makeEvent(S, k, today());
    const blocked = k === "football" ? applyFixed(S, m, blockedFor(S, today())).blocked : [];
    S.matches.push(m);
    ui.matchId = m.id;
    ui.payId = m.id;
    // Yeni etkinlikte başlık, tarih ve mekân hemen düzenlensin
    ui.detailsOpen = k !== "football";
    closeModal(false, () => {
      go({ name: "match" });
      commit();
      window.scrollTo(0, 0);
      // Engelli sabit oyuncular yazılmadı (Kural 2.4, 9.1, 9.3); organizatör yine de elle ekleyebilir (12.1).
      if (blocked.length) toast(t("blockedSkipped", { n: blocked.map((id) => getP(S, m, id)?.name || "").join(", ") }), undefined, 8000);
    });
  },
  check: (ds) => {
    const m = getMatch(store.s, ds.id);
    if (!m || !ds.k) return;
    if (m.checks[ds.k]) delete m.checks[ds.k];
    else m.checks[ds.k] = true;
    commit();
  },
  clock: (ds) => {
    const m = cur();
    if (!m) return;
    const now = Date.now();
    if (ds.v === "start") m.clock = { start: now, acc: m.clock ? m.clock.acc : 0 };
    else if (ds.v === "pause" && m.clock) m.clock = { start: 0, acc: elapsed(m, now) };
    else if (ds.v === "reset") delete m.clock;
    commit();
  },
  round: (ds) => {
    const m = cur();
    if (!m) return;
    const side = ds.side === "b" ? "b" : "a";
    const sc = m.score ? { ...m.score } : { a: 0, b: 0 };
    sc[side] = Math.max(0, sc[side] + (Number(ds.d) || 0));
    m.score = sc.a || sc.b ? sc : null;
    if (Number(ds.d) > 0) buzz();
    commit();
  },
  newGame: (ds) => {
    const m = cur();
    if (!m) return;
    const S = store.s;
    let g: Game | null = null;
    if (ds.mode === "teams") {
      if (!m.teams.a.length || !m.teams.b.length) return toast(t("buildTeamsFirst"));
      g = newGame(m, "sets", m.teams.a, m.teams.b, t("gameN", { n: m.games.length + 1 }), today());
    } else if (ds.mode === "tavla") {
      const i = Number(ds.t);
      const grp = m.draw?.groups[i];
      if (!grp || grp.length !== 2) return;
      g = newGame(m, "tavla", [grp[0]], [grp[1]], t("tableN", { n: i + 1 }) + " · " + (tableGame("tavla")?.name || "Tavla"), today());
    } else if (ds.mode === "queue") {
      if (!m.queue) return;
      const q = syncQueue(m.queue, active(S, m));
      const [x, y] = q.table;
      if (!x || !y) return toast(t("queueNeedTwo"));
      g = newGame(m, "sets", [x], [y], first(m, x) + " – " + first(m, y), today());
    }
    if (!g) return;
    m.games.push(g);
    commit();
    openScoreboard(g.id);
  },
  newGamePick: () => {
    const m = cur();
    if (!m) return;
    if (pickGroups(m).length < 2) return toast(t("needPlayers"));
    gpFirst = "a";
    openGamePicker(m);
  },
  gpServe: (ds) => {
    gpFirst = ds.v === "b" ? "b" : "a";
    document.querySelectorAll<HTMLElement>('[data-a="gpServe"]').forEach((b) => {
      const on = b.dataset.v === gpFirst;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", String(on));
    });
  },
  createGame: () => {
    const m = cur();
    if (!m) return;
    const groups = pickGroups(m);
    const ia = Number(val("#gp-a")), ib = Number(val("#gp-b"));
    const a = groups[ia], b = groups[ib];
    if (!a || !b || ia === ib) return toast(t("ruleSame"));
    ui.pickA = ia;
    ui.pickB = ib;
    const tennis = m.kind === "tennis";
    const label = val("#gp-label").trim() || t(tennis ? "tnMatchN" : "gameN", { n: m.games.length + 1 });
    const g = newGame(m, tennis ? "tennis" : "sets", a, b, label, today(), gpFirst);
    m.games.push(g);
    commit();
    openScoreboard(g.id);
  },
  score: (ds) => {
    const f = findGame(ds.id!);
    if (!f) return;
    if (f.g.type === "result") return toast(t("winnerIs", { n: sideName(f.m, f.g.win === "b" ? f.g.b : f.g.a) }));
    openScoreboard(f.g.id);
  },
  pt: (ds) => {
    const f = findGame(ds.id!);
    if (!f) return;
    const { m, g } = f;
    const wasDone = replay(g).done;
    if (!addPoint(g, ds.side === "b" ? "b" : "a", Number(ds.n) || 1)) return;
    const st = replay(g);
    if (!wasDone && st.done) {
      advanceQueue(m, g);
      buzz();
      if (st.win === "a" || st.win === "b") toast(t("winnerIs", { n: sideName(m, st.win === "a" ? g.a : g.b) }));
    } else if (st.point || st.tn?.change) buzz();
    commit();
    refreshScoreboard(g.id);
  },
  ptUndo: (ds) => {
    const f = findGame(ds.id!);
    if (!f || !undoPoint(f.g)) return;
    commit();
    refreshScoreboard(f.g.id);
  },
  ptServe: (ds) => {
    const f = findGame(ds.id!);
    // Tenis: servis sırası skoru etkilemez, yanlış başlandıysa her an düzeltilebilir (Kural 22.5)
    if (!f || (f.g.pts.length && f.g.type !== "tennis")) return;
    f.g.first = other(f.g.first);
    commit();
    refreshScoreboard(f.g.id);
  },
  /** Tenis çiftleri: servisi eşi atsın (Kural 22.5, eşler oyunları sırayla servis atar). */
  tnPartner: (ds) => {
    const f = findGame(ds.id!);
    if (!f || f.g.type !== "tennis") return;
    const side = ds.side === "b" ? "b" : "a";
    if (f.g[side].length < 2) return;
    f.g[side] = [...f.g[side]].reverse();
    commit();
    refreshScoreboard(f.g.id);
  },
  /** Tenis: maç sonunda set skorları girilir (Kural 22.3–22.4). */
  tnSave: (ds) => {
    const f = findGame(ds.id!);
    if (!f || f.g.type !== "tennis") return;
    const { m, g } = f;
    const rows: [number, number][] = [];
    for (let i = 0; i < Math.max(1, g.cfg.bestOf); i++) {
      const a = val("#tn-a-" + i).trim(), b = val("#tn-b-" + i).trim();
      rows.push([Math.max(0, Math.round(Number(a) || 0)), Math.max(0, Math.round(Number(b) || 0))]);
    }
    const wasDone = replay(g).done;
    const err = setTennisSets(g, rows);
    if (err) return toast(t(err.err === "tiebreak" ? "tnErrTiebreak" : err.err === "extra" ? "tnErrExtra" : "tnErrSet", { n: err.n, g: g.cfg.to, h: g.cfg.to + 1, l: g.cfg.to - 1, tb: g.cfg.last }));
    const st = replay(g);
    if (!wasDone && st.done && (st.win === "a" || st.win === "b")) {
      buzz();
      toast(t("winnerIs", { n: sideName(m, st.win === "a" ? g.a : g.b) }));
    } else toast(t("saved"));
    commit();
    refreshScoreboard(g.id);
  },
  ptEnd: (ds) => {
    const f = findGame(ds.id!);
    if (!f) return;
    f.g.win = ds.w === "b" ? "b" : "a";
    f.g.done = true;
    advanceQueue(f.m, f.g);
    commit();
    refreshScoreboard(f.g.id);
  },
  delGame: (ds) => {
    const m = store.s.matches.find((x) => x.games.some((g) => g.id === ds.id));
    if (!m) return;
    mutate(t("gameDeleted"), () => {
      m.games = m.games.filter((g) => g.id !== ds.id);
    });
  },
  drawTeams: (ds) => {
    const m = cur();
    if (!m) return;
    const n = Math.max(1, Number(ds.n) || 2);
    mutate(m.draw ? t("drawDone") : null, () => {
      m.draw = drawTeams(store.s, m, n);
    });
  },
  drawGame: (ds) => {
    ui.drawGame = ds.v || "okey";
    render();
  },
  drawPairs: () => {
    ui.drawPairs = !ui.drawPairs;
    render();
  },
  drawTables: () => {
    const m = cur();
    if (!m) return;
    const g = tableGame(ui.drawGame);
    if (!g) return;
    mutate(m.draw ? t("drawDone") : null, () => {
      m.draw = drawTables(store.s, m, g.id, ui.drawPairs && !!g.pairs);
    });
  },
  tableWin: (ds) => {
    const m = cur();
    const d = m?.draw;
    if (!m || !d) return;
    const i = Number(ds.t);
    const grp = d.groups[i];
    if (!grp) return;
    const label = t("tableN", { n: i + 1 }) + " · " + (tableGame(d.game)?.name || d.game);
    let g: Game;
    if (d.pairs && grp.length === 4 && (ds.w === "0" || ds.w === "1")) {
      const [p1, p2] = partners(grp);
      g = resultGame(p1, p2, ds.w === "0" ? "a" : "b", label, today());
    } else {
      const id = ds.id!;
      if (!grp.includes(id)) return;
      g = resultGame([id], grp.filter((x) => x !== id), "a", label, today());
    }
    mutate(t("winnerIs", { n: sideName(m, g.win === "b" ? g.b : g.a) }), () => {
      m.games.push(g);
    });
  },
  queueStart: () => {
    const m = cur();
    if (!m) return;
    const ids = active(store.s, m);
    if (ids.length < 2) return toast(t("queueNeedTwo"));
    mutate(m.queue ? t("drawDone") : null, () => {
      m.queue = startQueue(ids);
    });
  },
  queueWin: (ds) => {
    const m = cur();
    if (!m || !m.queue) return;
    const q = syncQueue(m.queue, active(store.s, m));
    const [x, y] = q.table;
    const w = ds.id!;
    if (!x || !y || (w !== x && w !== y)) return;
    mutate(t("wonShort", { n: nameOf(m, w) }), () => {
      m.games.push(resultGame([x], [y], w === x ? "a" : "b", first(m, x) + " – " + first(m, y), today()));
      m.queue = queueResult(q, w, Number(agreeValue(m, "queue")) || 0);
    });
  },
  addCar: () => {
    const m = cur();
    if (!m) return;
    const d = val("#newCarDriver");
    if (!d) return;
    m.cars.forEach((c) => {
      c.pax = c.pax.filter((x) => x !== d);
    });
    m.cars.push(newCar(d));
    commit();
  },
  delCar: (ds) => {
    const m = cur();
    if (!m) return;
    mutate(t("carDeleted"), () => {
      m.cars = m.cars.filter((c) => c.id !== ds.id);
    });
  },
  carPax: (ds) => {
    const m = cur();
    if (!m) return;
    const c = m.cars.find((x) => x.id === ds.car);
    const id = ds.id!;
    if (!c) return;
    if (c.pax.includes(id)) c.pax = c.pax.filter((x) => x !== id);
    else {
      if (!seatsLeft(c)) return toast(t("carFull"));
      m.cars.forEach((x) => {
        x.pax = x.pax.filter((p) => p !== id);
      });
      c.pax.push(id);
    }
    commit();
  },
  addExtra: (ds) => {
    const S = store.s;
    const m = getMatch(S, ds.id);
    if (!m) return;
    const amount = Number(String(val("#xc-amount")).replace(",", "."));
    if (!(amount > 0)) return toast(t("amountBad"));
    const who = val("#xc-who");
    const note = val("#xc-note").trim() || t("extraCharge");
    const at = m.date <= today() ? m.date : today();
    let ids: string[];
    if (who === "__all") {
      const b = billOf(S, m).payers;
      ids = b.length ? b : active(S, m);
    } else ids = who ? [who] : [];
    if (!ids.length) return toast(t("needPlayers"));
    const per = Math.round((who === "__all" ? amount / ids.length : amount) * 100) / 100;
    mutate(t("extraAdded"), () => {
      ids.forEach((id) => S.charges.push(newExtra(id, per, at, note, m.id, "15.4")));
    });
  },
  extraPaid: (ds) => {
    const S = store.s;
    const x = S.charges.find((c) => c.id === ds.id);
    if (!x) return;
    mutate(null, () => {
      if (!toggleExtraPaid(S, x, today())) return false;
    });
  },
  delExtra: (ds) => {
    const S = store.s;
    mutate(t("extraDeleted"), () => {
      S.charges = S.charges.filter((c) => c.id !== ds.id);
      S.payments = S.payments.filter((p) => p.cid !== ds.id);
      S.discipline.forEach((r) => {
        if (r.cid === ds.id) delete r.cid;
      });
    });
  },
  discNew: (ds) => openDiscDialog(ds.id || "", ds.mid || ""),
  /* Karar bekleyenler: ihlal, son etkinlik ve gerekçe dolu kayıt penceresi (yaptırımı pencere önerir) */
  pendOpen: (ds) => {
    const x = pendingDecisions(store.s, today()).find((p) => p.key === ds.id);
    if (!x) return render();
    openDiscDialog(x.pid, x.mid || "", x.type, pendingText(x));
  },
  pendSkip: (ds) => {
    if (ds.id) mutate(t("pendSkipped"), () => snoozePending(store.s, ds.id!, today()));
  },
  discSave: () => {
    const S = store.s;
    const d = discDraft();
    d.amount = val("#disc-amount");
    d.note = val("#disc-note").trim();
    if (!d.pid) return;
    const m = getMatch(S, d.mid);
    const sug = suggest(S, d.pid, d.type, m);
    const sanction = (d.sanction || sug.sanction) as Sanction;
    const step = !d.sanction || d.sanction === sug.sanction ? sug.step : undefined;
    const amount = Number(String(d.amount).replace(",", "."));
    if (sanction === "damage" && !(amount > 0)) return toast(t("amountBad"));
    const at = m && m.date <= today() ? m.date : today();
    // Kural 1.8: misafirin ihlalinde getirene de "Getirdiği misafirin ihlali" kaydı (kademeli, 9.3)
    const host = d.host && d.type !== "guest" ? guestHost(m, d.pid) : null;
    const guestName = host ? getP(S, m, d.pid)?.name || "" : "";
    let rid = "";
    closeModal(false, () =>
      mutate(host ? t("discSavedHost", { n: host.name }) : t("discSaved"), () => {
        rid = addInfraction(S, { pid: d.pid, type: d.type, at, sanction, step, rule: sug.rule, mid: d.mid || undefined, target: d.target || undefined, amount: amount > 0 ? amount : undefined, note: d.note }, today()).id;
        if (host) {
          const hs = suggest(S, host.id, "guest", m);
          addInfraction(S, { pid: host.id, type: "guest", at, sanction: hs.sanction, step: hs.step, rule: hs.rule, mid: d.mid || undefined, note: guestName + ": " + L(violation(d.type)) }, today());
        }
      }, { extra: () => ({ label: t("decShare"), run: () => openDecision(rid) }) }),
    );
  },
  discHost: () => {
    const d = discDraft();
    d.host = !d.host;
    refreshDiscDialog();
  },
  discShare: (ds) => openDecision(ds.id!),
  discDel: (ds) => {
    mutate(t("discRemoved"), () => removeInfraction(store.s, ds.id!));
  },
  /* ---------- turnuva (Kural 20.1) ---------- */
  cupStart: () => {
    const m = cur();
    if (!m) return;
    const sides = cupSides(m);
    if (sides.length < 2) return toast(t("cupNeedDraw"));
    mutate(m.bracket ? t("drawDone") : t("cupMade"), () => {
      m.bracket = makeBracket(sides);
    });
  },
  cupPlay: (ds) => {
    const m = cur();
    if (!m || !m.bracket) return;
    const rounds = resolveBracket(m.bracket, m.games);
    const bm = rounds[Number(ds.r)]?.[Number(ds.i)];
    if (!bm || !bm.a || !bm.b) return;
    if (bm.gid) return openScoreboard(bm.gid);
    const label = roundLabel(rounds.length, bm.r) + (rounds.length - bm.r > 1 ? " " + (bm.i + 1) : "");
    const g = newGame(m, m.kind === "tennis" ? "tennis" : "sets", bm.a, bm.b, label, today());
    m.games.push(g);
    setPick(m.bracket, bm, { gid: g.id, win: null });
    commit();
    openScoreboard(g.id);
  },
  cupShare: () => {
    const m = cur();
    if (!m || !m.bracket) return;
    const rounds = resolveBracket(m.bracket, m.games);
    const nm = (ids: string[] | null) => (ids ? ids.map((id) => first(m, id)).join(" & ") : "?");
    const champ = champion(rounds);
    let txt = "🏆 " + t("cupShareHead", { e: eventTitle(m), d: dayName(m.date) + " " + ddmm(m.date) }) + "\n";
    if (champ) txt += "\n👑 " + t("cupChampion") + ": " + nm(champ) + "\n";
    for (let r = rounds.length - 1; r >= 0; r--) {
      const lines = rounds[r].filter((bm) => !bm.bye && (bm.a || bm.b)).map((bm) => {
        const g = bm.gid ? m.games.find((x) => x.id === bm.gid) : null;
        const sc = g ? " " + scoreLineOf(g) : "";
        return "• " + nm(bm.a) + " – " + nm(bm.b) + (bm.win ? sc + " ✓ " + nm(bm.win === "a" ? bm.a : bm.b) : "");
      });
      if (lines.length) txt += "\n" + roundLabel(rounds.length, r) + "\n" + lines.join("\n") + "\n";
    }
    shareText(txt.trim() + "\n\n(" + t("ruleN", { n: m.kind === "tennis" ? "22.2" : "20.1" }) + ")");
  },
  /** Takım kurasının sonucu (ayak tenisi 19.1, masa tenisi çiftleri 20.6, tenis çiftleri 22.2). */
  drawShare: () => {
    const m = cur();
    const d = m && m.draw && m.draw.game === "teams" ? m.draw : null;
    if (!m || !d) return;
    const rule = m.kind === "tabletennis" ? "20.6" : m.kind === "tennis" ? "22.2" : "19.1";
    let txt = kindOf(m).emoji + " " + eventTitle(m) + " · " + dayName(m.date) + " " + ddmm(m.date) + " – " + m.time + "\n🎲 " + t("teamDraw") + "\n\n";
    d.groups.forEach((g, i) => {
      txt += (g.length === d.size ? "• " + t("teamN", { n: i + 1 }) : "⏳ " + t("waitlist")) + ": " + g.map((id) => nameOf(m, id)).join(" & ") + "\n";
    });
    shareText(txt.trim() + "\n\n(" + t("ruleN", { n: rule }) + ")");
  },
  /* ---------- tenis kort sırası (Kural 22.1–22.2) ---------- */
  planMake: () => {
    const m = cur();
    if (!m) return;
    const S = store.s;
    const ids = active(S, m);
    const size = tennisSingles(m) ? 1 : 2;
    const courts = Number(agreeValue(m, "courts")) || 1;
    const opts = roundOptions(ids.length, courts, size, Number(agreeValue(m, "hours")) || 120);
    if (!opts.length) return toast(t("planNeed", { k: 2 * size }));
    const want = Number(val("#plan-r")) || defaultRounds(opts, ids.length > capacity(ids.length, courts, size).play);
    const o = opts.find((x) => x.rounds === want) || opts[0];
    mutate(m.plan ? t("drawDone") : t("planMade"), () => {
      m.plan = makePlan(ids, (id) => getP(S, m, id)?.rating || 3, courts, size, o.rounds, o.slot);
    });
  },
  planPlay: (ds) => {
    const m = cur();
    if (!m || !m.plan) return;
    const r = Number(ds.r), i = Number(ds.i);
    const x = m.plan.rounds[r]?.m[i];
    if (!x) return;
    const had = planGame(m, r, i);
    if (had) return openScoreboard(had.id);
    const g = newGame(m, "tennis", x.a, x.b, t("planGameLabel", { r: r + 1, c: i + 1 }), today());
    g.cfg = planGameCfg(m.plan, g.cfg);
    g.slot = slotId(r, i);
    m.games.push(g);
    commit();
    openScoreboard(g.id);
  },
  planShare: () => {
    const m = cur();
    if (!m || !m.plan || !m.plan.rounds.length) return;
    const p = m.plan;
    const nm = (ids: string[]) => ids.map((id) => first(m, id)).join(" & ");
    const vals = [...planPlays(p).values()];
    const mn = Math.min(...vals), mx = Math.max(...vals);
    let txt = "🎾 " + t("planShareHead", { e: eventTitle(m), d: dayName(m.date) + " " + ddmm(m.date) }) + "\n";
    txt += t("planMeta", { c: p.courts, r: p.rounds.length, s: p.slot }) + " · " + (mn === mx ? t("planEach", { n: mn }) : t("planEachUneven", { a: mn, b: mx })) + "\n";
    txt += (planWaits(p) ? t("planShortFmt") : t("planAgreedFmt", { f: tennisCfgText({ cfg: presetFor(m, "tennis") }) })) + "\n";
    p.rounds.forEach((r, ri) => {
      txt += "\n" + t("planRoundN", { n: ri + 1, t: roundStart(m, p, ri) }) + "\n";
      r.m.forEach((x, i) => {
        const g = planGame(m, ri, i);
        const w = g ? winnerOf(g) : null;
        txt += "• " + t("courtN", { n: i + 1 }) + ": " + nm(x.a) + " – " + nm(x.b) + (g && (w === "a" || w === "b") ? " " + scoreLineOf(g) + " ✓ " + nm(w === "a" ? x.a : x.b) : "") + "\n";
      });
      if (r.rest.length) txt += t("planRest", { n: r.rest.map((id) => first(m, id)).join(", ") }) + "\n";
    });
    void shareText(txt.trim() + "\n\n(" + t("ruleN", { n: "22.2" }) + ")").then((r) => sentIf(r, m.id, "plan"));
  },
  /* ---------- sakatlık (Kural 8.3, 15.6) ---------- */
  injured: (ds) => {
    const m = cur();
    if (!m || !ds.id) return;
    if (m.injured[ds.id]) delete m.injured[ds.id];
    else m.injured[ds.id] = true;
    commit();
  },
  /* ---------- üç korner bir penaltı (Kural 7.6) ---------- */
  corner: (ds) => {
    const m = cur();
    if (!m) return;
    const x: Side = ds.side === "b" ? "b" : "a";
    const c = m.corners ? { ...m.corners } : { a: 0, b: 0 };
    c[x]++;
    c[other(x)] = 0;
    if (c[x] >= 3) {
      c[x] = 0;
      try {
        navigator.vibrate?.([200, 100, 200]);
      } catch {
        /* titreşim yok */
      }
      toast(t("cornerPenalty", { t: teamName(store.s, x) }), undefined, 7000);
    }
    m.corners = c;
    commit();
  },
  cornerReset: () => {
    const m = cur();
    if (!m) return;
    delete m.corners;
    commit();
  },
  /* ---------- kıraathane puan cetveli (Kural 21.1–21.2) ---------- */
  sheetOpen: (ds) => {
    const m = cur();
    const d = m?.draw;
    if (!m || !d) return;
    const i = Number(ds.t);
    if (!sheetFor(m.sheets, d, i)) {
      const sh = newSheet(i, d);
      if (!sh) return;
      m.sheets.push(sh);
      commit(true);
    }
    openSheet(m.id, i);
  },
  sheetLow: (ds) => {
    const x = sheetTarget();
    if (!x || x.sh.rows.length) return;
    x.sh.low = ds.v === "1";
    commit();
    refreshSheet();
  },
  sheetAdd: () => {
    const x = sheetTarget();
    if (!x || x.sh.done) return;
    const raw = x.sh.seats.map((_, i) => val("#sh-in-" + i));
    if (raw.every((v) => !String(v).trim())) return toast(t("sheetEmpty"));
    x.sh.rows.push(raw.map(parseScore));
    commit();
    refreshSheet(true);
  },
  sheetDel: (ds) => {
    const x = sheetTarget();
    const i = Number(ds.i);
    if (!x || x.sh.done || !(i >= 0) || i >= x.sh.rows.length) return;
    x.sh.rows.splice(i, 1);
    commit();
    refreshSheet();
  },
  sheetFinish: () => {
    const x = sheetTarget();
    if (!x || x.sh.done || !x.sh.rows.length) return;
    const { m, sh } = x;
    const lead = leaders(sh);
    if (lead.length !== 1) return toast(t("sheetTie"));
    const w = lead[0];
    const label = t("tableN", { n: sh.t + 1 }) + " · " + (tableGame(sh.game)?.name || sh.game);
    const g = resultGame(sh.seats[w], sh.seats.filter((_, i) => i !== w).flat(), "a", label, today());
    m.games.push(g);
    sh.gid = g.id;
    sh.done = true;
    commit();
    refreshSheet();
    toast(t("winnerIs", { n: sh.seats[w].map((id) => first(m, id)).join(" & ") }));
  },
  sheetReopen: () => {
    const x = sheetTarget();
    if (!x) return;
    const { m, sh } = x;
    if (sh.gid) m.games = m.games.filter((g) => g.id !== sh.gid);
    delete sh.gid;
    sh.done = false;
    commit();
    refreshSheet();
  },
  annMove: (ds) => {
    annToggle(ds.v || "");
    render();
  },
  shareArea: async (ds) => {
    const ta = document.getElementById(ds.v || "") as HTMLTextAreaElement | null;
    if (!ta) return;
    const r = await shareText(ta.value);
    if (r === "shared" || r === "copied") announced(ds.k);
  },
  copyArea: async (ds) => {
    const ta = document.getElementById(ds.v || "") as HTMLTextAreaElement | null;
    if (ta && (await copyText(ta.value))) announced(ds.k);
  },
  // Kural kitabı değişiklikleri: tek mesajda duyur (Kural 12.2) ya da duyurmadan kapat
  ruleNewsShare: async () => {
    const c = ruleNews();
    if (!c) return;
    const r = await shareText(ruleNewsMessage(c));
    if (r === "shared" || r === "copied") announced("ruleNews");
  },
  ruleNewsSkip: () => {
    markRulesSeen();
    toast(t("ruleNewsSkipped"));
    render();
  },
});

/** Etkinlik alanları (data-f). İşlendiyse true. */
export function onEventField(el: HTMLInputElement | HTMLSelectElement): boolean {
  const f = el.dataset.f || "";
  const v = el.value;
  const S = store.s;
  if (f.startsWith("disc.")) {
    const d = discDraft();
    const k = f.slice(5) as "pid" | "type" | "mid" | "sanction" | "target";
    d.amount = val("#disc-amount");
    d.note = val("#disc-note");
    if (k === "sanction") d.sanction = v as Sanction;
    else {
      d[k] = v;
      if (k !== "target") d.sanction = "";
    }
    refreshDiscDialog();
    return true;
  }
  if (f.startsWith("ann.")) {
    const k = f.slice(4) as "cancel" | "rule" | "ruleText";
    annSet(k, v);
    if (k === "ruleText") {
      const ta = document.getElementById("ann-rule") as HTMLTextAreaElement | null;
      if (ta) ta.value = ruleChangeText();
    } else render();
    return true;
  }
  if (f.startsWith("team.")) {
    const [, side, k] = f.split(".");
    const key = side === "b" ? "teamB" : "teamA";
    const ts = S.settings[key];
    if (k === "name") ts.name = v.trim().slice(0, 24);
    else if (k === "color") ts.color = BIB_COLORS.some((b) => b.hex === v) ? v : "";
    commit();
    toast(t("saved"));
    return true;
  }
  if (f.startsWith("car.")) {
    const m = cur();
    const c = m?.cars.find((x) => x.id === el.dataset.id);
    if (!c) return true;
    const k = f.slice(4);
    const n = Math.max(0, Number(String(v).replace(",", ".")) || 0);
    if (k === "seats") {
      c.seats = Math.max(2, Math.min(9, Math.round(n) || 5));
      while (c.pax.length > c.seats - 1) c.pax.pop();
    } else if (k === "fuel") c.fuel = n;
    else if (k === "toll") c.toll = n;
    commit();
    return true;
  }
  const m = cur();
  if (!m) return false;
  if (f === "m.agree") {
    const k = el.dataset.k;
    if (!k) return true;
    if (v) m.agree[k] = v;
    else delete m.agree[k];
    ui.matchId = m.id;
    // Kural 20.1: turnuvada maçlar 5 oyunda 3
    const bo5 = k === "org" && v === "cup" && m.kind === "tabletennis" && m.agree.bo !== "5";
    if (bo5) m.agree.bo = "5";
    commit();
    if (bo5) toast(t("cupBo5"));
    return true;
  }
  if (f === "sheet.start") {
    const x = sheetTarget();
    if (!x || x.sh.rows.length) return true;
    x.sh.start = parseScore(v);
    commit();
    refreshSheet();
    return true;
  }
  if (f === "m.title") m.title = v.trim().slice(0, 60);
  else if (f === "m.cap") m.cap = Math.max(0, Math.round(Number(v) || 0));
  else if (f === "m.lockH") m.lockH = Math.max(0, Math.round(Number(v) || 0));
  else if (f === "m.note") m.note = v.trim().slice(0, 400);
  else return false;
  ui.matchId = m.id;
  commit();
  if (!isFootball(m) && f === "m.cap") toast(t("saved"));
  return true;
}
