#!/bin/zsh
# usage: c.sh "<cmd>" [shotname]   — run one driver command, then optional screenshot
D=/Users/USER/GoRix/tools/driver
rm -f $D/done.txt
print -r -- "$1" > $D/cmd.txt.tmp && mv $D/cmd.txt.tmp $D/cmd.txt
for i in {1..450}; do [ -f $D/done.txt ] && break; sleep 0.1; done
head -c 300 $D/done.txt 2>/dev/null || echo "NO RESPONSE"; echo
if [ -n "$2" ]; then sleep ${3:-1.2}; xcrun simctl io 94BAC059-8D57-4098-84F2-F2312320B12F screenshot /Users/USER/GoRix/shots/native-2026-12-17/e18/$2.png >/dev/null 2>&1 && sips -Z 900 /Users/USER/GoRix/shots/native-2026-12-17/e18/$2.png --out /Users/USER/GoRix/tools/driver/v.png >/dev/null && echo shot; fi
