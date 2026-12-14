import { describe, expect, it } from "vitest";
import { enterDir, HAPTIC_ACTIONS } from "../src/ui/motion";
import type { Route } from "../src/app/router";

const r = (name: Route["name"], arg?: string): Route => ({ name, arg });

describe("sayfa geçişinin yönü", () => {
  it("ilk çizimde ve aynı sayfa yeniden çizilirken animasyon yok", () => {
    expect(enterDir(null, r("match"))).toBe("");
    expect(enterDir(r("pay"), r("pay"))).toBe("");
    expect(enterDir(r("player", "p1"), r("player", "p1"))).toBe("");
  });

  it("sekmeler arası: sağdaki sekmeye sağdan, soldakine soldan", () => {
    expect(enterDir(r("match"), r("teams"))).toBe("fwd");
    expect(enterDir(r("match"), r("more"))).toBe("fwd");
    expect(enterDir(r("players"), r("pay"))).toBe("back");
    expect(enterDir(r("more"), r("match"))).toBe("back");
  });

  it("alt sayfaya giriş ileri, sekmeye dönüş geri, alt sayfalar arası solma", () => {
    expect(enterDir(r("more"), r("stats"))).toBe("fwd");
    expect(enterDir(r("players"), r("player", "p1"))).toBe("fwd");
    expect(enterDir(r("rules"), r("more"))).toBe("back");
    expect(enterDir(r("player", "p1"), r("match"))).toBe("back");
    expect(enterDir(r("player", "p1"), r("player", "p2"))).toBe("fade");
    expect(enterDir(r("rules"), r("rules", "9.3"))).toBe("fade");
    expect(enterDir(r("settings"), r("rules"))).toBe("fade");
  });
});

describe("titreşim", () => {
  it("yalnızca önemli işlemlerde: kura, skor, ödeme, maçı bitirme", () => {
    for (const a of ["gen", "drawTeams", "goal", "score", "paid", "takePayment", "finish"]) expect(HAPTIC_ACTIONS[a]).toBeTruthy();
    // Gezinme ve yazma titremez
    for (const a of ["tab", "nav", "back", "closeModal", "att", "flt"]) expect(HAPTIC_ACTIONS[a]).toBeUndefined();
  });
});
