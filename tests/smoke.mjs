// Smoke test: opens index.html in headless Chrome and uses it like a person would.
// Usage: node tests/smoke.mjs [page.html] [screenshot folder]
// Needs Node 22 or newer and Chrome. Set CHROME to the browser's path if it is not found.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const page = pathToFileURL(path.resolve(process.argv[2] || path.join(here, "..", "index.html"))).href;
const shots = process.argv[3];
const chromePath = process.env.CHROME || [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"
].find(p => fs.existsSync(p));
if (!chromePath) throw new Error("Chrome not found. Set CHROME to its path.");

const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, ok) => {
  results.push(ok === true);
  console.log(`${ok === true ? "ok  " : "FAIL"} ${name}${ok === true ? "" : ` (got ${JSON.stringify(ok)})`}`);
};

async function openBrowser() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "tallylane-test-"));
  const args = ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--window-size=1280,900", "about:blank"];
  if (process.env.CI) args.unshift("--no-sandbox");
  const chrome = spawn(chromePath, args, { stdio: "ignore" });
  let port;
  for (let i = 0; i < 150 && !port; i++) {
    await sleep(100);
    try { port = fs.readFileSync(path.join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]; } catch {}
  }
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const socket = new WebSocket(targets.find(t => t.type === "page").webSocketDebuggerUrl);
  await new Promise(r => { socket.onopen = r; });

  let id = 0;
  const waiting = new Map(), errors = [], requests = [];
  socket.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id) { waiting.get(d.id)(d); waiting.delete(d.id); }
    else if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description);
    else if (d.method === "Log.entryAdded" && d.params.entry.level === "error") errors.push(d.params.entry.text);
    else if (d.method === "Network.requestWillBeSent" && !/^(file|data|blob|about):/.test(d.params.request.url)) requests.push(d.params.request.url);
  };
  const send = (method, params = {}) => new Promise(r => { waiting.set(++id, r); socket.send(JSON.stringify({ id, method, params })); });
  const run = async expression => {
    const { result } = await send("Runtime.evaluate", { expression: expression.includes("await sent") ? `(async () => ${expression})()` : expression, returnByValue: true, awaitPromise: true });
    return result.exceptionDetails ? `error: ${result.exceptionDetails.exception?.description}` : result.result.value;
  };
  const mouse = async (x, y, press) => {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    if (press) for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  };
  const click = async selector => {
    const at = await run(`(async () => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: "center", behavior: "instant" });
      await new Promise(r => setTimeout(r, 250));
      const b = el.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2;
      return el.contains(document.elementFromPoint(x, y)) ? [x, y] : null;
    })()`);
    if (!at) { check(`can click ${selector}`, false); return; }
    await mouse(...at, true);
    await sleep(120);
  };
  const load = async () => { await send("Page.navigate", { url: page }); await sleep(900); };
  const close = async () => { chrome.kill(); await sleep(300); fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); };
  for (const domain of ["Runtime", "Page", "Network", "Log"]) await send(`${domain}.enable`);
  const shot = async name => {
    if (!shots) return;
    fs.mkdirSync(shots, { recursive: true });
    const d = await send("Page.captureScreenshot");
    fs.writeFileSync(path.join(shots, `${name}.png`), Buffer.from(d.result.data, "base64"));
  };
  return { send, run, mouse, click, load, close, shot, errors, requests };
}

