#!/usr/bin/env bash
# Started automatically after login. Opens the player full screen and
# reopens it if the browser ever closes or crashes.
#
# To get back to the normal desktop (e.g. over SSH):  pkill -f kiosk.sh; pkill chromium

# Only one copy may run, even if the desktop starts it twice.
exec 9>"/tmp/sni-kiosk-$(id -u).lock"
flock -n 9 || exit 0

BROWSER="$(command -v chromium || command -v chromium-browser)"

# Never blank or sleep the screen (the TV's own timer handles off-hours).
xset s off 2>/dev/null; xset s noblank 2>/dev/null; xset -dpms 2>/dev/null
xfconf-query -c xfce4-power-manager -p /xfce4-power-manager/dpms-enabled -n -t bool -s false 2>/dev/null || true
xfconf-query -c xfce4-power-manager -p /xfce4-power-manager/blank-on-ac -n -t int -s 0 2>/dev/null || true
pkill -f xfce4-screensaver 2>/dev/null || true

# Wait for the app to be ready (up to a minute).
for _ in $(seq 1 60); do
  curl -sf http://localhost:8080/api/player >/dev/null && break
  sleep 1
done

while true; do
  "$BROWSER" \
    --kiosk \
    --noerrdialogs \
    --disable-infobars \
    --disable-session-crashed-bubble \
    --disable-features=Translate \
    --autoplay-policy=no-user-gesture-required \
    --check-for-update-interval=31536000 \
    --password-store=basic \
    http://localhost:8080/player/
  sleep 3
done
