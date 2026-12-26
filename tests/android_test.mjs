// Uses the installed app on an Android emulator: opens a PDF from another app, runs tools, checks the files on the phone's disk.
// node tests/android_test.mjs phone|tablet   (needs: npm i --no-save playwright @playwright/test)
import { _android } from "playwright";
import { expect as base } from "@playwright/test";
const expect = base.configure({ timeout: 40000 }); // the emulator is slow
import { execFileSync, spawnSync } from "node:child_process";
import { writeFileSync, readFileSync, statSync } from "node:fs";
import assert from "node:assert";
const K = process.argv[2], PKG = "com.huntpdf.app", ACT = `${PKG}/.MainActivity`;
const adb = (...a) => spawnSync("adb", a, { encoding: "utf8", maxBuffer: 1e8 }).stdout;
const adbBin = (...a) => execFileSync("adb", a, { maxBuffer: 2e8 });
const pull = (n) => adbBin("exec-out", `run-as ${PKG} sh -c 'cat files/HuntPDF/${n.replaceAll(" ", "?")}'`);
const shot = (n) => writeFileSync(`shots/${K}-${n}.png`, adbBin("exec-out", "screencap", "-p"));
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const back = async (s = 1.2) => { adb("shell", "input", "keyevent", "4"); await wait(s); };
const say = (...a) => console.log("•", ...a);
let [device] = await _android.devices({ omitDriverInstall: true });
const attach = async () => { const v = await device.webView({ pkg: PKG }, { timeout: 60000 }); const p = await v.page(); p.setDefaultTimeout(40000); return p; };
const top = (p) => p.locator(".layer-view:not([hidden])");
const button = (l, name, exact = false) => l.getByRole("button", { name, exact });

adb("push", "samples/alpha.pdf", "/sdcard/Download/alpha.pdf"); adb("push", "samples/scan.pdf", "/sdcard/Download/scan.pdf");
adb("shell", "content", "call", "--uri", "content://media", "--method", "scan_volume", "--arg", "external_primary"); await wait(4);
const ids = Object.fromEntries([...adb("shell", "content", "query", "--uri", "content://media/external/file", "--projection", "_id:_display_name").matchAll(/_id=(\d+), _display_name=(\S+)/g)].map((m) => [m[2], m[1]]));
const openWith = (name, action = "VIEW") => { const u = `content://media/external/file/${ids[name]}`; say(adb("shell", "am", "start", "-W", "-a", `android.intent.action.${action}`, "-t", "application/pdf", ...(action === "VIEW" ? ["-d", u] : ["-d", u, "--eu", "android.intent.extra.STREAM", u]), "--grant-read-uri-permission", "-n", ACT).replace(/\s+/g, " ")); };
const activities = () => adb("shell", "dumpsys", "activity", "activities").split("\n").filter((l) => /ResumedActivity|mFocusedApp/i.test(l)).join(" ");