async function suite(size, width, height, mobile) {
  const b = await openBrowser();
  const { run, click, load, shot } = b;
  const t = async (name, expression) => check(`${size}: ${name}`, await run(expression));
  try {
    await b.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
    await load();

    // Planner
    await t("every exercise is complete", `Object.values(EXERCISES).every(e => e.length === 6 && MUSCLES[e[1]] && (!e[2] || MUSCLES[e[2]]) && FIT_GEAR[e[3]] && setsOf(Object.keys(EXERCISES).find(k => EXERCISES[k] === e)) > 0)`);
    await t("every muscle has 2 exercises without equipment", `Object.keys(MUSCLES).every(m => exercisesFor(m).length >= 2)`);
    const count = await run(`document.querySelectorAll(".fit-muscle").length`);
    const wrong = [];
    await run(`fitEl("fit-figures").scrollIntoView({ block: "center", behavior: "instant" })`);
    await sleep(400);
    for (let i = 0; i < count; i++) {
      const [x, y, want] = await run(`(() => {
        const p = document.querySelectorAll(".fit-muscle")[${i}], box = p.getBBox(), m = p.getScreenCTM();
        for (let v = .4; v < .9; v += .05) for (let u = .3; u < .9; u += .1) {
          const pt = new DOMPoint(box.x + box.width * u, box.y + box.height * v);
          const s = pt.matrixTransform(m);
          if (p.isPointInFill(pt) && document.elementFromPoint(s.x, s.y) === p) return [s.x, s.y, p.dataset.muscle];
        }
        return [0, 0, "unreachable"];
      })()`);
      await b.mouse(x, y, true);
      const got = await run(`fitness.muscles.join()`);
      if (got !== want) wrong.push([want, got]);
      if (i === 0) await sleep(150);
      if (i === 0) await t("hover card", `fitEl("fit-tip").hidden === false && fitEl("fit-tip").textContent.startsWith(MUSCLES["${want}"])`);
      await run(`fitness.muscles = []; saveFitness()`);
    }
    check(`${size}: all ${count} body parts pick the right muscle`, wrong.length === 0 || wrong);
    await click('[data-fit-key="m-chest"]');
    await t("muscle list picks and keeps focus", `fitness.muscles.join() === "chest" && document.activeElement.dataset.fitKey === "m-chest"`);
    await click('[data-fit-key="m-quads"]');
    await click("#fit-fill");
    await t("fill adds two per muscle", `fitness.plan[fitDay].join() === "pushup,inclinepushup,squat,lunge" && fitEl("fit-fill").disabled`);
    await click('[data-fit-key="g-gym"]');
    await click('[data-fit-key="e-machinepress"]');
    await t("gym exercise added", `fitness.plan[fitDay].includes("machinepress")`);
    await click('[data-fit-key="r-machinepress"]');
    await click('[data-fit-key="s-pushup-2"]');
    await t("ticking set 2 marks two sets and starts the rest timer", `fitEl("fit-plan-count").textContent === "2 of 12 sets done" && !fitEl("fit-rest").hidden && /^0?0:5\\d|0?1:00$/.test(fitEl("fit-rest-left").textContent)`);
    await run(`restEnds = Date.now() + 200`);
    await sleep(700);
    await t("rest timer ends", `fitEl("fit-rest").hidden && restTimer === null`);
    await click('[data-fit-key="s-pushup-3"]');
    await click("#fit-rest-skip");
    await t("skip stops the rest", `fitEl("fit-rest").hidden`);
    await click('[data-fit-key="n-pushup"]');
    await b.send("Input.insertText", { text: "12 reps" });
    await t("note keeps focus", `document.activeElement.dataset.fitKey === "n-pushup" && fitness.notes.pushup === "12 reps"`);
    await t("strip shows progress", `fitEl("today-fit-text").textContent === "1 of 4 done"`);
    await load();
    await t("planner survives a reload", `fitEl("today-fit-text").textContent === "1 of 4 done" && document.querySelector('[data-fit-key="n-pushup"]').value === "12 reps" && document.querySelectorAll(".fit-set.active").length === 3`);
    await t("nothing is cut off", `(() => {
      const c = fitEl("card-fitness").getBoundingClientRect();
      return document.documentElement.scrollWidth <= innerWidth && [...fitEl("card-fitness").querySelectorAll("button, li, h3, svg, input")]
        .every(e => { const r = e.getBoundingClientRect(); return !r.width || (r.left >= c.left - 1 && r.right <= c.right + 1); });
    })()`);
    for (const mode of ["light", "dark"]) {
      await run(`themeState.mode = "${mode}"; applyTheme(); fitness.muscles = ["chest"]; saveFitness(); fitEl("card-fitness").scrollIntoView({ behavior: "instant" })`);
      await sleep(400);
      await shot(`${size}-${mode}-planner`);
      await run(`fitEl("fit-plan").scrollIntoView({ behavior: "instant" })`);
      await sleep(300);
      await shot(`${size}-${mode}-plan`);
    }
    await click("#fit-clear");
    await sleep(200);
    await click("#confirm-yes");
    await sleep(200);
    await t("clear day", `fitness.plan[fitDay].length === 0 && fitEl("today-fit-text").textContent === "Plan your week"`);
    await t("old save format is upgraded", `(() => { const f = cleanFitness({ done: { "2026-01-01": ["squat", "nope"] } }); return JSON.stringify(f.sets) === '{"2026-01-01":{"squat":3}}'; })()`);
    for (const bad of ["[]", "5", '"x"', "null", '{"plan":[["squat","nope","constructor"]],"muscles":["toString"],"gear":"toString","sets":{"2026-01-01":{"squat":99,"x":1},"y":3},"notes":{"squat":5},"rest":"1"}']) {
      await run(`localStorage.setItem("dash_fitness_v1", ${JSON.stringify(bad)})`);
      await load();
      await t(`damaged planner save ${bad.slice(0, 12)}`, `fitness.gear === "none" && fitness.rest === 60 && !fitness.muscles.length && fitness.plan[0].every(x => x === "squat") && Object.values(fitness.sets).every(d => Object.values(d).every(n => n === 3)) && document.querySelectorAll(".fit-day").length === 7`);
    }

    // Chess
    await click('.chess-sq[aria-label^="e2"]');
    await click('.chess-sq[aria-label^="e4"]');
    await sleep(4000);
    await t("chess: move and bot reply", `chessHistory.length === 2 && chessState.turn === "w"`);
    await load();
    await t("chess: game survives a reload", `chessHistory.length === 2`);

    // Lessons
    await click("#subtab-laws");
    await t("lessons: all 40 shown", `document.querySelectorAll(".law-item-card").length === 40`);
    await click("#laws-search");
    await b.send("Input.insertText", { text: "messy version" });
    await sleep(200);
    await t("lessons: search", `document.querySelectorAll(".law-item-card").length === 1`);

    // Timer, agenda, diary
    await run(`setCustomDuration(1, "t", false)`);
    await click("#timer-start-pause");
    await sleep(1700);
    await t("timer finishes", `timerSubstateEl.textContent === "Complete"`);
    await run(`(() => { const box = document.querySelector("#card-diary textarea"); box.value = "<b>hello</b>"; box.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await sleep(900);
    await t("diary saves", `Object.values(JSON.parse(localStorage.getItem("dash_diary")))[0].text === "<b>hello</b>"`);

    // Backup and delete
    await run(`fitness.plan[1] = ["squat"]; fitness.notes.squat = "10 kg"; saveFitness();
      window.saved = JSON.stringify({ app: "workspace", version: 1, data: Object.fromEntries(Object.keys(BACKUP_CLEANERS).map(k => [k, store.get(k, null)]).filter(([, v]) => v !== null)) });
      sessionStorage.setItem("saved", window.saved)`);
    await click("#data-delete");
    await sleep(200);
    await click("#confirm-yes");
    await sleep(1000);
    await t("delete removes everything", `!Object.values(fitness.plan).flat().length && !localStorage.getItem("dash_diary")`);
    await run(`restoreBackup(sessionStorage.getItem("saved")); 1`);
    await sleep(200);
    await click("#confirm-yes");
    await sleep(1000);
    await t("restore brings it back", `fitness.plan[1].join() === "squat" && fitness.notes.squat === "10 kg" && chessHistory.length === 2 && !!localStorage.getItem("dash_diary")`);
    await run(`window.sent = []; URL.createObjectURL = b => { sent.push(b); return "blob:x"; }; HTMLAnchorElement.prototype.click = function () { sent.push(this.download); }`);
    await click("#backup-save");
    await t("backup file", `sent[1].startsWith("tallylane-backup-") && JSON.parse(await sent[0].text()).data.dash_fitness_v1.notes.squat === "10 kg"`);
    await run(`document.getElementById("export-diary").click()`);
    await t("diary file", `sent[3].startsWith("diary-") && (await sent[2].text()).includes("<b>hello</b>")`);
    // Colors: every choice stays readable, and the ready-made ones work from the keyboard
    await t("any accent is readable in both modes", `(() => {
      const kept = structuredClone(themeState), bad = [];
      for (const mode of ["light", "dark"]) for (let r = 0; r < 256; r += 51) for (let g = 0; g < 256; g += 51) for (let b = 0; b < 256; b += 51) {
        themeState = { mode, rgb: { r, g, b } };
        if (contrast(getAdaptiveAccentRgb(), mode === "dark" ? { r: 30, g: 34, b: 42 } : { r: 238, g: 240, b: 243 }) < 4.5) bad.push([mode, r, g, b].join());
      }
      themeState = kept;
      return bad.length === 0 || bad.slice(0, 5);
    })()`);
    await click("#theme-drawer-btn");
    await sleep(500);
    await click("#color-trigger");
    await run(`document.querySelector('.color-preset[title="Coral"]').focus()`);
    await b.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
    await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await t("a ready-made color is saved", `JSON.parse(localStorage.getItem("dash_theme_v7")).rgb.g === 107 && document.activeElement.getAttribute("aria-pressed") === "true"`);
    await t("the color menu fits the screen", `(() => { const r = document.getElementById("color-popover").getBoundingClientRect(); return (r.left >= 0 && r.right <= innerWidth) || [r.left, r.right]; })()`);
    await shot(`${size}-colors`);
    for (const w of size === "phone" ? [320, 430] : [768, 961, 1600]) {
      await b.send("Emulation.setDeviceMetricsOverride", { width: w, height, deviceScaleFactor: 1, mobile });
      await sleep(300);
      await t(`the color menu fits at ${w} wide`, `(() => { const r = document.getElementById("color-popover").getBoundingClientRect(); return (r.width > 0 && r.left >= 0 && r.right <= innerWidth) || [r.left, r.right]; })()`);
    }
    await b.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
    await run(`closeAllDrawers()`);
    await click("#privacy-open");
    await t("the Go license is included", `document.querySelector(".license-text").textContent.includes("The Go Authors")`);
    await t("privacy and terms open", `document.getElementById("privacy-dialog").open`);
    await t("phone back button closes it", `phoneBack() === true && phoneBack() === false`);
    await run(`window.scrollTo({ top: 0, behavior: "instant" })`);
    await sleep(300);
    await shot(`${size}-top`);
    check(`${size}: no network requests`, b.requests.length === 0 || b.requests);
    check(`${size}: no errors`, b.errors.length === 0 || b.errors);
  } finally {
    await b.close();
  }
}

const giveUp = setTimeout(() => { console.log("FAIL took too long"); process.exit(1); }, 110000);
await Promise.all([suite("desktop", 1280, 900, false), suite("phone", 375, 812, true)]);
clearTimeout(giveUp);
const failed = results.filter(ok => !ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
