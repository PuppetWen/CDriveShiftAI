// Uses installed Chrome and Node's CDP/WebSocket support; no test dependencies.
// Run after npm run build:web:
//   node scripts/smoke-liquid-glass.mjs [preview-url] [output-directory] [--baseline] [--search-filters]
// All normal pages use the application's browser preview API. Utility windows
// receive read-only fixtures; no Electron IPC or real filesystem operation runs.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";

const workspace = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2).filter((value) => !["--baseline", "--search-filters"].includes(value));
const baseline = process.argv.includes("--baseline");
const searchFiltersOnly = process.argv.includes("--search-filters");
const previewUrl = args[0] || pathToFileURL(path.join(workspace, "dist/index.html")).href;
const output = path.resolve(args[1] || path.join(workspace, "artifacts/liquid-glass"));
const chromePath = [process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
].find((candidate) => candidate && existsSync(candidate));
assert(chromePath, "Install a browser or set CHROME_PATH to an existing local browser");
const themes = [["aurora", "方块"], ["matrix", "科技"], ["ember", "熔橙"], ["ivory", "暖瓷"]];
const legacyThemes = searchFiltersOnly ? [] : themes;
const themeAccents = { aurora: "#efc464", matrix: "#55edfa", ember: "#ff7a2f", ivory: "#ac402c" };
const primaryButton = ".page-heading .primary-button";
const actionCard = ".overview-page .action-card";
const settingsModule = ".settings-module-nav > button:nth-child(2)";
const neutralHeading = ".page-heading h1";
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const temporaryRoot = path.join(workspace, ".cdriveshiftai-data/test-temp");
await mkdir(temporaryRoot, { recursive: true });
await mkdir(output, { recursive: true });
const profile = await mkdtemp(path.join(temporaryRoot, "liquid-glass-"));
const port = await new Promise((resolve, reject) => {
  const server = createServer();
  server.once("error", reject);
  server.listen(0, "127.0.0.1", () => {
    const value = server.address().port;
    server.close(() => resolve(value));
  });
});
const chrome = spawn(chromePath, ["--headless=new", `--remote-debugging-port=${port}`,
  "--remote-allow-origins=*", `--user-data-dir=${profile}`, "--no-first-run",
  "--disable-sync", "--disable-features=msAutoSignIn", "--edge-skip-compat-layer-relaunch",
  "--allow-file-access-from-files", "--disable-background-networking", "--disable-default-apps",
  "--window-size=1600,1000", "about:blank"], {
    stdio: "ignore", windowsHide: true,
    env: { ...process.env, TEMP: profile, TMP: profile, LOCALAPPDATA: profile, APPDATA: profile }
  });
