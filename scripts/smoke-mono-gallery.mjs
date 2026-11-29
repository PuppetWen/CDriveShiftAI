// Build the renderer first with npm run build:web, then run this file with Node.
// The browser fallback supplies fixture data. No native disk operations run.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const workspace = path.resolve(import.meta.dirname, "..");
const index = path.join(workspace, "dist/index.html");
const output = path.join(workspace, "artifacts/mono-gallery-refinement");
const tempRoot = path.join(workspace, ".test-tmp");
const browserPath = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
].find((candidate) => candidate && existsSync(candidate));

assert(existsSync(index), "Build the renderer with npm run build:web first");
assert(browserPath, "Set CHROME_PATH to an installed Chromium browser");
await mkdir(tempRoot, { recursive: true });
await mkdir(output, { recursive: true });
const profile = await mkdtemp(path.join(tempRoot, "mono-gallery-"));
const browser = spawn(browserPath, [
  "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
  "--no-first-run", "--no-default-browser-check", "--disable-default-apps", "--disable-sync",
  "--disable-background-networking", "--disable-background-mode", "--disable-crash-reporter",
  "--disable-features=msAutoSignIn", "--edge-skip-compat-layer-relaunch",
  "--allow-file-access-from-files", "about:blank"
], {
  stdio: "ignore",
  windowsHide: true,
  env: { ...process.env, TEMP: profile, TMP: profile, LOCALAPPDATA: profile, APPDATA: profile }
});
const browserExit = once(browser, "exit");

let socket;
let sequence = 0;
const pending = new Map();
const report = { runtime: "Chromium using the built renderer and browser fixtures", cases: {}, runtimeErrors: [] };

async function until(read, description) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const value = await read();
    if (value) return value;
    await delay(75);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`CDP timeout for ${method}`));
    }, 12_000);
    pending.set(id, { resolve, reject, timer });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(fn, ...args) {
  const expression = `(${fn})(...${JSON.stringify(args)})`;
  const { result, exceptionDetails } = await send("Runtime.evaluate", {
    expression, returnByValue: true, awaitPromise: true
  });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  return result.value;
}

function waitForSelector(selector) {
  return until(() => evaluate((value) => Boolean(document.querySelector(value)), selector), selector);
}

async function navigate(effect, view = "overview") {
  const url = pathToFileURL(index);
  url.search = new URLSearchParams({ effect, view }).toString();
  const { errorText } = await send("Page.navigate", { url: url.href });
  assert.equal(errorText, undefined);
  await waitForSelector(view === "overview" ? ".overview-page .drive-tile" : `.${view}-page`);
  await until(() => evaluate((value) => document.documentElement.dataset.effect === value, effect), effect);
  await evaluate(async () => document.fonts.ready);
}

function emulate(width, height, deviceScaleFactor = 1, mobile = false) {
  return send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor, mobile });
}

function preferences(features) {
  return send("Emulation.setEmulatedMedia", { features });
}

async function screenshot(name) {
  const { data } = await send("Page.captureScreenshot", { format: "png", fromSurface: true });
  await writeFile(path.join(output, `${name}.png`), Buffer.from(data, "base64"));
}

async function key(key, windowsVirtualKeyCode, modifiers = 0) {
  const fields = { key, code: key, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode, modifiers };
  const text = key === "Enter" ? "\r" : "";
  await send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", text, ...fields });
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...fields });
}

function readColors() {
  return evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const token = (name) => root.getPropertyValue(`--mono-${name}`).trim();
    const rgb = (color) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d");
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    };
    const luminance = (color) => rgb(color).reduce((total, channel, index) => {
      const value = channel / 255;
      const linear = value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
      return total + linear * [.2126, .7152, .0722][index];
    }, 0);
    const contrast = (foreground, background) => {
      const a = luminance(foreground), b = luminance(background);
      return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    };
    const button = getComputedStyle(document.querySelector(".page-heading .primary-button"));
    const heading = getComputedStyle(document.querySelector(".page-heading h1"));
    const card = getComputedStyle(document.querySelector(".drive-hero"));
    const activeIcon = getComputedStyle(document.querySelector(".nav-item.active svg"));
    return {
      page: rgb(token("page")), card: rgb(token("card")), stage: rgb(token("stage")), raised: rgb(token("raised")),
      cardBackground: rgb(card.backgroundColor), cardBackdrop: card.backdropFilter, cardImage: card.backgroundImage,
      buttonBackground: rgb(button.backgroundColor), buttonImage: button.backgroundImage,
      heading: contrast(heading.color, token("page")),
      secondary: contrast(token("secondary"), token("card")),
      tertiary: contrast(token("tertiary"), token("stage")),
      button: contrast(button.color, button.backgroundColor),
      navigationIcon: contrast(activeIcon.color, token("page"))
    };
  });
}

