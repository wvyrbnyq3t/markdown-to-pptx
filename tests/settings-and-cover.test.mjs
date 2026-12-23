import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

let server;
let normalizeSettings;
let DEFAULT_SETTINGS;
let saveSettings;
let loadSettings;
let CoverSlide;
let coverTitleLayout;

before(async () => {
  server = await createServer({
    configFile: false,
    logLevel: "error",
    server: { middlewareMode: true },
    appType: "custom",
  });
  ({ normalizeSettings } = await server.ssrLoadModule("/src/lib/settingsFile.ts"));
  ({ DEFAULT_SETTINGS } = await server.ssrLoadModule("/src/types/settings.ts"));
  ({ saveSettings, loadSettings } = await server.ssrLoadModule("/src/lib/storage.ts"));
  ({ CoverSlide } = await server.ssrLoadModule("/src/components/preview/SlideContent.tsx"));
  ({ coverTitleLayout } = await server.ssrLoadModule("/src/features/pptx/generatePptx.ts"));
});

after(async () => {
  await server?.close();
});

function mockStorage() {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
  return values;
}

test("settings keep valid numeric values and clamp values to supported ranges", () => {
  const settings = structuredClone(DEFAULT_SETTINGS);
  settings.margin = 240;
  settings.gap = -5;
  settings.fontSize.title = 0;
  settings.fontSize.text = 64;
  settings.pageTitle.title.fontSize = 200;

  const normalized = normalizeSettings(settings);

  assert.equal(normalized.margin, 200);
  assert.equal(normalized.gap, 0);
  assert.equal(normalized.fontSize.title, 12);
  assert.equal(normalized.fontSize.text, 64);
  assert.equal(normalized.pageTitle.title.fontSize, 180);
});

test("saved numeric settings load without reverting to defaults", () => {
  mockStorage();
  const settings = structuredClone(DEFAULT_SETTINGS);
  settings.margin = 137;
  settings.fontSize.text = 47;

  assert.equal(saveSettings(settings), true);
  assert.equal(loadSettings().margin, 137);
  assert.equal(loadSettings().fontSize.text, 47);

  localStorage.setItem("pon-slide:settings:v1", JSON.stringify({ ...settings, margin: 999 }));
  assert.equal(loadSettings().margin, 200);
});

test("failed settings writes are surfaced to the caller", () => {
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {
      throw new Error("storage full");
    },
  };

  assert.equal(saveSettings(DEFAULT_SETTINGS), false);
});

test("cover preview preserves title line breaks and export allocates more height", () => {
  const settings = structuredClone(DEFAULT_SETTINGS);
  settings.pageTitle.title.content = "First line\nSecond line";
  const markup = renderToStaticMarkup(createElement(CoverSlide, { settings }));

  assert.match(markup, /white-space:pre-line/);
  assert.match(markup, /First line\nSecond line/);

  const oneLine = coverTitleLayout("Title", 96, 1000);
  const twoLines = coverTitleLayout("First line\nSecond line", 96, 1000);
  assert.ok(twoLines.height > oneLine.height);
  assert.ok(twoLines.subtitleY > oneLine.subtitleY);
});
