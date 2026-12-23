import { defineConfig } from "vitest/config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { swPlugin } from "./scripts/vite-plugin-sw.ts";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };
const sha = (process.env.GITHUB_SHA || "").slice(0, 7) || "yerel";

export default defineConfig({
  // Göreli taban yol: GitHub Pages'te /halisaha/ altında da, özel alan adında da çalışır.
  base: "./",
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version + " · " + sha),
  },
  build: {
    target: "es2020",
    outDir: "dist",
    assetsInlineLimit: 0,
    sourcemap: false,
    rolldownOptions: {
      // Uygulama ve oyuncuların açtığı salt okunur durum sayfası (durum.html#<kimlik>)
      input: { main: fileURLToPath(new URL("./index.html", import.meta.url)), durum: fileURLToPath(new URL("./durum.html", import.meta.url)) },
    },
  },
  plugins: [swPlugin()],
  test: {
    include: ["tests/**/*.test.ts"],
    // Emülatör testleri ayrı çalışır (npm run test:emu, Firebase emülatörleri açıkken).
    exclude: ["tests/emulator/**", "node_modules/**"],
    environment: "node",
  },
});