function readLayout() {
  return evaluate(() => {
    const root = document.documentElement;
    const page = document.querySelector(".overview-page");
    const nav = document.querySelector(".nav-item.active");
    const heading = page.querySelector("h1");
    const grid = getComputedStyle(page.querySelector(".drive-strip")).gridTemplateColumns;
    const { width, height } = nav.getBoundingClientRect();
    return {
      viewportWidth: innerWidth, viewportHeight: innerHeight, density: devicePixelRatio,
      rootWidth: root.scrollWidth, pageWidth: page.clientWidth, pageContentWidth: page.scrollWidth,
      grid, textScale: getComputedStyle(root).getPropertyValue("--text-scale").trim(),
      headingSize: getComputedStyle(heading).fontSize, headingClipped: heading.scrollWidth > heading.clientWidth + 2,
      navWidth: width, navHeight: height
    };
  });
}

function assertFits(layout) {
  assert(layout.rootWidth <= layout.viewportWidth + 2, `Document overflow: ${JSON.stringify(layout)}`);
  assert(layout.pageContentWidth <= layout.pageWidth + 2, `Page overflow: ${JSON.stringify(layout)}`);
  assert(!layout.headingClipped, `Heading overflow: ${JSON.stringify(layout)}`);
}

const primaryButton = ".page-heading .primary-button";
const actionCard = ".overview-page .action-card";

function readInteraction(selector) {
  return evaluate((value) => {
    const item = document.querySelector(value);
    const style = getComputedStyle(item);
    return {
      background: style.backgroundColor, border: style.borderColor, image: style.backgroundImage,
      shadow: style.boxShadow, transform: style.transform, lit: item.dataset.glassLit === "true",
      hovered: item.matches(":hover"),
      pointerX: item.style.getPropertyValue("--glass-pointer-x"),
      pointerY: item.style.getPropertyValue("--glass-pointer-y"),
      height: item.getBoundingClientRect().height
    };
  }, selector);
}

function pointerPosition(selector, horizontal = .5) {
  return evaluate((value, fraction) => {
    const { left, top, width, height } = document.querySelector(value).getBoundingClientRect();
    return { x: left + width * fraction, y: top + height / 2 };
  }, selector, horizontal);
}

async function movePointer(selector, horizontal) {
  const point = selector ? await pointerPosition(selector, horizontal) : { x: 1, y: 1 };
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point });
}

async function checkHover(selector, captureName) {
  await until(() => evaluate(() => !document.documentElement.classList.contains("layout-resizing")), "stable layout before hover");
  const before = await readInteraction(selector);
  await movePointer(selector);
  let hover;
  try {
    hover = await until(async () => {
      const current = await readInteraction(selector);
      return current.lit && current.image.startsWith("radial-gradient(") && current.transform !== before.transform &&
        current.background !== before.background && current.border !== before.border && current.shadow !== before.shadow && current;
    }, `${selector} hover style and tracked reflection`);
  } catch (error) {
    report.hoverFailure = {
      selector, before, latest: await readInteraction(selector), point: await pointerPosition(selector),
      precise: await evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches)
    };
    throw error;
  }
  await movePointer(selector, .7);
  await until(async () => (await readInteraction(selector)).pointerX !== hover.pointerX, `${selector} spotlight to follow pointer`);
  assert.equal(await evaluate(() => document.querySelectorAll('[data-glass-lit="true"]').length), 1);
  if (captureName) {
    await delay(240);
    await screenshot(captureName);
  }
  await movePointer();
  await until(async () => !(await readInteraction(selector)).lit, `${selector} spotlight to clear`);
  return { before, hover };
}