let socket;
let sequence = 0;
const pending = new Map();
const report = { previewUrl, baseline, scenes: [], contrast: [], reflections: [], hover: [], pointerPreferences: [], searchFilters: [], accessibility: [], runtimeErrors: [] };

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 15000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result?.value;
}
async function waitFor(expression) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (await evaluate(expression)) return;
    await delay(80);
  }
  throw new Error(`Timed out: ${expression}`);
}
async function click(selector, label, right = false) {
  const position = await evaluate(`(() => {
    const element = [...document.querySelectorAll(${JSON.stringify(selector)})].find((item) =>
      ${label ? `(item.textContent.trim() === ${JSON.stringify(label)} || item.querySelector("span")?.textContent.trim() === ${JSON.stringify(label)})` : "true"});
    if (!element) return null;
    element.scrollIntoView({ block: "nearest" });
    const r = element.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    return { x, y, enabled: !element.disabled, hit: element.contains(document.elementFromPoint(x, y)) };
  })()`);
  assert(position?.enabled && position.hit, `Control blocked or missing: ${selector} ${label || ""}`);
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { type, x: position.x, y: position.y, button: right ? "right" : "left", clickCount: 1 });
  }
}
async function fill(selector, value) {
  await click(selector);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "a", code: "KeyA", modifiers: 2, windowsVirtualKeyCode: 65 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA", modifiers: 2, windowsVirtualKeyCode: 65 });
  await send("Input.insertText", { text: value });
  await waitFor(`document.querySelector(${JSON.stringify(selector)})?.value === ${JSON.stringify(value)}`);
}
async function escape() {
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
}
async function navigate(params, theme) {
  const url = new URL(previewUrl);
  url.search = new URLSearchParams({ ...params, effect: theme[0] }).toString();
  await send("Page.navigate", { url: url.href });
  await waitFor('document.querySelector(".effect-switcher button, .quick-search-effect-switcher button") !== null');
  await click(".effect-switcher button, .quick-search-effect-switcher button", theme[1]);
  await waitFor(`document.documentElement.dataset.effect === ${JSON.stringify(theme[0])}`);
  await delay(450);
}
async function capture(name, selectors) {
  await delay(130);
  const surfaces = await evaluate(`(() => {
    return ${JSON.stringify(selectors)}.map((selector) => {
      const element = document.querySelector(selector);
      if (!element) return { selector, missing: true };
      const s = getComputedStyle(element), r = element.getBoundingClientRect();
      return { selector, text: element.textContent.trim().slice(0, 85), color: s.color,
        background: s.backgroundColor, image: s.backgroundImage, backdrop: s.backdropFilter,
        border: s.borderColor, radius: s.borderRadius, opacity: s.opacity,
        rect: { x: r.x, y: r.y, width: r.width, height: r.height },
        outsideViewport: r.right > innerWidth + 2 || r.bottom > innerHeight + 2 || r.left < -2 || r.top < -2 };
    });
  })()`);
  assert(surfaces.every((surface) => !surface.missing && surface.rect.width > 0 && surface.rect.height > 0), `Missing rendered surface in ${name}`);
  const viewportOverflow = await evaluate('document.documentElement.scrollWidth > innerWidth + 2');
  assert(!viewportOverflow, `Horizontal page overflow in ${name}`);
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false, fromSurface: true });
  await writeFile(path.join(output, `${name}.png`), Buffer.from(shot.data, "base64"));
  report.scenes.push({ name, surfaces });
  console.log(`Captured ${name}`);
}
async function openMenu() {
  await click(".result-grid-row", undefined, true);
  await waitFor('document.querySelector(".search-context-menu") !== null');
}

async function hoverPath() {
  const point = await evaluate(`(() => {
    const r = document.querySelector(".path-input").getBoundingClientRect();
    return { x: r.left + r.width * .6, y: r.top + r.height * .65 };
  })()`);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
  await delay(80);
  return evaluate(`(() => {
    const targets = [...document.querySelectorAll('[data-glass-lit="true"]')];
    return { count: targets.length, path: targets[0]?.matches(".path-input") || false,
      x: targets[0]?.style.getPropertyValue("--glass-pointer-x"), y: targets[0]?.style.getPropertyValue("--glass-pointer-y") };
  })()`);
}

function pointerPoint(selector, horizontal = .5) {
  return evaluate(`(() => {
    const item = document.querySelector(${JSON.stringify(selector)});
    const r = item.getBoundingClientRect();
    return { x: r.left + r.width * ${horizontal}, y: r.top + r.height / 2 };
  })()`);
}

async function movePointer(selector, horizontal) {
  const point = await pointerPoint(selector, horizontal);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
}

function hoverState(selector) {
  return evaluate(`(() => {
    const item = document.querySelector(${JSON.stringify(selector)});
    if (!item) throw new Error(${JSON.stringify(`Missing hover target: ${selector}`)});
    const style = getComputedStyle(item);
    const rect = item.getBoundingClientRect();
    const lit = item.dataset.glassLit === "true";
    return {
      accent: getComputedStyle(document.documentElement).getPropertyValue("--mint").trim(),
      lit, x: item.style.getPropertyValue("--glass-pointer-x"), y: item.style.getPropertyValue("--glass-pointer-y"),
      litCount: document.querySelectorAll('[data-glass-lit="true"]').length,
      top: rect.top, width: rect.width, opacity: style.opacity,
      border: style.borderColor, background: style.backgroundColor, color: style.color, shadow: style.boxShadow,
      images: [style.backgroundImage, getComputedStyle(item, "::before").backgroundImage, getComputedStyle(item, "::after").backgroundImage],
      hovered: item.matches(":hover"), duration: style.transitionDuration,
      selected: item.classList.contains("active"), pressed: item.getAttribute("aria-pressed")
    };
  })()`);
}