let p;
try {
  adb("shell", "am", "start", "-W", "-n", ACT); p = await attach(); await p.waitForSelector(".hero"); await wait(3); shot("01-home");
  say(await p.evaluate(() => navigator.userAgent.match(/Chrome\/\S+/)[0] + " screen " + innerWidth + "x" + innerHeight));
  const y = await p.evaluate(() => document.querySelector(".brand").getBoundingClientRect().top + screen.height * 0); say("title starts at", y);
  { // 1.9: the phone's own voice reads aloud, starts, ends and stops; the microphone is only in the PDF chat
    const v = await p.evaluate(async () => { const D = window.Capacitor.Plugins.HuntDevice, sl = (s) => new Promise((r) => setTimeout(r, s * 1000)), slow = (x, s, n) => Promise.race([x, sl(s).then(() => { throw new Error(n + ": no answer in " + s + " s"); })]);
      const has = await slow(D.canSpeak({ lang: "en-US" }), 40, "canSpeak"); if (!has.ok) return { has: false }; const t = Date.now(); await slow(D.speak({ text: "Hello from HuntPDF", lang: "en-US" }), 60, "speak"); const one = Date.now() - t;
      const long = D.speak({ text: "This is a long sentence that must stop at once when somebody presses stop. ".repeat(10), lang: "en-US" }); await sl(1); const u = Date.now(); await D.stopSpeaking(); await slow(long, 10, "stop"); return { has: true, one, stop: Date.now() - u, hear: (await D.canHear({ lang: "en-US" })).ok }; });
    say("reading voice", JSON.stringify(v)); assert.equal(await p.locator(".search button").count(), 0, "no microphone in the search box"); }
  adb("shell", "am", "force-stop", PKG); await wait(2);

  openWith("alpha.pdf"); p = await attach(); await p.waitForSelector("canvas[data-ready]"); await expect(top(p).locator(".bar h1")).toHaveText("alpha.pdf"); await wait(2); shot("02-open-with"); say("opens a PDF from another app");
  await button(top(p), "Compress").click(); await top(p).locator(".foot .btn").click(); await expect(top(p).locator(".result h2").first()).toHaveText("Your file is ready"); await wait(1); shot("03-done");

  openWith("scan.pdf", "SEND"); await expect(top(p).locator(".bar h1")).toHaveText("scan.pdf"); say("takes a PDF shared from another app while open");
  await button(top(p), "Compress").click(); await top(p).locator(".foot .btn").click(); await expect(top(p).locator(".result h2").first()).toHaveText("Your file is ready", { timeout: 90000 });
  const list = adb("shell", "run-as", PKG, "ls", "-l", "files/HuntPDF"); say(list); assert(/scan small.pdf/.test(list) && /alpha small.pdf/.test(list));
  const data = pull("scan small.pdf"); assert(data.length < statSync("samples/scan.pdf").size * 0.6, "compress did nothing"); writeFileSync("from-phone.pdf", data);
  const q = spawnSync("qpdf", ["--check", "from-phone.pdf"], { encoding: "utf8" }); assert.equal(q.status, 0, q.stdout + q.stderr); say("file on the phone is a valid PDF:", data.length, "bytes, was", statSync("samples/scan.pdf").size);

  await button(top(p), "Save", true).click(); await wait(5); shot("04-save"); assert(/documentsui/.test(activities()), activities()); 
  adb("shell", "uiautomator", "dump", "/sdcard/ui.xml"); const ui = adb("shell", "cat", "/sdcard/ui.xml"), m = [...ui.matchAll(/<node [^>]*>/g)].map((x) => x[0]).find((x) => /text="save"/i.test(x)), r = m && m.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number);
  assert(r, "no Save button in: " + ui.slice(0, 600)); adb("shell", "input", "tap", String((r[0] + r[2]) / 2), String((r[1] + r[3]) / 2)); await expect(top(p)).toContainText("Saved to your device."); say("Save works:", adb("shell", "ls -l /sdcard/Download").split("\n").filter((l) => /small/.test(l)).join());
  for (let i = 0; i < 4 && /documentsui/.test(activities()); i++) await back(2);
  await button(top(p), "Print").click(); await wait(8); shot("05-print"); assert(/printspooler/.test(activities()), activities()); say("Print window opens");
  for (let i = 0; i < 4 && /printspooler/.test(activities()); i++) await back(2);
  await button(top(p), "Share", true).click(); await wait(5); shot("06-share"); assert(/chooser|resolver/i.test(activities()), activities()); say("Share window opens");
  for (let i = 0; i < 4 && !activities().includes(PKG); i++) await back(2);

  await button(top(p), "Sign PDF").click(); await p.waitForSelector(".sigpad canvas"); await p.locator(".seg label", { hasText: "Type" }).click(); await p.locator("#signame").fill("Sara Example"); await button(p, "Add signature").click(); await p.waitForSelector(".mk.image"); await wait(1.5); shot("07-sign");
  await button(top(p), "Save", true).click(); await expect(top(p).locator(".result h2").first()).toHaveText("Your file is ready"); say("signing works");

  for (let i = 0; i < 14 && (await p.locator(".layer-view").count()); i++) { await back(); if (await p.locator(".sheet .btn.red").count()) await p.locator(".sheet .btn.red").click(); }
  assert.equal(await p.locator(".layer-view").count(), 0, "back button did not reach Home"); say("back button walks home");
  await p.locator('[data-tab="files"]').click(); await wait(1); shot("08-files"); await p.locator('[data-tab="tools"]').click(); await wait(1); shot("09-tools");

  adb("shell", "am", "force-stop", PKG); await wait(2); adb("shell", "am", "start", "-W", "-n", ACT); p = await attach(); await expect(p.locator(".files .row")).toHaveCount(3); say("files are still there after closing the app"); await wait(2); shot("10-home-files");

  { // aeroplane mode: the tools on the device must still work, and a server tool must say why it cannot
    adb("shell", "cmd", "connectivity", "airplane-mode", "enable"); adb("shell", "svc", "wifi", "disable"); adb("shell", "svc", "data", "disable"); await wait(5); say("aeroplane mode:", adb("shell", "cmd", "connectivity", "airplane-mode").trim());
    adb("shell", "am", "force-stop", PKG); await wait(1); adb("shell", "am", "start", "-W", "-n", ACT); p = await attach(); await p.waitForSelector(".hero");
    const run = async (tool, ok) => { for (let i = 0; i < 6 && (await p.locator(".layer-view").count()); i++) { await top(p).locator(".bar .icon-btn").first().click(); await wait(0.6); if (await p.locator(".sheet .btn.red").count()) { await p.locator(".sheet .btn.red").click(); await wait(0.6); } } await p.locator('[data-tab="tools"]').click(); await p.locator(".tabs-view .row", { has: p.locator("b", { hasText: new RegExp(`^${tool}$`) }) }).first().click(); await button(top(p), "Choose from My files").click(); await p.locator(".sheet .row", { hasText: "alpha small.pdf" }).first().click(); if (!ok) return; await top(p).locator(".foot .btn").click(); await top(p).locator(`${ok}, .error`).first().waitFor({ timeout: 90000 }); return top(p).locator(`${ok}, .error`).first().innerText(); };
    for (const [t, ok] of [["Page numbers", ".result"], ["PDF to JPG", ".result"], ["PDF to text", ".text-out"]]) { const r = await run(t, ok); assert(!(await top(p).locator(".error").count()), `${t} offline: ${r}`); say("works without internet:", t); }
    { // the scanner cleans photos without internet too: one tilted page, one lying on its side
      const pics = ["tilted", "sideways"].map((n) => readFileSync(`tests/scans/${n}.jpg`).toString("base64"));
      await p.evaluate((l) => { HTMLInputElement.prototype.click = function () { if (this.type !== "file") return; const t = new DataTransfer(); l.forEach((b, i) => t.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], `p${i}.jpg`, { type: "image/jpeg" }))); this.files = t.files; this.dispatchEvent(new Event("change", { bubbles: true })); }; }, pics);
      for (let i = 0; i < 6 && (await p.locator(".layer-view").count()); i++) { await top(p).locator(".bar .icon-btn").first().click(); await wait(0.6); if (await p.locator(".sheet .btn.red").count()) { await p.locator(".sheet .btn.red").click(); await wait(0.6); } } await p.locator(".scan-btn").click(); await wait(8); for (let i = 0; i < 4 && !activities().includes(PKG + "/.MainActivity"); i++) await back(2);
      const t = Date.now(); if (!(await top(p).locator("figure").count())) await button(top(p), "Use photos I already have").click(); await expect(top(p).locator("figure")).toHaveCount(2); await expect(top(p).locator("figure.busy")).toHaveCount(0, { timeout: 180000 });
      const shape = await top(p).locator("figure img").evaluateAll((l) => l.map((x) => (x.naturalWidth / x.naturalHeight).toFixed(2))), s = Math.round((Date.now() - t) / 1000); await wait(1); shot("14-scan"); assert.deepEqual(shape, ["0.71", "1.41"]);
      await top(p).locator(".foot .btn").click(); await expect(top(p).locator(".result h2").first()).toHaveText("Your file is ready", { timeout: 120000 }); say(`scanner cleans photos offline: 2 pages in ${s} s, one upright, one landscape`);
    }
    const r = await run("PDF to Word", ".result"); assert(/No internet connection/.test(r), r); shot("13-offline"); say("server tool offline says:", r.replace(/\n/g, " "));
    adb("shell", "cmd", "connectivity", "airplane-mode", "disable"); adb("shell", "svc", "wifi", "enable"); adb("shell", "svc", "data", "enable"); await wait(12);
  }
  if (K === "phone") { // the real HuntPDF server, once per run
    const live = async (tool, file, done) => {
      await p.evaluate(() => location.reload()); await wait(3); await p.waitForSelector(".hero"); await p.getByPlaceholder("Find a tool").fill(tool); await p.locator(".row", { hasText: tool }).first().click();
      if (tool.startsWith("AI")) await button(p, "Agree and continue").click();
      await button(top(p), "Choose from My files").click(); await p.locator(".sheet .row", { hasText: file }).first().click(); await top(p).locator(".foot .btn").click(); await top(p).locator(`${done}, .error`).first().waitFor({ timeout: 180000 });
      assert.equal(await top(p).locator(".error").count(), 0, `${tool}: ` + (await top(p).locator(".error").allInnerTexts()));
    };
    await live("PDF to Word", "alpha small.pdf", ".result"); shot("11-word"); await live("Scan to searchable PDF", "scan small.pdf", ".result"); await live("Photo to text", "alpha small.pdf", ".text-out");
    const t = await top(p).locator(".text-out").innerText(); assert(t.includes("Alpha page 3"), t.slice(0, 300)); say("OCR read:", t.slice(0, 50).replace(/\n/g, " "));
    await live("AI summary", "alpha small.pdf", ".text-out"); shot("12-ai"); say("AI wrote:", (await top(p).locator(".text-out").innerText()).slice(0, 120).replace(/\n/g, " "));
    for (const n of ["alpha small.docx", "scan small searchable.pdf"]) { const d = pull(n); assert(d.length > 2000 && /^(PK|%P)/.test(d.subarray(0, 2).toString("latin1")), n); say("live server result:", n, d.length); }
  }
  { // last, because it restarts Android: the app follows the language of the phone
    adb("root"); await wait(3); adb("wait-for-device");
    for (const [l, tag] of K === "phone" ? [["ar-AE", "ar"], ["es-MX", "es-MX"], ["zh-Hant-TW", "zh-Hant"], ["ur-PK", "ur"]] : [["fr-FR", "fr"], ["pt-BR", "pt-BR"]]) {
      adb("shell", "am", "force-stop", PKG); adb("shell", "setprop", "persist.sys.locale", l); adb("shell", "settings", "put", "system", "system_locales", l); adb("shell", "stop"); await wait(3); adb("shell", "setprop", "sys.boot_completed", "0"); adb("shell", "start");
      for (let i = 0; i < 60 && adb("shell", "getprop", "sys.boot_completed").trim() !== "1"; i++) await wait(3); await wait(12); adb("shell", "input", "keyevent", "82"); [device] = await _android.devices({ omitDriverInstall: true });
      let got, dir, h;
      for (let t = 1; ; t++) try { // Android may restart the app once more while it is still settling into the new language
        adb("shell", "am", "start", "-W", "-n", ACT); p = await attach(); await p.waitForSelector(".hero"); await wait(2); shot("lang-" + l);
        [got, dir, h] = await p.evaluate(() => [document.documentElement.lang, document.documentElement.dir, document.querySelector("h2").innerText]); break;
      } catch (e) { if (t === 8) throw e; adb("shell", "am", "force-stop", PKG); await wait(15); [device] = await _android.devices({ omitDriverInstall: true }); }
      assert.equal(got, tag, `phone ${l}`); say("phone set to", l, "-> app opens in", got, dir + ":", h);
    }
  }
  console.log("ANDROID", K, "PASSED"); process.exit(0);
} catch (e) { console.log("FAILED", K, String(e?.stack || e).slice(0, 1800)); try { shot("99-failed"); if (p) say("screen says:", (await p.locator("body").innerText()).slice(0, 500)); } catch { /* the app is gone */ } console.log(activities()); process.exit(1); }