async function checkSwitches(coarse) {
  await navigate("mono-gallery-dark", "settings");
  const selectModule = (index) => evaluate((position) => {
    document.querySelectorAll(".settings-module-nav > button")[position].click();
  }, index);
  const row = '.setting-row:has(input[role="switch"]:not(:disabled))';
  const readSwitch = (selector) => evaluate((value) => {
    const label = document.querySelector(value);
    const track = label.querySelector(".toggle").getBoundingClientRect();
    const { width, height } = label.getBoundingClientRect();
    return { width, height, track: { width: track.width, height: track.height } };
  }, selector);
  await selectModule(2);
  await waitForSelector(row);
  const setting = await readSwitch(row);
  assert.deepEqual(setting.track, coarse ? { width: 46, height: 26 } : { width: 44, height: 24 });
  if (coarse) {
    assert(setting.height >= 56, `Settings touch row is smaller than 56 CSS px: ${setting.height}`);
  } else {
    await evaluate((selector) => {
      const viewport = document.querySelector(".view-scroll");
      const distance = document.querySelector(selector).getBoundingClientRect().top - viewport.getBoundingClientRect().top;
      viewport.scrollTop += distance - viewport.clientHeight * .42;
    }, row);
    await screenshot("mono-gallery-compact-switches");
  }
  await waitForSelector(".magnifier-master");
  const magnifier = await readSwitch(".magnifier-master");
  await selectModule(3);
  await waitForSelector(".ai-master");
  const ai = await readSwitch(".ai-master");
  for (const [name, control] of Object.entries({ magnifier, ai })) {
    assert.deepEqual(control.track, setting.track);
    if (coarse) assert(control.width >= 48 && control.height >= 48, `${name} touch target is smaller than 48×48 CSS px`);
  }
  return { setting, magnifier, ai };
}

