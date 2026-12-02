/**
 * Haftalık iş listesi (Etkinlik sekmesinin başında): şimdi yapılacak ilk iş tek dokunuşluk
 * düğmesiyle görünür; "Tümü" ile sıradaki etkinliğin bütün adımları ve önceki etkinliklerden
 * kalan işler açılır. Altında "Karar bekleyenler": eşiği geçen tekrarlanan ihlaller (Kural 1.6,
 * 2.4, 9.3); kaydı açmak ya da bir ay geçmek organizatörün kararı (Kural 12.1).
 */
import { t } from "../../i18n";
import { isOpen, store, today } from "../../app/store";
import type { Match } from "../../domain/types";
import { esc } from "../../domain/text";
import { todoOf, type Step } from "../../domain/todo";
import { pendingDecisions, pendingRules, pendingText, type Pending } from "../../domain/discipline";
import { ruleChip } from "../components";
import { IC } from "../icons";

function row(x: Step, primary: boolean): string {
  const ic = x.state === "done" ? IC.check : x.state === "warn" ? IC.alert : x.state === "later" ? IC.timer : '<i class="todo-dot"></i>';
  const a = x.act;
  const btn = a
    ? '<button type="button" class="btn sm' + (primary ? " primary" : "") + '" data-a="' + a.a + '" data-id="' + esc(x.mid) + '"' + (a.k ? ' data-k="' + a.k + '"' : "") + (a.v ? ' data-v="' + a.v + '"' : "") +
      ' aria-label="' + esc(x.title + ": " + a.label) + '">' + esc(a.label) + "</button>"
    : "";
  return '<li class="todo-row st-' + x.state + '" data-step="' + x.key + (x.past ? "-past" : "") + '"><span class="todo-ic" aria-hidden="true">' + ic + '</span><div class="pname"><strong>' + esc(x.title) + '</strong><span class="meta">' + esc(x.text) + "</span></div>" + btn + "</li>";
}

/** Karar bekleyen satırı: kim, gerekçe ve kural; "Kaydı aç" ve "Geç". */
function pendRow(x: Pending): string {
  const name = store.s.players.find((p) => p.id === x.pid)?.name || "?";
  return '<li class="todo-row pend-row" data-pend="' + esc(x.key) + '"><span class="todo-ic" aria-hidden="true">' + IC.gavel + '</span><div class="pname">' +
    '<button type="button" class="plink strong" data-a="nav" data-v="player" data-id="' + esc(x.pid) + '">' + esc(name) + "</button>" +
    '<span class="pend-why">' + esc(pendingText(x)) + " " + pendingRules(x).map(ruleChip).join(" ") + "</span>" +
    '<span class="pend-acts"><button type="button" class="btn sm" data-a="pendOpen" data-id="' + esc(x.key) + '" aria-label="' + esc(name + ": " + t("pendRecord")) + '">' + IC.gavel + esc(t("pendRecord")) + "</button>" +
    '<button type="button" class="btn sm ghost" data-a="pendSkip" data-id="' + esc(x.key) + '" aria-label="' + esc(t("pendSkipLabel", { n: name })) + '">' + esc(t("pendSkip")) + "</button></span></div></li>";
}

/** "Karar bekleyenler" listesi (yoksa boş). */
function pendBlock(list: Pending[], alone: boolean): string {
  if (!list.length) return "";
  const head = alone ? '<div class="todo-head"><h2 id="h-pend">' + esc(t("pendTitle")) + "</h2></div>" : '<h3 class="pend-head" id="h-pend">' + esc(t("pendTitle")) + "</h3>";
  return head + '<ul class="todolist" aria-labelledby="h-pend">' + list.map(pendRow).join("") + "</ul>";
}

export function todoBlock(m: Match | null): string {
  const td = todoOf(store.s, m, new Date(), today());
  const pend = pendingDecisions(store.s, today());
  if (!td.steps.length) return pend.length ? '<section class="section todobox" aria-labelledby="h-pend">' + pendBlock(pend, true) + "</section>" : "";
  const open = isOpen("todo", false);
  const count = td.total ? td.done + "/" + td.total : "";
  let h = '<section class="section todobox" aria-labelledby="h-todo"><div class="todo-head"><h2 id="h-todo">' + esc(t("todoTitle")) + "</h2>" +
    '<button type="button" class="btn xs ghost todo-all" data-a="todoToggle" aria-expanded="' + open + '" aria-controls="todo-list">' + esc((count ? count + " · " : "") + (open ? t("todoLess") : t("todoAll"))) + "</button></div>";
  h += '<ul class="todolist" id="todo-list">';
  if (open) h += td.steps.map((x) => row(x, x === td.next)).join("");
  else if (td.next) h += row(td.next, true);
  else h += '<li class="todo-row st-done"><span class="todo-ic" aria-hidden="true">' + IC.check + '</span><div class="pname"><strong>' + esc(t("todoNone")) + "</strong></div></li>";
  return h + "</ul>" + pendBlock(pend, false) + "</section>";
}
