#!/usr/bin/env bash
# One-time setup on the screen box.
# Works on Raspberry Pi OS (with desktop) and on Debian 13 PCs (Xfce).
# Run as your normal user from inside the sni-signage folder:
#   ./scripts/install.sh
# Safe to run again after updates.
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
USER_NAME="$(whoami)"
if [ "$USER_NAME" = "root" ]; then
  echo "Please run this as your normal user (e.g. signage), not as root."
  exit 1
fi

IS_PI=false
if grep -qa "Raspberry Pi" /proc/device-tree/model 2>/dev/null; then
  IS_PI=true
  echo "==> Raspberry Pi detected: $(tr -d '\0' < /proc/device-tree/model)"
fi

echo "==> Installing system packages (asks for your password)"
sudo apt-get update
# The browser package is "chromium" on newer systems, "chromium-browser" on older Raspberry Pi OS.
BROWSER_PKG=chromium
if ! apt-cache show chromium >/dev/null 2>&1; then BROWSER_PKG=chromium-browser; fi
sudo apt-get install -y nodejs npm "$BROWSER_PKG" curl openssh-server

# On a PC the player is set up for the Xfce desktop with the LightDM login screen.
# If Debian was installed with GNOME instead, add Xfce and switch to it.
# Raspberry Pi OS already has a suitable desktop, so this is skipped there.
if ! $IS_PI && { [ ! -x /usr/sbin/lightdm ] || ! dpkg -s xfce4 >/dev/null 2>&1; }; then
  echo "==> Adding the Xfce desktop (this takes a few minutes)"
  echo "lightdm shared/default-x-display-manager select lightdm" | sudo debconf-set-selections
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y task-xfce-desktop lightdm
fi
if ! $IS_PI && [ "$(cat /etc/X11/default-display-manager 2>/dev/null)" != "/usr/sbin/lightdm" ]; then
  echo "==> Switching the login screen to LightDM"
  echo /usr/sbin/lightdm | sudo tee /etc/X11/default-display-manager >/dev/null
  sudo systemctl disable gdm3 2>/dev/null || true
  sudo systemctl enable lightdm --force
fi

echo "==> Installing app packages"
cd "$APP_DIR"
npm install --omit=dev

if ! node -e "process.exit(require('./lib/store').db().auth.passwordHash ? 0 : 1)"; then
  echo "==> Choose the admin password you'll use on your phone"
  npm run --silent set-password
fi

echo "==> Setting the app to start automatically"
sudo tee /etc/systemd/system/sni-signage.service >/dev/null <<EOF
[Unit]
Description=SNI Signage server
After=network.target

[Service]
User=$USER_NAME
WorkingDirectory=$APP_DIR
ExecStart=/usr/bin/node server.js
Restart=always
RestartSec=3
Environment=PORT=8080

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable sni-signage
sudo systemctl restart sni-signage

echo "==> Logging in automatically at power-on"
if $IS_PI; then
  sudo raspi-config nonint do_boot_behaviour B4   # desktop, logged in automatically
  sudo raspi-config nonint do_blanking 1           # never blank the screen
else
  sudo mkdir -p /etc/lightdm/lightdm.conf.d
  sudo tee /etc/lightdm/lightdm.conf.d/50-sni-autologin.conf >/dev/null <<EOF
[Seat:*]
autologin-user=$USER_NAME
autologin-user-timeout=0
autologin-session=xfce
EOF
fi

echo "==> Opening the player full screen after login"
chmod +x "$APP_DIR/scripts/kiosk.sh"
mkdir -p "$HOME/.config/autostart"
cat > "$HOME/.config/autostart/sni-player.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=SNI Player
Exec=$APP_DIR/scripts/kiosk.sh
EOF
# Raspberry Pi OS's newer desktop (labwc) has its own start-up list too.
# kiosk.sh only ever runs once, so being listed in both places is fine.
if $IS_PI; then
  mkdir -p "$HOME/.config/labwc"
  touch "$HOME/.config/labwc/autostart"
  grep -q "kiosk.sh" "$HOME/.config/labwc/autostart" || echo "$APP_DIR/scripts/kiosk.sh &" >> "$HOME/.config/labwc/autostart"
fi

echo
echo "All done. Restart with:  sudo reboot"
echo "After restart the TV should show the player by itself."
echo "Admin page on this network:  http://$(hostname):8080/admin"