try {
  const port = await until(async () => {
    try {
      return (await readFile(path.join(profile, "DevToolsActivePort"), "utf8")).split(/\r?\n/)[0];
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }, "Chromium debugging port");
  const target = await until(async () => {
    const pages = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
    return pages.find((page) => page.type === "page" && page.url === "about:blank" && page.webSocketDebuggerUrl);
  }, "Chromium page");
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === "Runtime.exceptionThrown") {
      report.runtimeErrors.push(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    }
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(message.error.message));
    else entry.resolve(message.result);
  });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Page.bringToFront");
  await send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await emulate(1440, 1000);

  for (const [variant, page, card, stage, raised] of [
    ["dark", [11, 11, 12], [17, 17, 19], [22, 22, 24], [35, 35, 38]],
    ["light", [250, 250, 250], [255, 255, 255], [242, 242, 243], [255, 255, 255]]
  ]) {
    await navigate(`mono-gallery-${variant}`);
    const colors = await readColors();
    const layout = await readLayout();
    report.cases[variant] = { colors, layout };
    assert.deepEqual(colors.page, page);
    assert.deepEqual(colors.card, card);
    assert.deepEqual(colors.stage, stage);
    assert.deepEqual(colors.raised, raised);
    assert.deepEqual(colors.cardBackground, card);
    assert.deepEqual(colors.buttonBackground, variant === "dark" ? [168, 154, 245] : [87, 68, 196]);
    assert.equal(colors.cardBackdrop, "none");
    assert.equal(colors.cardImage, "none");
    assert.equal(colors.buttonImage, "none");
    for (const item of ["heading", "secondary", "tertiary", "button"]) {
      assert(colors[item] >= 4.5, `${variant} ${item} contrast ${colors[item]} is below 4.5:1`);
    }
    assert(colors.navigationIcon >= 3, `${variant} navigation icon contrast is below 3:1`);
    assertFits(layout);
    assert.equal(await evaluate((selector) => getComputedStyle(document.querySelector(selector)).minHeight, primaryButton), "32px");
    await screenshot(`mono-gallery-${variant}`);
    report.cases[variant].hover = {
      button: await checkHover(primaryButton),
      card: await checkHover(actionCard, variant === "dark" ? "mono-gallery-module-hover" : undefined)
    };
  }

  report.cases.desktopSwitches = await checkSwitches(false);

  await preferences([{ name: "prefers-color-scheme", value: "light" }]);
  await navigate("mono-gallery");
  assert.deepEqual((await readColors()).page, [250, 250, 250]);
  await preferences([{ name: "prefers-color-scheme", value: "dark" }]);
  assert.deepEqual((await readColors()).page, [11, 11, 12]);
  assert.equal(await evaluate(() => document.documentElement.dataset.effect), "mono-gallery");
  report.cases.system = "Root effect held constant across light and dark preferences";

  for (const scale of [1.25, 1.5]) {
    await emulate(960, 800, scale);
    const layout = await readLayout();
    report.cases[`desktop960Density${scale}`] = layout;
    assertFits(layout);
  }

  await emulate(1440, 1000);
  await preferences([{ name: "prefers-reduced-motion", value: "reduce" }]);
  await navigate("mono-gallery-dark");
  for (const selector of [primaryButton, actionCard]) {
    await movePointer(selector);
    const reduced = await readInteraction(selector);
    assert(!reduced.lit && reduced.image === "none" && reduced.transform === "none",
      `Reduced motion retained hover lift or spotlight: ${JSON.stringify(reduced)}`);
  }
  await movePointer();
  const focusPath = [];
  for (let attempt = 0; attempt < 40; attempt++) {
    await key("Tab", 9);
    const focus = await evaluate((selector) => {
      const item = document.activeElement;
      const style = getComputedStyle(item);
      return {
        label: item.getAttribute("aria-label") || item.textContent?.trim().slice(0, 30),
        target: item.matches(selector), visible: item.matches(":focus-visible"),
        outline: style.outlineStyle, width: style.outlineWidth
      };
    }, primaryButton);
    focusPath.push(focus.label);
    if (focus.target) {
      assert(focus.visible && focus.outline === "solid" && Number.parseFloat(focus.width) >= 2,
        `Keyboard focus ring is missing: ${JSON.stringify(focus)}`);
      break;
    }
  }
  assert(await evaluate((selector) => document.activeElement.matches(selector), primaryButton), "Tab could not reach the search button");
  await key("Enter", 13);
  await waitForSelector(".search-input-wrap input");
  const motion = await evaluate(() => {
    const durations = [...document.querySelectorAll(".search-page *")].flatMap((element) => {
      const style = getComputedStyle(element);
      return [style.animationDuration, style.transitionDuration].flatMap((value) => value.split(",").map(Number.parseFloat));
    });
    return Math.max(0, ...durations);
  });
  assert(motion <= 0.0001, `Reduced motion retained transitions or animations: ${motion}s`);
  report.cases.keyboard = { focusPath, enteredSearch: true, reducedMotionDuration: motion };

  await evaluate(() => document.querySelector(".search-input-wrap input").focus());
  await send("Input.insertText", { text: "RedScope" });
  const row = '.result-grid-row[aria-haspopup="menu"]';
  const menu = '.search-context-menu[role="menu"]';
  const menuItem = `${menu} [role="menuitem"]:not(:disabled)`;
  await waitForSelector(row);
  await evaluate((selector) => document.querySelector(selector).focus(), row);
  await key("F10", 121, 8);
  await waitForSelector(menu);
  const menuFocus = () => evaluate((selector) => {
    const items = [...document.querySelectorAll(selector)];
    return { index: items.indexOf(document.activeElement), count: items.length };
  }, menuItem);
  const initial = await menuFocus();
  assert(initial.index >= 0 && initial.count > 1, "Opening results menu must focus an enabled item");
  await key("ArrowDown", 40);
  assert.equal((await menuFocus()).index, (initial.index + 1) % initial.count);
  await key("End", 35);
  assert.equal((await menuFocus()).index, initial.count - 1);
  await key("Home", 36);
  assert.equal((await menuFocus()).index, 0);
  await key("Escape", 27);
  await until(() => evaluate((selector) => !document.querySelector(selector), menu), "Escape to close context menu");
  assert(await evaluate((selector) => document.activeElement.matches(selector), row), "Menu must return focus to the result");
  report.cases.keyboard.resultMenu = "Shift+F10, ArrowDown, End, Home, Escape and restored focus";

  await key("F10", 121, 8);
  await waitForSelector(menu);
  await evaluate((selector) => {
    const propertyItem = [...document.querySelectorAll(selector)].find((item) =>
      ["属性", "Properties"].includes(item.querySelector("span")?.textContent.trim()));
    propertyItem.focus();
  }, menuItem);
  await key("Enter", 13);
  const dialog = '.path-properties-dialog[role="dialog"]';
  await waitForSelector(`${dialog} .path-properties-metrics`);
  const dialogFocus = () => evaluate((selector) => {
    const container = document.querySelector(selector);
    const controls = [...container.querySelectorAll("button, input, select, textarea, a[href], summary, [tabindex]")]
      .filter((item) => item.tabIndex >= 0 && !item.matches(":disabled") && item.checkVisibility({ visibilityProperty: true }));
    return { index: controls.indexOf(document.activeElement), count: controls.length };
  }, dialog);
  const dialogStart = await dialogFocus();
  assert.equal(dialogStart.index, 0, "Properties dialog must focus its first control");
  await key("Tab", 9, 8);
  assert.equal((await dialogFocus()).index, dialogStart.count - 1, "Shift+Tab must wrap to the last dialog control");
  await key("Tab", 9);
  assert.equal((await dialogFocus()).index, 0, "Tab must wrap to the first dialog control");
  await key("Escape", 27);
  await until(() => evaluate((selector) => !document.querySelector(selector), dialog), "Escape to close properties dialog");
  assert(await evaluate((selector) => document.activeElement.matches(selector), row), "Dialog must return focus to the result");
  report.cases.keyboard.propertiesDialog = "Enter, Shift+Tab/Tab loop, Escape and restored focus";

  await emulate(390, 844, 2, true);
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await preferences([{ name: "prefers-color-scheme", value: "dark" }]);
  await navigate("mono-gallery");
  assert(await evaluate(() => matchMedia("(pointer: coarse)").matches));
  const idleTouchButton = await readInteraction(primaryButton);
  assert(idleTouchButton.height >= 48, `Primary touch button is smaller than 48 CSS px: ${idleTouchButton.height}`);
  const touchPoint = await pointerPosition(primaryButton);
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [touchPoint] });
  await send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  await until(async () => {
    const current = await readInteraction(primaryButton);
    return !current.lit && current.background === idleTouchButton.background &&
      current.image === idleTouchButton.image && current.transform === idleTouchButton.transform;
  }, "Touch cancellation to clear press effects without persistent hover");
  report.cases.touchSwitches = await checkSwitches(true);
  await navigate("mono-gallery");
  for (const scale of [0.85, 1, 1.3]) {
    await evaluate((value) => document.documentElement.style.setProperty("--text-scale", String(value)), scale);
    const layout = await readLayout();
    report.cases[`narrowBrowserTextScale${scale}`] = layout;
    assertFits(layout);
    assert.equal(layout.textScale, String(scale));
  }
  await screenshot("mono-gallery-mobile-web-1.3x");
  assert.deepEqual(report.runtimeErrors, []);
  report.ok = true;
  console.log(`Mono Gallery smoke passed. Screenshots and results saved to ${output}`);
} catch (error) {
  report.error = error.message;
  throw error;
} finally {
  await writeFile(path.join(output, "smoke-results.json"), `${JSON.stringify(report, null, 2)}\n`);
  if (socket?.readyState === WebSocket.OPEN) {
    const closed = once(socket, "close");
    socket.send(JSON.stringify({ id: ++sequence, method: "Browser.close" }));
    await Promise.race([closed, delay(2_000)]);
    socket.close();
  }
  if (browser.exitCode === null && browser.signalCode === null) browser.kill();
  await Promise.race([browserExit, delay(3_000)]);
  assert.equal(path.dirname(profile), tempRoot);
  await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
}
