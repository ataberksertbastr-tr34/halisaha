/**
 * Canlı skor tabelası: iki büyük dokunma alanı (sayı için tarafa dokun),
 * servis göstergesi, set/oyun puanı uyarısı, geri al. Durum her dokunuşta
 * kaydedilir; uygulama kapansa da oyun kaldığı yerden sürer. Tenis için klasik
 * tabela (setler ve 15-30-40), servis tarafı ve taraf değiştirme uyarısı (Kural 22.3–22.7).
 */
import { t } from "../../i18n";
import { store } from "../../app/store";
import type { Game, Match } from "../../domain/types";
import { esc } from "../../domain/text";
import { getP } from "../../domain/lineup";
import { isMatchTiebreak, replay, scoreLine, tennisPointText, type GameState, type Side } from "../../domain/scoring";
import { teamColor, teamName, onColor } from "../../domain/teamstyle";
import { showModal, updateModal } from "../modal";
import { sheetHead } from "../sheets";
import { ruleChip } from "../components";
import { IC } from "../icons";

export function findGame(id: string): { m: Match; g: Game } | null {
  for (const m of store.s.matches) {
    const g = m.games.find((x) => x.id === id);
    if (g) return { m, g };
  }
  return null;
}

function sideLabel(m: Match, ids: string[]): string {
  const S = store.s;
  const same = (side: string[]) => ids.length && ids.length === side.length && ids.every((id) => side.includes(id));
  if (same(m.teams.a)) return teamName(S, "a");
  if (same(m.teams.b)) return teamName(S, "b");
  return ids.map((id) => (getP(S, m, id)?.name || "?").split(" ")[0]).join(" & ");
}

function sideColor(m: Match, ids: string[], fallback: Side): string {
  const S = store.s;
  const same = (side: string[]) => ids.length && ids.length === side.length && ids.every((id) => side.includes(id));
  if (same(m.teams.a)) return teamColor(S, "a");
  if (same(m.teams.b)) return teamColor(S, "b");
  return fallback === "a" ? "#C9A04B" : "#84191F";
}

function ruleOf(m: Match, g: Game): string {
  if (g.type === "tavla") return "21.4";
  if (m.kind === "volleyball") return "18.2";
  if (m.kind === "footvolley") return "19.5";
  if (m.kind === "tabletennis") return "20.3";
  if (m.kind === "tennis") return "22.3";
  return "";
}

/** Tenis maç formatı: "3 sette 2 · 6 oyunluk setler · 6-6'da tie-break" (Kural 22.3–22.4). */
export function tennisCfgText(g: Pick<Game, "cfg">): string {
  const c = g.cfg;
  const parts = [c.bestOf > 1 ? t("tnBestOf", { n: c.bestOf, w: Math.ceil(c.bestOf / 2) }) : t("tnOneSet"), t(c.to === 4 ? "tnGames4" : "tnGames", { g: c.to })];
  if (isMatchTiebreak(c, c.bestOf - 1)) parts.push(t("tnMatchTbCfg", { n: c.last }));
  return parts.join(" · ");
}

/** Set skorlarını elle girme tablosu (Kural 22.3–22.4): maç sonunda ya da düzeltmek için. */
function tennisGrid(g: Game, st: GameState, nameA: string, nameB: string): string {
  const n = Math.max(1, g.cfg.bestOf);
  const rows: [number, number][] = [...st.sets, ...(st.cur[0] || st.cur[1] ? [st.cur] : [])];
  let h = '<div class="tn-grid"><span></span><b class="tn-n" title="' + esc(nameA) + '">' + esc(nameA) + '</b><b class="tn-n" title="' + esc(nameB) + '">' + esc(nameB) + "</b>";
  for (let i = 0; i < n; i++) {
    const label = isMatchTiebreak(g.cfg, i) ? t("tnMatchTb") : t("setN", { n: i + 1 });
    const r = rows[i];
    const inp = (x: Side) => '<input type="number" class="tn-in" id="tn-' + x + "-" + i + '" inputmode="numeric" pattern="[0-9]*" min="0" max="99" value="' + (r ? r[x === "a" ? 0 : 1] : "") + '" aria-label="' + esc(label + " – " + (x === "a" ? nameA : nameB)) + '">';
    h += '<span class="tn-l">' + esc(label) + "</span>" + inp("a") + inp("b");
  }
  h += "</div>";
  h += '<p class="small muted tight">' + esc(t("tnEnterHint")) + "</p>";
  return h + '<button type="button" class="btn primary block mt-s" data-a="tnSave" data-id="' + esc(g.id) + '">' + IC.check + esc(t("tnSave")) + "</button>";
}