function hasSpotlight(idle, active) {
  return active.images.some((image, index) => image.includes("radial-gradient(") && image !== idle.images[index]);
}

async function holdAndCancel(selector, exitSelector) {
  const point = await pointerPoint(selector);
  const outside = await pointerPoint(exitSelector);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", buttons: 1, clickCount: 1 });
  await delay(100);
  const held = await hoverState(selector);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...outside, buttons: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...outside, button: "left", clickCount: 1 });
  return held;
}

async function checkInteractiveHover(theme, selector) {
  await movePointer(neutralHeading);
  await delay(250);
  const idle = await hoverState(selector);
  await movePointer(selector);
  await delay(300);
  const active = await hoverState(selector);
  const scene = { theme, selector, idle, active };
  report.hover.push(scene);
  assert.equal(active.accent, themeAccents[theme], `${theme} theme accent changed`);
  assert.equal(active.accent, idle.accent);
  assert(active.hovered && active.lit && active.litCount === 1, `${theme} ${selector} did not get an exclusive pointer reflection`);
  assert(Math.abs(active.top - idle.top + 2) < .5, `${theme} ${selector} did not lift by 2 CSS px`);
  assert.notEqual(active.border, idle.border, `${theme} ${selector} did not change its edge`);
  assert.notEqual(active.shadow, idle.shadow, `${theme} ${selector} did not change its shadow`);
  assert(hasSpotlight(idle, active), `${theme} ${selector} did not render a tracked spotlight`);
  await movePointer(selector, .72);
  await delay(80);
  scene.moved = await hoverState(selector);
  assert(Number.parseFloat(scene.moved.x) > Number.parseFloat(active.x), `${theme} ${selector} spotlight did not track horizontal pointer movement`);
  assert.notDeepEqual(scene.moved.images, active.images, `${theme} ${selector} spotlight image did not move`);
  if (selector === primaryButton) {
    scene.pressed = await holdAndCancel(selector, neutralHeading);
    assert(Math.abs(scene.pressed.width / idle.width - .98) < .005, `${theme} primary button did not press to .98 scale`);
    assert.equal(scene.pressed.opacity, "0.78", `${theme} primary button did not dim while pressed`);
  }
  if (selector === actionCard) await capture(`${theme}-interactive-hover`, [primaryButton, actionCard]);
  await movePointer(neutralHeading);
  await delay(300);
  scene.leave = await hoverState(selector);
  assert(!scene.leave.lit && !scene.leave.x && !scene.leave.y && scene.leave.litCount === 0, `${theme} ${selector} retained pointer tracking after leave`);
  assert(Math.abs(scene.leave.top - idle.top) < .5, `${theme} ${selector} remained lifted after leave`);
  assert.deepEqual(scene.leave.images, idle.images, `${theme} ${selector} retained a spotlight after leave`);
}

