// The store build has no test hooks, so this presses what is on the screen, like a finger. node tests/release_test.mjs
import { spawnSync, execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const PKG = "com.huntpdf.app", adb = (...a) => spawnSync("adb", a, { encoding: "utf8", maxBuffer: 1e8 }).stdout, wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const shot = (n) => writeFileSync(`shots/release-${n}.png`, execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 1e8 }));
let ui = "";
const find = async (re, tries = 25) => { for (let i = 0; i < tries; i++) { adb("shell", "uiautomator", "dump", "/sdcard/ui.xml"); ui = adb("shell", "cat", "/sdcard/ui.xml"); for (const [n] of [...ui.matchAll(/<node [^>]*>/g)].reverse()) { const t = n.match(/ text="([^"]*)"/)?.[1] || n.match(/content-desc="([^"]*)"/)?.[1] || ""; if (re.test(t)) return n.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/).slice(1).map(Number); } await wait(2); } shot("failed"); console.log("FAILED: not on screen:", re, [...ui.matchAll(/ text="([^"]+)"/g)].map((m) => m[1]).join(" | ").slice(0, 800)); console.log(adb("logcat", "-d", "-t", "150").split("\n").filter((l) => /FATAL|AndroidRuntime|Capacitor|chromium/.test(l)).join("\n")); process.exit(1); };
const tap = async (re) => { const [a, b, c, d] = await find(re); adb("shell", "input", "tap", String((a + c) >> 1), String((b + d) >> 1)); await wait(2); };
adb("push", "samples/scan.pdf", "/sdcard/Download/scan.pdf"); adb("shell", "content", "call", "--uri", "content://media", "--method", "scan_volume", "--arg", "external_primary"); await wait(5);
const id = [...adb("shell", "content", "query", "--uri", "content://media/external/file", "--projection", "_id:_display_name").matchAll(/_id=(\d+), _display_name=scan\.pdf/g)][0][1];
adb("logcat", "-c"); adb("shell", "am", "start", "-W", "-a", "android.intent.action.VIEW", "-t", "application/pdf", "-d", `content://media/external/file/${id}`, "--grant-read-uri-permission", "-n", `${PKG}/.MainActivity`);
await find(/^Page 1\b/); shot("1-reader"); console.log("• release build opens a PDF from another app");
await tap(/^Compress$/); await find(/^Balanced/); await tap(/^Compress PDF$/); await find(/^Your file is ready$/); shot("2-done"); console.log("• release build compresses and stores the file");
await tap(/^Print$/); await wait(5); if (!/printspooler/.test(adb("shell", "dumpsys", "activity", "activities"))) { shot("failed"); console.log("FAILED: print"); process.exit(1); } adb("shell", "input", "keyevent", "4"); await wait(2); console.log("• release build prints");
adb("shell", "am", "force-stop", PKG); adb("shell", "am", "start", "-W", "-n", `${PKG}/.MainActivity`); await tap(/^Scan$/); await wait(10); shot("3-scan"); const front = adb("shell", "dumpsys", "activity", "activities").split("\n").find((l) => /topResumedActivity/.test(l))?.trim(); console.log("• after Scan the screen in front is:", front); if (!/camera|mlkit|scanner|gms/i.test(front)) { console.log("FAILED: Scan did not open a camera"); process.exit(1); }
if (/FATAL EXCEPTION/.test(adb("logcat", "-d")) && new RegExp(`Process: ${PKG}`).test(adb("logcat", "-d"))) { console.log("FAILED: the app crashed"); console.log(adb("logcat", "-d").split("\n").filter((l) => /AndroidRuntime/.test(l)).slice(0, 30).join("\n")); process.exit(1); }
console.log("RELEASE BUILD PASSED");