/** Klasik tenis tabelası: taraf başına bir satır, set başına bir sütun, en sağda süren oyunun sayısı. */
function tennisBoard(g: Game, st: GameState, nameA: string, nameB: string): string {
  const n = Math.max(1, g.cfg.bestOf);
  const tn = st.tn!;
  const pt = tennisPointText(tn, t("tnAdv"));
  const live = !st.done;
  let h = '<div class="tablewrap"><table class="tn-board"><thead><tr><th scope="col" class="tl"><span class="visually-hidden">' + esc(t("name")) + "</span></th>";
  for (let i = 0; i < n; i++) h += '<th scope="col">' + (isMatchTiebreak(g.cfg, i) ? "TB" : i + 1) + "</th>";
  if (live) h += '<th scope="col" class="tn-ptc">' + esc(t("tnPts")) + "</th>";
  h += "</tr></thead><tbody>";
  for (const x of ["a", "b"] as Side[]) {
    const k = x === "a" ? 0 : 1;
    const srv = live && st.server === x;
    h += "<tr" + (st.done && st.win === x ? ' class="w"' : "") + '><th scope="row" class="tl"><span class="tn-who">' + (srv ? '<i class="tn-ball" title="' + esc(t("serving")) + '"></i>' : "") + esc(x === "a" ? nameA : nameB) + "</span></th>";
    for (let i = 0; i < n; i++) {
      const done = st.sets[i];
      const isCur = live && i === st.sets.length;
      // Süren set: oyun sayısı (maç tie-break'inde sayılar en sağda); elle bitirilen maçta yarım set
      const half = st.done && i === st.sets.length && (st.cur[0] || st.cur[1]);
      const v = done ? done[k] : isCur ? (tn.tb === "match" ? "" : st.cur[k]) : half ? st.cur[k] : "";
      const sw = done && done[k] > done[1 - k];
      h += '<td class="' + (isCur ? "cur" : "") + (sw ? " sw" : "") + '">' + v + "</td>";
    }
    if (live) h += '<td class="tn-ptc"><b>' + esc(pt[k]) + "</b></td>";
    h += "</tr>";
  }
  return h + "</tbody></table></div>";
}

/**
 * Tenis maçı (Kural 22.3–22.7): sayıyı kazanan tarafa dokunulur; oyun, set, tie-break,
 * servis sırası ve taraf değiştirme kendiliğinden izlenir. Set skorları maç sonunda
 * elle de girilebilir; süre biterse kazanan elle seçilir.
 */
