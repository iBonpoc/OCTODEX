#!/bin/zsh
# t.sh <identifier> [shotname] — tap the center of the element with this accessibility identifier
D=/Users/USER/GoRix/tools/driver
$D/c.sh "tree" >/dev/null
L=$(grep -m1 "identifier: '$1'" $D/done.txt)
[ -z "$L" ] && { echo "NOT FOUND: $1"; exit 1; }
XY=$(print -r -- "$L" | sed -E 's/.*\{\{([-0-9.]+), ([-0-9.]+)\}, \{([0-9.]+), ([0-9.]+)\}\}.*/\1 \2 \3 \4/' | awk '{printf "%d %d", $1+$3/2, $2+$4/2}')
echo "tap $1 at $XY"
$D/c.sh "tap $XY" $2 $3
