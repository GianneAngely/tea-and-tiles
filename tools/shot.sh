#!/bin/bash
# usage: shot.sh URL OUT.png WxH  (headless, muted)
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --mute-audio --disable-gpu --hide-scrollbars --force-device-scale-factor=${DPR:-1} --window-size=$3 --virtual-time-budget=${VT:-4000} --screenshot="$2" "$1" >/dev/null 2>&1
