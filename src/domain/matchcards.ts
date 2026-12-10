/**
 * Takım görseli ve maç afişi içerikleri. Yalnızca WhatsApp grubunda zaten paylaşılan bilgiler:
 * tarih, saat, saha, takım adı ve rengi, oyuncu adları (kaleci ve misafir işaretli). Seviye,
 * telefon, IBAN, borç ve disiplin yazılmaz. Çizimler src/ui/teamImage.ts ve posterImage.ts'te.
 */
import { t } from "../i18n";
import type { Match, Side, State } from "./types";
import { getP } from "./lineup";
import { planGame, planPlays, planWaits, roundStart } from "./courtplan";
import { replay, scoreLine } from "./scoring";
import { fieldOf } from "./fields";
import { eventTitle, isFootball, kindOf, L } from "./kinds";
import { dayName } from "./messages";
import { cardNames, longDate, type CardName } from "./squadcard";
import { teamColor, teamName } from "./teamstyle";

export interface TeamSide {
  name: string;
  color: string;
  players: CardName[];
}

export interface TeamCard {
  kicker: string;
  title: string;
  day: string;
  date: string;
  time: string;
  venue: string;
  a: TeamSide;
  b: TeamSide;
  /** İki takımda da oyuncu var mı (görsel ancak o zaman anlamlı) */
  ready: boolean;
  foot: string;
  file: string;
}

function kickerOf(s: State, m: Match): string {
  return isFootball(m) ? L(kindOf(m).name) + " · " + (m.format || s.settings.format) + "+1" : eventTitle(m);
}

export function teamCard(s: State, m: Match): TeamCard {
  const fb = isFootball(m);
  const f = fieldOf(s, m);
  const side = (k: Side): TeamSide => ({ name: teamName(s, k), color: teamColor(s, k), players: cardNames(s, m, m.teams[k], fb) });
  const a = side("a"), b = side("b");
  return {
    kicker: kickerOf(s, m),
    title: t("imgTeams"),
    day: dayName(m.date),
    date: longDate(m.date),
    time: m.time,
    venue: f ? f.name : "",
    a,
    b,
    ready: a.players.length > 0 && b.players.length > 0,
    foot: t("imgTeamsFoot"),
    file: t("imgTeamsFile") + "-" + m.date + ".png",
  };
}

export interface PosterCard {
  /** Slogan: iki satır ve vurgulu son satır */
  lines: [string, string];
  hit: string;
  day: string;
  date: string;
  time: string;
  venue: string;
  file: string;
}

/** Maç afişi (halı saha): logo, gece ışıklı saha, slogan; tarih ve saat maçtan gelir. */
export function posterCard(s: State, m: Match): PosterCard {
  const f = fieldOf(s, m);
  return {
    lines: [t("posterL1"), t("posterL2")],
    hit: t("posterHit"),
    day: dayName(m.date),
    date: longDate(m.date),
    time: m.time,
    venue: f ? f.name : "",
    file: t("posterFile") + "-" + m.date + ".png",
  };
}

const cap1 = (x: string): string => x.charAt(0).toLocaleUpperCase("tr") + x.slice(1);

export interface PlanMatch {
  /** Kort adı ("2. kort"); tek kortta boş */
  court: string;
  a: string;
  b: string;
  /** Bitmiş maçın skoru ve kazananı */
  score: string;
  win: Side | null;
}

export interface PlanRound {
  head: string;
  time: string;
  matches: PlanMatch[];
  /** Bekleyenler ("Bekler: Ece") ya da boş */
  rest: string;
}

export interface PlanCard {
  kicker: string;
  title: string;
  day: string;
  date: string;
  time: string;
  venue: string;
  rounds: PlanRound[];
  foot: string;
  file: string;
}

/**
 * Tenis kort sırası görseli (Kural 22.2): turlar, saatleri, kortlar, eşleşmeler, bekleyenler ve
 * bitmiş maçların skorları. İsimler kısa (ilk ad); seviye, telefon, borç yazılmaz.
 */
export function planCard(s: State, m: Match): PlanCard | null {
  const p = m.plan && m.plan.rounds.length ? m.plan : null;
  if (!p) return null;
  const f = fieldOf(s, m);
  const first = (id: string) => (getP(s, m, id)?.name || "?").split(" ")[0];
  const side = (ids: string[]) => ids.map(first).join(" & ");
  const vals = [...planPlays(p).values()];
  const mn = Math.min(...vals), mx = Math.max(...vals);
  const rounds = p.rounds.map((r, ri): PlanRound => ({
    head: t("roundN", { n: ri + 1 }),
    time: roundStart(m, p, ri),
    matches: r.m.map((x, i) => {
      const g = planGame(m, ri, i);
      const st = g ? replay(g) : null;
      const win = st && st.done && (st.win === "a" || st.win === "b") ? st.win : null;
      return { court: p.courts > 1 ? t("courtN", { n: i + 1 }) : "", a: side(x.a), b: side(x.b), score: win && g ? scoreLine(g) : "", win };
    }),
    rest: r.rest.length ? t("planRest", { n: r.rest.map(first).join(", ") }) : "",
  }));
  return {
    kicker: eventTitle(m) + " · " + t("planMeta", { c: p.courts, r: p.rounds.length, s: p.slot }),
    title: t("planTitle"),
    day: dayName(m.date),
    date: longDate(m.date),
    time: m.time,
    venue: f ? f.name : "",
    rounds,
    foot: cap1([mn === mx ? t("planEach", { n: mn }) : t("planEachUneven", { a: mn, b: mx }), planWaits(p) ? t("imgPlanShort") : "", t("ruleN", { n: "22.2" })].filter(Boolean).join(" · ")),
    file: t("imgPlanFile") + "-" + m.date + ".png",
  };
}