async function checkPointerPreferences(theme) {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  try {
    assert(await evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches'), "Reduced motion emulation did not activate");
    await checkNoPointerLift(theme, "reduced-motion");
  } finally {
    await send("Emulation.setEmulatedMedia", { features: [] });
  }
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  try {
    assert(await evaluate('matchMedia("(pointer: coarse)").matches'), "Coarse pointer emulation did not activate");
    await checkNoPointerLift(theme, "coarse-pointer");
  } finally {
    await send("Emulation.setTouchEmulationEnabled", { enabled: false });
  }
}

async function checkNoPointerLift(theme, preference) {
  await movePointer(neutralHeading);
  for (const selector of [primaryButton, actionCard]) {
    const idle = await hoverState(selector);
    if (preference === "coarse-pointer") {
      const point = await pointerPoint(selector);
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    } else {
      await movePointer(selector);
    }
    await delay(250);
    const active = await hoverState(selector);
    report.pointerPreferences.push({ theme, preference, selector, idle, active });
    assert(!active.lit && active.litCount === 0, `${theme} ${selector} retained a spotlight with ${preference}`);
    assert(Math.abs(active.top - idle.top) < .5, `${theme} ${selector} lifted with ${preference}`);
    assert(!hasSpotlight(idle, active), `${theme} ${selector} retained a hover image with ${preference}`);
    await movePointer(neutralHeading);
  }
}

async function checkSearchFilters(theme) {
  const group = ".search-filter-location";
  const leave = `${group} .search-filter-group-title`;
  const all = `${group} .drive-scope-pills > button:first-child`;
  const selectedDrive = `${group} .drive-scope-pills > button:nth-child(2)`;
  const otherDrive = `${group} .drive-scope-pills > button:nth-child(3)`;
  await navigate({ view: "search" }, theme);
  await waitFor(`Boolean(document.querySelector(${JSON.stringify(otherDrive)}))`);
  const drives = await evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(`${group} .drive-scope-pills > button`)}), button => button.textContent.trim())`);
  assert(drives.includes("C:") && drives.includes("D:") && drives.includes("E:"), `Missing browser fixture drives in ${theme[0]}`);
  assert.equal((await hoverState(all)).pressed, "true", `${theme[0]} did not select the whole computer by default`);
  const result = { theme: theme[0], drives, interactions: [] };
  report.searchFilters.push(result);

  await movePointer(leave);
  const unselected = await hoverState(selectedDrive);
  await click(selectedDrive);
  await movePointer(leave);
  await delay(270);
  const selected = await hoverState(selectedDrive);
  assert(selected.selected && selected.pressed === "true" && !selected.lit, `${theme[0]} did not preserve drive selection after pointer exit`);
  assert.equal((await hoverState(all)).pressed, "false", `${theme[0]} still selected the whole computer after selecting a drive`);
  assert(["border", "background", "color"].some((property) => selected[property] !== unselected[property]), `${theme[0]} selected drive has no visible distinction`);
  result.selectedDrive = selected;

  for (const selector of [otherDrive, `${group} .scope-button`, ".quick-category-row > button:nth-child(2)",
    ".match-mode-segments > .themed-tooltip-anchor:nth-child(2) > button", ".sort-control > button", ".advanced-filter-button"]) {
    const idle = await hoverState(selector);
    await movePointer(selector);
    await delay(270);
    const hover = await hoverState(selector);
    const interaction = { selector, idle, hover };
    result.interactions.push(interaction);
    assert(hover.hovered && hover.lit && hover.litCount === 1 && hasSpotlight(idle, hover), `${theme[0]} ${selector} did not show tracked hover feedback`);
    assert(Math.abs(hover.top - idle.top + 2) < .5, `${theme[0]} ${selector} did not lift by 2 CSS px`);
    assert(hover.shadow !== idle.shadow && hover.background !== idle.background, `${theme[0]} ${selector} did not change its hover treatment`);
    assert.equal(hover.selected, idle.selected, `${theme[0]} ${selector} hover changed the selection`);
    if (selector === otherDrive) {
      await movePointer(selector, .74);
      await delay(80);
      interaction.moved = await hoverState(selector);
      assert(Number.parseFloat(interaction.moved.x) > Number.parseFloat(hover.x), `${theme[0]} drive spotlight did not follow the pointer`);
      assert.notDeepEqual(interaction.moved.images, hover.images);
      await capture(`${theme[0]}-search-filter-hover`, [selectedDrive, otherDrive, `${group} .scope-button`]);
      interaction.held = await holdAndCancel(otherDrive, leave);
      assert(Math.abs(interaction.held.width / idle.width - .98) < .006 && interaction.held.opacity === "0.78", `${theme[0]} drive button lost its press feedback`);
      assert.equal(interaction.held.pressed, "false", `${theme[0]} pointer press alone changed drive selection`);
    }
    await movePointer(leave);
    await delay(270);
    interaction.leave = await hoverState(selector);
    assert(!interaction.leave.lit && !hasSpotlight(idle, interaction.leave) && Math.abs(interaction.leave.top - idle.top) < .5,
      `${theme[0]} ${selector} hover remained after pointer leave`);
  }

  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const reducedIdle = await hoverState(otherDrive);
  await movePointer(otherDrive);
  await delay(80);
  result.reduced = await hoverState(otherDrive);
  assert(!result.reduced.lit && !hasSpotlight(reducedIdle, result.reduced) && Math.abs(result.reduced.top - reducedIdle.top) < .5,
    `${theme[0]} reduced motion retained drive lift or spotlight`);
  await movePointer(leave);
  await send("Emulation.setEmulatedMedia", { features: [] });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  try {
    assert(await evaluate('matchMedia("(pointer: coarse)").matches'), "Coarse pointer emulation did not activate");
    const coarseIdle = await hoverState(otherDrive);
    const point = await pointerPoint(otherDrive);
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    await delay(270);
    result.coarse = await hoverState(otherDrive);
    assert(!result.coarse.lit && !hasSpotlight(coarseIdle, result.coarse) && Math.abs(result.coarse.top - coarseIdle.top) < .5,
      `${theme[0]} touch cancellation retained drive lift or spotlight`);
    assert.equal(result.coarse.pressed, "false");
  } finally {
    await send("Emulation.setTouchEmulationEnabled", { enabled: false });
  }
  await click(otherDrive);
  await movePointer(leave);
  assert.equal((await hoverState(otherDrive)).pressed, "true", `${theme[0]} did not select the clicked drive`);
  assert.equal((await hoverState(selectedDrive)).pressed, "true", `${theme[0]} selecting a second drive dropped the first drive`);
}

// Measure the actual composited pixels underneath a short label. Hiding only
// text fill preserves the glass backdrop, border, layout and shadows. Canvas
// decodes Chrome's screenshot, so modern color() / gradient syntax is handled
// by the browser rather than guessed from CSS strings.
async function labelContrast(name, selector) {
  const target = await evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return null;
    const style = getComputedStyle(element), r = element.getBoundingClientRect();
    const color = style.color;
    const original = element.style.getPropertyValue("-webkit-text-fill-color");
    element.style.setProperty("-webkit-text-fill-color", "transparent");
    return { color, original, x: r.x, y: r.y, width: r.width, height: r.height };
  })()`);
  assert(target, `Missing contrast target: ${selector}`);
  try {
    await delay(100);
    const shot = await send("Page.captureScreenshot", { format: "png", fromSurface: true,
      clip: { x: target.x, y: target.y, width: target.width, height: target.height, scale: 1 } });
    const result = await evaluate(`(async () => {
      const canvas = document.createElement("canvas");
      const image = new Image();
      image.src = "data:image/png;base64,${shot.data}";
      await image.decode();
      canvas.width = image.width; canvas.height = image.height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      context.fillStyle = ${JSON.stringify(target.color)};
      context.fillRect(0, 0, canvas.width, canvas.height);
      const foreground = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
      context.drawImage(image, 0, 0);
      const luminance = (rgb) => rgb.map((channel) => channel / 255).map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
        .reduce((sum, v, index) => sum + v * [.2126, .7152, .0722][index], 0);
      const text = luminance(foreground);
      const samples = [.3, .5, .7].map((x) => {
        const rgb = [...context.getImageData(Math.floor(canvas.width * x), Math.floor(canvas.height / 2), 1, 1).data].slice(0, 3);
        const bg = luminance(rgb);
        return { rgb, ratio: (Math.max(text, bg) + .05) / (Math.min(text, bg) + .05) };
      });
      return { foreground, samples, minimum: Math.min(...samples.map((sample) => sample.ratio)) };
    })()`);
    report.contrast.push({ name, selector, ...result });
    if (!baseline) assert(result.minimum >= 4.5, `${name} text contrast is ${result.minimum.toFixed(2)}:1 (expected 4.5:1)`);
  } finally {
    await evaluate(`document.querySelector(${JSON.stringify(selector)}).style.setProperty("-webkit-text-fill-color", ${JSON.stringify(target.original)})`);
  }
}