function tennisBody(m: Match, g: Game): string {
  const st = replay(g);
  const tn = st.tn!;
  const nameA = sideLabel(m, g.a), nameB = sideLabel(m, g.b);
  const nameOf = (x: Side) => (x === "a" ? nameA : nameB);
  let h = '<div data-sb="' + esc(g.id) + '">' + sheetHead(g.label || t("scoreboard"));
  h += '<p class="small muted tight">' + esc(tennisCfgText(g)) + " " + ruleChip("22.3") + "</p>";
  if (st.done && (st.win === "a" || st.win === "b")) {
    h += '<div class="champ"><span class="champ-ic">' + IC.trophy + '</span><div class="minw0"><span class="champ-k">' + esc(t("winner")) + (scoreLine(g) ? " · " + esc(scoreLine(g)) : "") + '</span><b class="champ-n">' + esc(nameOf(st.win)) + "</b></div></div>";
  }
  h += tennisBoard(g, st, nameA, nameB);
  if (!st.done) {
    // Uyarılar: taraf değiştir, maç/set/break sayısı, avantaj, beraberlik, tie-break
    if (tn.change) h += '<p class="sb-alert tn-change">' + IC.swap + esc(t("tnChangeEnds")) + " " + ruleChip(tn.tb ? "22.4" : "22.7") + "</p>";
    const [pa, pb] = tn.pts;
    const status = tn.mp ? t("matchPoint", { n: nameOf(tn.mp) }) : tn.sp ? t("setPoint", { n: nameOf(tn.sp) }) : tn.bp ? t("tnBreakPoint", { n: nameOf(tn.bp) }) :
      !tn.tb && pa >= 3 && pb >= 3 ? (pa === pb ? t("tnDeuce") : t("tnAdvFor", { n: nameOf(pa > pb ? "a" : "b") })) : "";
    if (status) h += '<p class="sb-alert' + (tn.mp || tn.sp || tn.bp ? "" : " calm") + '">' + esc(status) + "</p>";
    if (tn.tb) h += '<p class="tn-tb">' + esc(t(tn.tb === "match" ? "tnMatchTbLive" : "tnTiebreak", { to: tn.tb === "match" ? g.cfg.last : 7 })) + " " + ruleChip("22.4") + "</p>";
    const pt = tennisPointText(tn, t("tnAdv"));
    const doubles = (ids: string[]) => ids.length > 1;
    const panel = (x: Side) => {
      const ids = x === "a" ? g.a : g.b;
      const col = sideColor(m, ids, x);
      const serving = st.server === x;
      const who = serving && doubles(ids) ? (getP(store.s, m, tn.serverId)?.name || "?").split(" ")[0] : t("serving");
      return '<button type="button" class="sb-side tn-side ' + x + '" data-a="pt" data-id="' + esc(g.id) + '" data-side="' + x + '" style="--sc:' + col + ";--on:" + onColor(col) + '" aria-label="' + esc(t("pointFor", { n: nameOf(x) })) + '">' +
        '<span class="sb-name">' + esc(nameOf(x)) + "</span>" +
        '<span class="sb-big" aria-live="polite">' + esc(pt[x === "a" ? 0 : 1]) + "</span>" +
        '<span class="tn-srv">' + (serving ? '<i class="tn-ball"></i>' + esc(who + " · " + t(tn.court === "r" ? "tnRight" : "tnLeft")) : "&nbsp;") + "</span></button>";
    };
    h += '<div class="sb">' + panel("a") + panel("b") + "</div>";
    h += '<p class="small muted center m0 mt-s">' + esc(t("tnLiveHint")) + "</p>";
    const srvIds = st.server === "a" ? g.a : g.b;
    const mate = srvIds.find((id) => id !== tn.serverId);
    h += '<div class="row nowrap mt"><button type="button" class="btn grow" data-a="ptUndo" data-id="' + esc(g.id) + '"' + (g.pts.length || g.win ? "" : " disabled") + ">" + IC.undo + esc(t("undo")) + "</button>" +
      '<button type="button" class="btn grow" data-a="ptServe" data-id="' + esc(g.id) + '">' + IC.swap + esc(t("swapServe")) + "</button></div>";
    if (doubles(srvIds) && mate) h += '<button type="button" class="btn sm block mt-s" data-a="tnPartner" data-id="' + esc(g.id) + '" data-side="' + st.server + '">' + esc(t("tnPartnerServes", { n: (getP(store.s, m, mate)?.name || "?").split(" ")[0] })) + "</button>";
  } else {
    h += '<div class="row nowrap mt"><button type="button" class="btn grow" data-a="ptUndo" data-id="' + esc(g.id) + '"' + (g.pts.length || g.win ? "" : " disabled") + ">" + IC.undo + esc(t("undo")) + "</button>" +
      '<button type="button" class="btn primary grow" data-a="closeModal">' + IC.check + esc(t("done")) + "</button></div>";
  }
  h += '<details class="mt"' + (g.pts.length && g.pts.every((x) => x[0] === "s") && !st.done ? " open" : "") + '><summary class="small">' + esc(t("tnEnterSets")) + "</summary>" + tennisGrid(g, st, nameA, nameB) + "</details>";
  if (!st.done) h += '<details class="mt-s"><summary class="small">' + esc(t("tnEndManually")) + '</summary><div class="row mt-s"><button type="button" class="btn sm" data-a="ptEnd" data-id="' + esc(g.id) + '" data-w="a">' + esc(t("winnerIs", { n: nameA })) + '</button><button type="button" class="btn sm" data-a="ptEnd" data-id="' + esc(g.id) + '" data-w="b">' + esc(t("winnerIs", { n: nameB })) + "</button></div></details>";
  return h + "</div>";
}

