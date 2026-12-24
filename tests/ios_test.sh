#!/bin/bash
# bash tests/ios_test.sh iPhone|iPad <App.app built for the simulator>   (on a Mac)
K=$1; T=$PWD/build-test-$K/App.app; rm -rf "$(dirname "$T")"; mkdir -p "$(dirname "$T")" shots; cp -R "$2" "$T"; bad=0
P=$T/public; mkdir -p $P/_t; cp samples/* tests/scans/{tilted,sideways}.jpg $P/_t/; cp tests/self_test.js $P/_t/; python3 - "$P/index.html" <<'P'
import sys; p=sys.argv[1]; s=open(p).read(); open(p,"w").write(s.replace("</body>",'<script src="_t/self_test.js"></script></body>'))
P
ID=$(xcrun simctl list devices available | grep "$K" | head -1 | grep -oE '[0-9A-F-]{36}'); xcrun simctl list devices available | grep "$K" | head -1
xcrun simctl boot $ID; xcrun simctl bootstatus $ID -b > /dev/null
run() { # mode, longest wait in seconds, picture name, launch arguments
  local m=$1 max=$2 pic=$3; shift 3; echo "{\"mode\":\"$m\"}" > $P/_t/mode.json; xcrun simctl terminate $ID com.huntpdf.app 2>/dev/null; xcrun simctl install $ID "$T"; D=$(xcrun simctl get_app_container $ID com.huntpdf.app data); rm -f "$D/Documents/result.json"
  xcrun simctl launch $ID com.huntpdf.app "$@" > /dev/null
  for i in $(seq 1 $((max / 2))); do sleep 2; grep -q '"end":true' "$D/Documents/result.json" 2>/dev/null && break; done; sleep 1; xcrun simctl io $ID screenshot "shots/$K-$pic.png" > /dev/null 2>&1
  echo "== $K $pic"; python3 -c '
import json,sys
try: d=json.load(open(sys.argv[1]))
except Exception as e: print("FAILED no result", e); sys.exit(1)
for s,n,m,t in d["res"]: print(f"{s} {n}: {m} [{t}s]")
if not d["end"]: print("FAILED did not finish")
sys.exit(not d["end"] or any(r[0]!="OK" for r in d["res"]))' "$D/Documents/result.json" || bad=1; }
if [ -z "$LIVE_ONLY" ]; then
run home 90 01-home
run tools 420 02-files
python3 tests/ios_files.py "$D" || bad=1
run read 60 03-read
run share 90 04-share
if [ $K = iPhone ]; then run server 500 05-server; L="ar:ar_AE es-MX:es_MX zh-Hant-TW:zh_TW ur-PK:ur_PK hi-IN:hi_IN"; else L="fr-FR:fr_FR pt-BR:pt_BR ja-JP:ja_JP"; fi
for x in $L; do # the language of the whole phone, not of the app
  xcrun simctl spawn $ID defaults write -g AppleLanguages -array "${x%%:*}"; xcrun simctl spawn $ID defaults write -g AppleLocale "${x##*:}"; run home 60 "lang-${x%%:*}"
done
fi
ls "$HOME/Library/Logs/DiagnosticReports" 2>/dev/null | grep -i "^App" && bad=1
xcrun simctl shutdown $ID; [ $bad = 0 ] && echo "iOS $K PASSED" || echo "iOS $K FAILED"; exit $bad
