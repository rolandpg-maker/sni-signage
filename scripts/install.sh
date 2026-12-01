#!/usr/bin/env bash
# One-time setup on the screen box (Debian 13 with Xfce).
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

echo "==> Installing system packages (asks for your password)"
sudo apt-get update
sudo apt-get install -y nodejs npm chromium curl openssh-server

# The player is set up for the Xfce desktop with the LightDM login screen.
# If Debian was installed with GNOME instead, add Xfce and switch to it.
if [ ! -x /usr/sbin/lightdm ] || ! dpkg -s xfce4 >/dev/null 2>&1; then
  echo "==> Adding the Xfce desktop (this takes a few minutes)"
  echo "lightdm shared/default-x-display-manager select lightdm" | sudo debconf-set-selections
  sudo DEBIAN_FRONTEND=noninteractive apt-get install -y task-xfce-desktop lightdm
fi
if [ "$(cat /etc/X11/default-display-manager 2>/dev/null)" != "/usr/sbin/lightdm" ]; then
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
sudo mkdir -p /etc/lightdm/lightdm.conf.d
sudo tee /etc/lightdm/lightdm.conf.d/50-sni-autologin.conf >/dev/null <<EOF
[Seat:*]
autologin-user=$USER_NAME
autologin-user-timeout=0
autologin-session=xfce
EOF

echo "==> Opening the player full screen after login"
chmod +x "$APP_DIR/scripts/kiosk.sh"
mkdir -p "$HOME/.config/autostart"
cat > "$HOME/.config/autostart/sni-player.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=SNI Player
Exec=$APP_DIR/scripts/kiosk.sh
EOF

echo
echo "All done. Restart with:  sudo reboot"
echo "After restart the TV should show the player by itself."
echo "Admin page on this network:  http://$(hostname):8080/admin"
