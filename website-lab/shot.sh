#!/bin/bash
# usage: shot.sh <url-path> <out.png> <width> <height>  (renders inside an iframe so the layout viewport is exactly <width>)
C="/c/Program Files/Google/Chrome/Application/chrome.exe"
W=$3; H=$4; WW=$(( W > 600 ? W : 600 ))
timeout 90 "$C" --headless=old --disable-gpu --hide-scrollbars --user-data-dir="$TEMP/chr-lab" --window-size=$WW,$H --virtual-time-budget=4000 --screenshot="$2" "http://127.0.0.1:8899/frame.html?src=$1&w=$W&h=$H" >/dev/null 2>&1
