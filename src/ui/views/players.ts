/** Oyuncular sekmesi: ekleme, toplu ekleme, düzenleme, aktif/pasif, silme. */
import { money, t } from "../../i18n";
import { store, today, ui } from "../../app/store";
import { esc, norm, pips, trSort } from "../../domain/text";
import { debtMap } from "../../domain/ledger";
import { computeStats } from "../../domain/stats";
import { reliability } from "../../domain/roster";
import { filterBar, posBadge, posOptions } from "../components";
import { statusMap } from "../../domain/discipline";
import { IC } from "../icons";

export function viewPlayers(): string {
  const S = store.s;
  // Seviye beş düğmeyle seçilir: hepsi aynı anda görünsün (açılır kutuda yalnızca seçili olan görünüyordu)
  let h = '<section class="section" aria-labelledby="h-add"><h2 id="h-add">' + esc(t("addPlayer")) + "</h2>" +
    '<input type="text" id="newName" placeholder="' + esc(t("name")) + '" aria-label="' + esc(t("name")) + '" autocomplete="off" enterkeyhint="done">' +
    '<label class="fld mt-s">' + esc(t("position")) + '<select id="newPos">' + posOptions("") + "</select></label>" +
    '<div class="lbl mt-s">' + esc(t("rating")) + ' <span class="muted small">' + esc(t("rateScale")) + "</span></div>" +
    '<div class="row nowrap add-rate"><div class="seg rate" role="group" aria-label="' + esc(t("rating")) + '">' +
    [1, 2, 3, 4, 5].map((v) => '<button type="button" data-a="newRate" data-v="' + v + '" class="' + (v === 3 ? "on" : "") + '" aria-pressed="' + (v === 3) + '">' + v + "</button>").join("") +
    '</div><input type="hidden" id="newRate" value="3"><button type="button" class="btn primary grow" data-a="addPlayer">' + esc(t("add")) + "</button></div>" +
    '<details class="mt"><summary>' + esc(t("bulkAdd")) + '</summary><p class="small muted">' + esc(t("bulkHint")) + '</p><textarea id="bulk" aria-label="' + esc(t("bulkAdd")) + '"></textarea><button type="button" class="btn mt-s" data-a="bulkAdd">' + esc(t("addAll")) + "</button></details></section>";
  if (!S.players.length) return h;
  const dm = debtMap(S, today()), stats = computeStats(S), rel = reliability(S), disc = statusMap(S);
  const list = S.players.slice().sort((a, b) => Number(a.active === false) - Number(b.active === false) || trSort(a, b));
  h += '<section class="section" aria-labelledby="h-roster"><h2 id="h-roster">' + esc(t("roster")) + " (" + S.players.filter((p) => p.active !== false).length + ")</h2>" + filterBar("roster", false) + '<ul class="plist" id="list-roster">';
  list.forEach((p) => {
    const s = stats[p.id] || { p: 0, w: 0, d: 0, l: 0 };
    let meta = t("gamesN", { n: s.p });
    if (s.w || s.d || s.l) meta += ", " + t("wdl", { w: s.w, d: s.d, l: s.l });
    if (dm[p.id]) meta += ", " + t("owes", { a: money(dm[p.id]) });
    const rl = rel[p.id];
    if (rl && (rl.late || rl.noshow)) meta += ", " + t("relTag", { n: rl.score });
    const open = ui.editId === p.id;
    h += '<li class="prow' + (p.active === false ? " passive" : "") + '" data-n="' + esc(norm(p.name)) + '" data-p="' + esc(p.pos || "") + '"><div class="pmain"><div class="pname"><button type="button" class="plink strong" data-a="nav" data-v="player" data-id="' + esc(p.id) + '">' + esc(p.name) + '</button><span class="meta"><span class="pips">' + pips(p.rating) + "</span>" + posBadge(p) +
      (p.active === false ? ' <span class="tag">' + esc(t("passiveTag")) + "</span>" : "") + (p.fixed ? ' <span class="tag fix">' + esc(t("fixedTag")) + "</span>" : "") + discTag(disc[p.id]) + " " + esc(meta) + "</span></div>" +
      '<button type="button" class="btn sm' + (open ? " primary" : "") + '" data-a="editP" data-id="' + esc(p.id) + '" aria-expanded="' + open + '">' + esc(open ? t("done") : t("edit")) + "</button></div>";
    if (open) {
      const r = p.rating || 3;
      h += '<div class="editor"><label class="fld">' + esc(t("name")) + '<input type="text" data-f="p.name" data-id="' + esc(p.id) + '" value="' + esc(p.name) + '"></label>' +
        '<div class="grid2"><label class="fld">' + esc(t("position")) + '<select data-f="p.pos" data-id="' + esc(p.id) + '">' + posOptions(p.pos || "") + "</select></label>" +
        '<label class="fld">' + esc(t("phone")) + '<input type="tel" data-f="p.phone" data-id="' + esc(p.id) + '" value="' + esc(p.phone || "") + '" placeholder="05xx xxx xx xx" autocomplete="off"></label></div>' +
        '<div><div class="lbl">' + esc(t("rating")) + '</div><div class="seg rate" role="group" aria-label="' + esc(t("rating")) + '">' +
        [1, 2, 3, 4, 5].map((v) => '<button type="button" data-a="rate" data-id="' + esc(p.id) + '" data-v="' + v + '" class="' + (r === v ? "on" : "") + '" aria-pressed="' + (r === v) + '">' + v + "</button>").join("") + "</div></div>" +
        '<div><button type="button" class="toggle' + (p.fixed ? " on" : "") + '" data-a="fixed" data-id="' + esc(p.id) + '" aria-pressed="' + p.fixed + '">' + esc(t("fixed")) + '</button><p class="small muted mt-s m0">' + esc(t("fixedHint")) + "</p></div>" +
        (rl && rl.commits ? '<p class="small muted m0">' + esc(t("relMeta", { s: rl.score, l: rl.late, x: rl.noshow })) + "</p>" : "") +
        '<div class="row"><button type="button" class="btn sm" data-a="discNew" data-id="' + esc(p.id) + '">' + IC.gavel + esc(t("discRecordShort")) + '</button><button type="button" class="btn sm" data-a="active" data-id="' + esc(p.id) + '">' + esc(p.active === false ? t("active") : t("passive")) + '</button><button type="button" class="btn sm danger" data-a="delPlayer" data-id="' + esc(p.id) + '">' + esc(t("del")) + "</button></div></div>";
    }
    h += "</li>";
  });
  return h + '</ul><p class="none-msg" id="none-roster" hidden>' + IC.search + esc(t("noResults")) + "</p></section>";
}

/** Disiplin durumu etiketi (Bölüm 9). */
function discTag(st: ReturnType<typeof statusMap>[string] | undefined): string {
  if (!st) return "";
  if (st.expelled) return ' <span class="tag ban">' + esc(t("block_expel")) + "</span>";
  if (st.banned) return ' <span class="tag ban">' + esc(t("block_ban")) + "</span>";
  if (st.kinds.length) return ' <span class="tag ban">' + esc(t("block_kind")) + "</span>";
  if (st.warnings) return ' <span class="tag wait">' + esc(t("warnN", { n: st.warnings })) + "</span>";
  return "";
}