function body(id: string): string {
  const f = findGame(id);
  if (!f) return sheetHead(t("scoreboard")) + '<p class="muted">' + esc(t("notFound")) + "</p>";
  const { m, g } = f;
  if (g.type === "tennis") return tennisBody(m, g);
  const st = replay(g);
  const panel = (x: Side) => {
    const ids = x === "a" ? g.a : g.b;
    const col = sideColor(m, ids, x);
    const won = st.setsWon[x === "a" ? 0 : 1];
    const pts = st.cur[x === "a" ? 0 : 1];
    const serving = st.server === x;
    const isWin = st.done && st.win === x;
    const big = g.type === "sets" ? pts : st.sets.length ? st.sets[0][x === "a" ? 0 : 1] : pts;
    return '<button type="button" class="sb-side ' + x + (isWin ? " win" : "") + '" data-a="pt" data-id="' + esc(g.id) + '" data-side="' + x + '"' + (st.done ? " disabled" : "") +
      ' style="--sc:' + col + ";--on:" + onColor(col) + '" aria-label="' + esc(t("pointFor", { n: sideLabel(m, ids) })) + '">' +
      '<span class="sb-name">' + esc(sideLabel(m, ids)) + (serving ? '<span class="sb-serve" title="' + esc(t("serving")) + '">●</span>' : "") + "</span>" +
      '<span class="sb-big" aria-live="polite">' + big + "</span>" +
      (g.type === "sets" && g.cfg.bestOf > 1 ? '<span class="sb-sets">' + esc(t("setsWonN", { n: won })) + "</span>" : "") +
      (isWin ? '<span class="sb-win">' + IC.trophy + esc(t("winner")) + "</span>" : "") + "</button>";
  };
  let h = '<div data-sb="' + esc(g.id) + '">' + sheetHead(g.label || t("scoreboard"));
  const rule = ruleOf(m, g);
  const cfgTxt = g.type === "sets" ? t("cfgSets", { to: g.cfg.to, last: g.cfg.last, bo: g.cfg.bestOf }) : g.type === "tavla" ? t("cfgTavla", { to: g.cfg.to }) : "";
  h += '<p class="small muted tight">' + esc(cfgTxt) + " " + ruleChip(rule) + "</p>";
  if (!st.done && st.point) h += '<p class="sb-alert">' + esc(t(g.type === "sets" && st.setsWon[st.point === "a" ? 0 : 1] + 1 >= Math.ceil(g.cfg.bestOf / 2) ? "matchPoint" : g.type === "sets" ? "setPoint" : "gamePoint", { n: sideLabel(m, st.point === "a" ? g.a : g.b) })) + "</p>";
  h += '<div class="sb">' + panel("a") + panel("b") + "</div>";
  if (g.type === "tavla" && !st.done) {
    h += '<div class="row nowrap mt-s"><button type="button" class="btn sm grow" data-a="pt" data-id="' + esc(g.id) + '" data-side="a" data-n="2">' + esc(t("marsFor", { n: sideLabel(m, g.a) })) + '</button><button type="button" class="btn sm grow" data-a="pt" data-id="' + esc(g.id) + '" data-side="b" data-n="2">' + esc(t("marsFor", { n: sideLabel(m, g.b) })) + "</button></div>";
  }
  if (g.type === "sets" && (st.sets.length || st.cur[0] || st.cur[1])) {
    h += '<div class="sb-hist">' + st.sets.map((x, i) => '<span class="sb-set"><small>' + esc(t("setN", { n: i + 1 })) + "</small>" + x[0] + "–" + x[1] + "</span>").join("") +
      (!st.done ? '<span class="sb-set cur"><small>' + esc(t("setN", { n: st.sets.length + 1 })) + "</small>" + st.cur[0] + "–" + st.cur[1] + "</span>" : "") + "</div>";
  }
  h += '<div class="row nowrap mt"><button type="button" class="btn grow" data-a="ptUndo" data-id="' + esc(g.id) + '"' + (g.pts.length || g.win ? "" : " disabled") + ">" + IC.undo + esc(t("undo")) + "</button>" +
    (st.done ? '<button type="button" class="btn primary grow" data-a="closeModal">' + IC.check + esc(t("done")) + "</button>" : '<button type="button" class="btn grow" data-a="ptServe" data-id="' + esc(g.id) + '"' + (g.pts.length || !g.cfg.serve ? " disabled" : "") + ">" + esc(t("swapServe")) + "</button>") + "</div>";
  if (!st.done) h += '<details class="mt"><summary class="small">' + esc(t("endManually")) + '</summary><div class="row mt-s"><button type="button" class="btn sm" data-a="ptEnd" data-id="' + esc(g.id) + '" data-w="a">' + esc(t("winnerIs", { n: sideLabel(m, g.a) })) + '</button><button type="button" class="btn sm" data-a="ptEnd" data-id="' + esc(g.id) + '" data-w="b">' + esc(t("winnerIs", { n: sideLabel(m, g.b) })) + "</button></div></details>";
  return h + "</div>";
}

export function openScoreboard(id: string): void {
  showModal(body(id), "sheet-title", "score");
}

export function refreshScoreboard(id: string): void {
  updateModal(body(id));
}
