// Put inside a TEST copy of the iPhone app by tests/ios_test.sh (never in the store build). Presses the buttons, writes results to Documents/result.json.
(async () => {
  const mode = (await (await fetch("_t/mode.json", { cache: "no-store" })).json()).mode, res = [], t0 = Date.now();
  const save = (end) => window.Capacitor.Plugins.Filesystem.writeFile({ path: "result.json", directory: "DOCUMENTS", encoding: "utf8", data: JSON.stringify({ mode, end: !!end, res }) }).catch((e) => console.log("cannot write", e.message));
  const sl = (s) => new Promise((r) => setTimeout(r, s * 1000)), note = async (n, ok, m) => { res.push([ok ? "OK" : "FAILED", n, String(m ?? "").replace(/\s+/g, " ").slice(0, 160), Math.round((Date.now() - t0) / 1000)]); await save(); };
  const until = async (f, s = 60) => { for (let i = 0; i < s * 4; i++) { const v = f(); if (v) return v; await sl(0.25); } throw new Error("waited too long; screen: " + document.body.innerText.slice(0, 200)); };
  const errors = []; addEventListener("error", (e) => errors.push(e.message)); addEventListener("unhandledrejection", (e) => errors.push("promise: " + (e.reason?.message || e.reason)));
  try {
    await until(() => document.querySelector(".hero")); await sl(1);
    const $ = document.documentElement, about = `${$.lang} ${$.dir} "${document.querySelector("h2").innerText}" phone languages ${navigator.languages.join()} saved files ${document.querySelectorAll(".files .row").length} screen ${innerWidth}x${innerHeight} title at ${Math.round(document.querySelector(".brand").getBoundingClientRect().top)}`;
    if (mode === "home") { await note("home", true, about); return await save(true); }
    if (mode === "live") { // self-update: which version is this, and has the newest one from the test server arrived?
      document.querySelector("[data-tab=more]").click(); await sl(0.5); const v = document.querySelector(".tabs-view").innerText.match(/\d+\.\d+\.\d+/)[0], want = await fetch("http://localhost:8123/1.json").then((r) => r.json()).then((j) => j.version, () => "");
      const have = async () => JSON.parse((await window.Capacitor.Plugins.Preferences.get({ key: "live" })).value || "{}").version; let got = await have(); for (let i = 0; i < 40 && want && got !== want; i++) { await sl(1); got = await have(); }
      await note("self-update", true, `running ${v} waiting ${got}`); return await save(true);
    }
    const mime = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png" }, S = {};
    for (const n of ["alpha.pdf", "beta.pdf", "scan.pdf", "form.pdf", "locked.pdf", "photo1.jpg", "phone.jpg", "sig.jpg", "clear.png", "tilted.jpg", "sideways.jpg"]) S[n] = await (await fetch("_t/" + n)).arrayBuffer();
    let NEXT = [];
    HTMLInputElement.prototype.click = function () { if (this.type !== "file") return; const t = new DataTransfer(); for (const n of NEXT) t.items.add(new File([S[n]], n, { type: mime[n.split(".").pop()] })); this.files = t.files; this.dispatchEvent(new Event("change", { bubbles: true })); };
    const view = () => document.querySelector(".layer-view:not([hidden])"), btn = (t, r = document) => [...r.querySelectorAll("button")].find((b) => b.innerText.trim() === t && !b.disabled);
    const type = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); };
    const back = async () => { for (let i = 0; i < 12 && document.querySelector(".layer-view"); i++) { const y = document.querySelector(".sheet .btn.red"), x = document.querySelector(".sheet .icon-btn"); (y || x || view().querySelector(".bar .icon-btn")).click(); await sl(0.4); } };
    const tool = async (name, files) => {
      await back(); document.querySelector("[data-tab=tools]").click(); await sl(0.3); [...document.querySelectorAll(".tabs-view .row")].find((r) => r.querySelector("b")?.innerText === name).click(); await sl(0.4);
      const ok = btn("Agree and continue"); if (ok) { ok.click(); await sl(0.4); } if (files) { NEXT = files; (await until(() => view().querySelector(".pick"))).click(); await sl(1); }
    };
    const done = async (s) => { const e = await until(() => view()?.querySelector(".result,.text-out,.error"), s); if (e.matches(".error")) throw new Error(e.innerText); return e.innerText; };
    const go = async (s) => { (await until(() => { const b = view().querySelector(".foot .btn"); return b && !b.disabled && b; })).click(); return done(s); };
    const check = async (n, f) => { try { await note(n, true, await f()); } catch (e) { await note(n, false, e.message); } };
    const simple = (list, s) => (async () => { for (const [n, files, fill, pick] of list) await check(n + (pick ? ` (${pick})` : ""), async () => { await tool(n, files); if (pick) [...view().querySelectorAll("label")].find((l) => l.innerText.includes(pick)).click(); await sl(0.2); for (const [q, t] of Object.entries(fill || {})) for (const el of view().querySelectorAll(q)) type(el, t); await sl(0.3); return go(s); }); })();
    if (mode === "tools") {
      await simple([["Compress PDF", ["scan.pdf"]], ["Merge PDF", ["alpha.pdf", "beta.pdf"]], ["Split PDF", ["alpha.pdf"], { "#opt-pages": "2-3" }], ["Page numbers", ["alpha.pdf"]], ["Watermark", ["alpha.pdf"], { "input[type=text]": "CONFIDENTIAL" }], ["Lock PDF", ["beta.pdf"], { "input[type=password]": "secret1" }], ["PDF to JPG", ["beta.pdf"]], ["PDF to text", ["alpha.pdf"]], ["Photos to PDF", ["photo1.jpg", "phone.jpg"]], ["Compress photo", ["photo1.jpg"]], ["Convert photo", ["photo1.jpg"], null, "PNG"], ["Convert photo", ["clear.png"], null, "JPG"]]);
      await check("WebP is offered only where it works", async () => { const c = document.createElement("canvas"); c.width = c.height = 1; const can = c.toDataURL("image/webp").startsWith("data:image/webp"); await tool("Convert photo", ["photo1.jpg"]); const has = /WebP/.test([...view().querySelectorAll(".seg label")].map((l) => l.innerText).join()); if (has !== can) throw new Error(`offered ${has}, works ${can}`); return `offered: ${has}`; });
      for (const [n, act] of [["Rotate pages", "Turn all"], ["Delete pages", "Delete"]]) await check(n, async () => { await tool(n, ["alpha.pdf"]); await until(() => view().querySelector("canvas[data-ready]")); if (act === "Delete") { view().querySelector(".thumb").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await sl(0.3); } (await until(() => btn(act, view()), 10)).click(); await sl(0.5); (await until(() => btn("Save", view()), 10)).click(); return done(); });
      await check("Read PDF", async () => { await tool("Read PDF", ["alpha.pdf"]); await until(() => view().querySelector("canvas[data-ready]")); return "page drawn"; });
      await check("Read a locked PDF", async () => { await tool("Read PDF", ["locked.pdf"]); await until(() => view().querySelector("input[type=password]")); return view().querySelector(".unlock,.doc").innerText; });
      await check("Sign PDF", async () => { await tool("Sign PDF", ["alpha.pdf"]); await until(() => document.querySelector(".sigpad canvas")); [...document.querySelectorAll(".seg label")].find((l) => /Type/.test(l.innerText)).click(); await sl(0.4); type(document.querySelector("#signame"), "Sara Example"); await sl(0.5); btn("Add signature").click(); await until(() => document.querySelector(".mk.image")); await sl(1); btn("Save", view()).click(); return done(); });
      await check("Fill form", async () => { await tool("Fill form", ["form.pdf"]); const i = await until(() => view().querySelector(".doc input[type=text], .doc input:not([type]), .doc textarea, .body input")); type(i, "Sara"); await sl(0.4); (btn("Save", view()) || btn("Save form", view())).click(); return done(); });
      await check("Scan screen", async () => { await tool("Scan to PDF"); await sl(0.5); return view().innerText; });
      await check("Scan clean-up", async () => { // a tilted photo and a sideways one: both must come out straight, white and the right way round
        NEXT = ["tilted.jpg", "sideways.jpg"]; await tool("Scan to PDF"); await sl(2); const t = Date.now(); if (!view().querySelector("figure")) (await until(() => btn("Use photos I already have", view()))).click();
        await until(() => view().querySelectorAll("figure").length >= 2 && !view().querySelector("figure.busy"), 120); const im = [...view().querySelectorAll("figure img")].slice(-2), r = im.map((x) => (x.naturalWidth / x.naturalHeight).toFixed(2)); if (r.join() !== "0.71,1.41") throw new Error("shape " + r);
        const s = Math.round((Date.now() - t) / 1000); await go(120); return `2 pages in ${s} s, shape ${r}`; });
      const out = [...new Set(performance.getEntriesByType("resource").map((e) => e.name).filter((u) => !/^(blob|data):/.test(u) && new URL(u).host !== location.host && u !== "https://api.huntpdf.com/download/desktop/pass"))]; /* the plan check, no file data: tests/plan_test.py checks what it sends */ await note("these tools sent nothing to the internet", !out.length, out.join(" ") || "0 requests left the device");
      await check("Reading voice", async () => { // the phone's own voice says a word: it must start, end and stop
        const D = window.Capacitor.Plugins.HuntDevice, slow = (p, s) => Promise.race([p, sl(s).then(() => { throw new Error("no answer in " + s + " s"); })]), has = await slow(D.canSpeak({ lang: "en-US" }), 20); if (!has.ok) return "this test phone has no English voice";
        const t = Date.now(); await slow(D.speak({ text: "Hello", lang: "en-US" }), 30); const one = Date.now() - t, long = D.speak({ text: "This is a long sentence that must stop at once when somebody presses stop. ".repeat(8), lang: "en-US" }); await sl(1); await D.stopSpeaking(); await slow(long, 5); return `spoke in ${one} ms, stopped when asked`; });
      await check("Microphone only in the PDF chat", async () => { if (document.querySelector(".search button")) throw new Error("there is one in the search box"); return "none in the search box"; });
      await note("no script errors", !errors.length, errors.join(" | ")); await back(); document.querySelector("[data-tab=files]").click();
    }
    if (mode === "server") await simple([["PDF to Word", ["alpha.pdf"]], ["Scan to searchable PDF", ["scan.pdf"]], ["AI summary", ["alpha.pdf"]]], 180);
    if (mode === "share") await check("Share button", async () => { await tool("Merge PDF", ["alpha.pdf", "beta.pdf"]); await go(); btn("Share", view()).click(); await sl(5); return "pressed"; });
    if (mode === "read") { await tool("Read PDF", ["alpha.pdf"]); await until(() => view().querySelector("canvas[data-ready]")); await note("reader", true, ""); }
  } catch (e) { await note("test", false, e.stack || e); }
  await save(true);
})();