try {
  let page;
  for (let attempt = 0; attempt < 100 && !page; attempt++) {
    try {
      const pages = await fetch(`http://127.0.0.1:${port}/json/list`).then((result) => result.json());
      page = pages.find((item) => item.type === "page" && item.url === "about:blank" && item.webSocketDebuggerUrl);
    } catch { /* Browser is starting. */ }
    if (!page) await delay(80);
  }
  assert(page, "Browser failed to start");
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === "Runtime.exceptionThrown") report.runtimeErrors.push(message.params.exceptionDetails);
    const callback = pending.get(message.id);
    if (!callback) return;
    clearTimeout(callback.timer);
    pending.delete(message.id);
    message.error ? callback.reject(new Error(message.error.message)) : callback.resolve(message.result);
  });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.backgroundPaints = 0;
    const clearRect = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.classList.contains("background-fx")) window.backgroundPaints++;
      return clearRect.apply(this, args);
    };
  ` });
  await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });

  if (!baseline) {
    for (const theme of [...themes, ["mono-gallery", "单色图鉴"]]) await checkSearchFilters(theme);
  }

  for (const theme of legacyThemes) {
    await navigate({ view: "overview" }, theme);
    await waitFor('document.querySelector(".overview-page .glass-card") !== null');
    if (!baseline && theme[0] === "aurora") {
      await waitFor('window.backgroundPaints > 0');
      const paints = await evaluate('window.backgroundPaints');
      const canvasWidth = await evaluate('document.querySelector(".background-fx").width');
      await send("Emulation.setDeviceMetricsOverride", { width: 1240, height: 850, deviceScaleFactor: 1.5, mobile: false });
      await waitFor('document.documentElement.classList.contains("layout-resizing")');
      assert(await evaluate('getComputedStyle(document.querySelector(".sidebar")).backdropFilter === "none"'), "Resize must suspend glass blur");
      await waitFor('getComputedStyle(document.querySelector(".sidebar")).backdropFilter !== "none"');
      await delay(2_100);
      assert.equal(await evaluate('window.backgroundPaints'), paints, "Idle and resize must reuse the background artwork");
      assert.equal(await evaluate('document.querySelector(".background-fx").width'), canvasWidth, "Resize must keep the backing store size bounded");
      await evaluate('Object.defineProperty(document,"hidden",{configurable:true,value:true});document.dispatchEvent(new Event("visibilitychange"))');
      assert.equal(await evaluate('document.querySelector(".background-fx").width'), 1, "Hiding the window must release its artwork bitmap");
      await evaluate('delete document.hidden;document.dispatchEvent(new Event("visibilitychange"))');
      await waitFor(`document.querySelector(".background-fx").width === ${canvasWidth}`);
      await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
      await waitFor('!document.documentElement.classList.contains("layout-resizing")');
      report.rendererPerformance = { canvasWidth, canvasPaintsDuringResizeAndIdle: 0, hiddenCanvasWidth: 1 };
    }
    await capture(`${theme[0]}-overview`, [".sidebar", ".topbar", ".overview-page .glass-card"]);
    if (!baseline) {
      await checkInteractiveHover(theme[0], primaryButton);
      await checkInteractiveHover(theme[0], actionCard);
      await checkPointerPreferences(theme[0]);
    }
    await navigate({ view: "migrate" }, theme);
    await waitFor('document.querySelectorAll(".path-input input").length === 2');
    await fill(".path-input input", "C:\\Users\\You\\Documents\\设计资源与应用数据");
    await fill(".migration-path-column:nth-of-type(3) input", "D:\\Data\\迁移目标");
    await capture(`${theme[0]}-paths-focused`, [".migration-paths", ".path-input", ".path-input input", ".check-button"]);
    await labelContrast(`${theme[0]}-path-input`, ".path-input input");
    await labelContrast(`${theme[0]}-primary-button`, ".check-button");
    const reflection = await hoverPath();
    report.reflections.push({ theme: theme[0], ...reflection });
    if (!baseline) assert(reflection.count === 1 && reflection.path && Number.parseFloat(reflection.x) > 0 && Number.parseFloat(reflection.y) > 0,
      `Pointer reflection failed for ${theme[0]}`);
    await click(".path-input input");
    if (!baseline) await waitFor('document.querySelectorAll("[data-glass-lit=true]").length === 0');
    await navigate({ view: "search" }, theme);
    await waitFor('document.querySelector(".search-input-wrap input") !== null');
    await fill(".search-input-wrap input", "RedScope");
    await waitFor('document.querySelector(".result-grid-row") !== null');
    await capture(`${theme[0]}-search`, [".search-input-wrap", ".search-filter-workbench", ".result-grid-row"]);
    await labelContrast(`${theme[0]}-search-input`, ".search-input-wrap input");
    await openMenu();
    await capture(`${theme[0]}-menu`, [".search-context-menu"]);
    assert(!report.scenes.at(-1).surfaces[0].outsideViewport, "Context menu escaped viewport");
    await click(".search-context-menu button", "属性");
    await waitFor('document.querySelector(".path-properties-metrics") !== null');
    await capture(`${theme[0]}-properties`, [".path-properties-dialog", ".path-properties-path", ".path-properties-metrics"]);
    await labelContrast(`${theme[0]}-properties-done`, ".path-properties-dialog footer button.primary");
    await escape();
    await waitFor('document.querySelector(".path-properties-dialog") === null');
    await openMenu();
    await click(".search-context-menu button", "强制永久删除…");
    await waitFor('document.querySelector(".force-delete-processes") !== null');
    assert(await evaluate('document.querySelector(".force-delete-dialog footer button.danger")?.disabled === true'), "Destructive action must require confirmation");
    await capture(`${theme[0]}-delete-dialog`, [".force-delete-dialog", ".force-delete-target", ".force-delete-confirmation"]);
    await escape();
    await waitFor('document.querySelector(".force-delete-dialog") === null');
    await navigate({ view: "settings" }, theme);
    if (!baseline && theme[0] === "matrix") {
      await waitFor(`document.querySelector(${JSON.stringify(settingsModule)}) !== null`);
      await checkInteractiveHover(theme[0], settingsModule);
    }
    await click(settingsModule);
    await waitFor('document.querySelector(".language-picker-trigger") !== null');
    await click(".language-picker-trigger");
    await waitFor('document.querySelector(".language-picker-popover") !== null');
    await capture(`${theme[0]}-language`, [".language-picker-popover", ".language-picker-search"]);
    await navigate({ mode: "quick-search" }, theme);
    await fill(".search-input-wrap input", "RedScope");
    await waitFor('document.querySelector(".result-grid-row") !== null');
    await capture(`${theme[0]}-quick-search`, [".quick-search-titlebar", ".search-input-wrap", ".result-grid-row"]);
  }

  // Utility-only preload fixtures exercise the actual renderer and CSS cascade.
  for (const [effect] of legacyThemes) {
    const preload = await send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => {
      let delivered = false;
      const noop = () => () => undefined;
      window.cDriveShiftAI = {
        getSettings: async () => ({ effectMode: ${JSON.stringify(effect)}, language: "zh-CN", uiScale: 1 }),
        onSettingsChanged: noop, onTextScalePreview: noop, onForceDeleteRequests: noop,
        takeForceDeleteRequests: async () => { if (delivered) return []; delivered = true; return ["C:\\\\Apps\\\\Example Studio"]; },
        previewForceDelete: async (target) => ({ verificationId: "fixture-only", path: target, name: "Example Studio", isDirectory: true,
          isSymbolicLink: false, highRisk: true, elevated: false,
          processes: [{ pid: 1234, name: "Example Studio.exe", executablePath: target + "\\\\Example Studio.exe", matchReason: "executable", canTerminate: true }] }),
        finishUtilityWindow: async () => undefined, listMigrations: async () => []
      };
    })();` });
    const url = new URL(previewUrl);
    url.search = new URLSearchParams({ mode: "force-delete", effect }).toString();
    await send("Page.navigate", { url: url.href });
    await waitFor('document.querySelector(".force-delete-process-list") !== null');
    await waitFor(`document.documentElement.dataset.effect === ${JSON.stringify(effect)}`);
    await capture(`${effect}-delete-utility`, [".force-delete-dialog", ".force-delete-target", ".force-delete-process-list"]);
    url.searchParams.set("mode", "uninstall-restore");
    await send("Page.navigate", { url: url.href });
    await waitFor('document.querySelector(".uninstall-empty strong") !== null');
    await capture(`${effect}-uninstall-utility`, [".uninstall-restore-window", ".uninstall-warning", ".uninstall-selection"]);
    await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: preload.identifier });
  }

  for (const feature of searchFiltersOnly ? [] : ["prefers-reduced-motion", "forced-colors", "prefers-contrast", "prefers-reduced-transparency"]) {
    await send("Emulation.setEmulatedMedia", { features: [{ name: feature, value: feature === "forced-colors" ? "active" : feature === "prefers-contrast" ? "more" : "reduce" }] });
    await navigate({ view: "migrate" }, themes[1]);
    await fill(".path-input input", "C:\\Users\\You\\Documents\\清晰可读");
    const reflection = await hoverPath();
    if (!baseline) assert.equal(reflection.count, 0, `${feature} retained a pointer reflection`);
    await capture(`accessibility-${feature}`, [".sidebar", ".topbar", ".migration-paths", ".path-input"]);
    const state = await evaluate(`({
      forcedColors: matchMedia("(forced-colors: active)").matches,
      reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
      highContrast: matchMedia("(prefers-contrast: more)").matches,
      reducedTransparency: matchMedia("(prefers-reduced-transparency: reduce)").matches,
      filters: [".sidebar", ".topbar", ".migration-paths", ".path-input"].map((s) => getComputedStyle(document.querySelector(s)).backdropFilter),
      animations: document.getAnimations().filter((animation) => animation.playState === "running" && animation.effect?.getComputedTiming().duration > 1).length
    })`);
    report.accessibility.push({ feature, ...state });
    if (!baseline && feature !== "prefers-reduced-motion") assert(state.filters.every((filter) => filter === "none"), `${feature} must remove glass filters`);
    if (!baseline && feature === "prefers-reduced-motion") assert.equal(state.animations, 0, "Reduced motion retained an active animation");
    await send("Emulation.setEmulatedMedia", { features: [] });
  }
  assert.equal(report.runtimeErrors.length, 0, "Renderer raised a runtime exception");
  report.ok = true;
} catch (error) {
  report.ok = false;
  report.error = error.stack;
  throw error;
} finally {
  await writeFile(path.join(output, "results.json"), JSON.stringify(report, null, 2));
  if (socket?.readyState === WebSocket.OPEN) {
    const closed = new Promise((resolve) => socket.addEventListener("close", resolve, { once: true }));
    socket.send(JSON.stringify({ id: ++sequence, method: "Browser.close" }));
    await Promise.race([closed, delay(2000)]);
  }
  socket?.close();
  const exited = new Promise((resolve) => chrome.once("exit", resolve));
  chrome.kill();
  if (chrome.exitCode === null) await Promise.race([exited, delay(2000)]);
  assert(path.relative(temporaryRoot, profile).startsWith("liquid-glass-"), "Refusing to remove a profile outside the temporary workspace");
  await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  console.log(JSON.stringify({ ok: report.ok, scenes: report.scenes.length, output }, null, 2));
}
