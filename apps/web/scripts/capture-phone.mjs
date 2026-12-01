/**
 * Automated screenshot & verification runner for /dev/phone-match using Playwright.
 * Captures the exact 1092x755 viewport of the WebGL render for quantitative comparison.
 *
 * Usage:
 *   node apps/web/scripts/capture-phone.mjs --out <path.png> [--url <url>] [--width 1092] [--height 755]
 *   node apps/web/scripts/capture-phone.mjs --export-glb <out.glb>
 */

import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const args = process.argv.slice(2);
function getArg(flag, fallback) {
  const idx = args.indexOf(flag);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
}

const url = getArg("--url", "http://localhost:3001/dev/phone-match?mode=render");
const outPath = getArg("--out", "apps/web/.tmp-phone-render.png");
const width = Number(getArg("--width", "1092"));
const height = Number(getArg("--height", "755"));
const exportGlbPath = getArg("--export-glb", "");
const measureFps = args.includes("--fps");

const browser = await chromium.launch({
  headless: true,
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--no-sandbox",
  ],
});

try {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  const consoleErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => consoleErrors.push(err.message));

  await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.waitForFunction(() => window.__PHONE_HERO_READY__ === true, { timeout: 30000 });
  // Let a few frames settle for postprocessing / bloom
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 250)))
        )
      )
  );

  if (exportGlbPath) {
    const base64 = await page.evaluate(async () => {
      if (typeof window.__EXPORT_PHONE_GLB__ !== "function") {
        throw new Error("__EXPORT_PHONE_GLB__ not registered on window");
      }
      return await window.__EXPORT_PHONE_GLB__();
    });
    const absOut = path.resolve(exportGlbPath);
    fs.mkdirSync(path.dirname(absOut), { recursive: true });
    fs.writeFileSync(absOut, Buffer.from(base64, "base64"));
    console.log(`Exported raw GLB to ${absOut} (${fs.statSync(absOut).size} bytes)`);
  } else {
    const absOut = path.resolve(outPath);
    fs.mkdirSync(path.dirname(absOut), { recursive: true });
    await page.screenshot({ path: absOut, type: "png" });
    console.log(`Captured ${width}x${height} screenshot to ${absOut}`);
  }

  if (measureFps) {
    const stats = await page.evaluate(async () => {
      const frames = [];
      let last = performance.now();
      return await new Promise((resolve) => {
        function step(now) {
          frames.push(now - last);
          last = now;
          if (frames.length < 40) {
            requestAnimationFrame(step);
          } else {
            const avgMs = frames.reduce((a, b) => a + b, 0) / frames.length;
            resolve({
              avgMs: Number(avgMs.toFixed(2)),
              fps: Number((1000 / avgMs).toFixed(1)),
              triangles: window.__PHONE_HERO_TRIANGLES__ ?? null,
            });
          }
        }
        requestAnimationFrame(step);
      });
    });
    console.log("Perf stats:", JSON.stringify(stats));
  }

  if (consoleErrors.length > 0) {
    console.error("Console errors:", consoleErrors);
  }
} finally {
  await browser.close();
}
