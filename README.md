# SNI Signage

Window screen software for the St Neots Initiative Centre. A small computer behind the TV plays a looping playlist of images and videos, controlled from a phone.

- **Admin page** (phone friendly): `http://sni-screen:8080/admin`
- **Player** (what the TV shows): `http://localhost:8080/player` on the screen box

## What it does

Phase 1:

- Upload images (JPG, PNG, GIF, WebP) and videos (MP4, WebM) from your phone
- One playlist: reorder, rename, set seconds per image, show/hide, delete
- Videos play silently to the end
- "Screen online / showing X" status, so you can check it from anywhere
- Starts on its own at power-on, keeps playing if the WiFi drops

Phase 2:

- Screen hours (e.g. weekdays 9 to 5), black screen outside them
- From / Until dates per item, so posters appear and expire by themselves
- "Show now" interrupt for 15 minutes, 1 hour, 4 hours or until stopped

## Making content

- **Videos:** MP4 (H.264), 1920x1080, no sound. Keep them under a minute or two.
- **Images:** 1920x1080 (16:9). Anything else gets black bars.
- **PowerPoint:** File, Export, as MP4 video or as PNG images.
- **Street facing:** big text, strong contrast, 8 to 10 seconds per image, no fast flashing.
- **Supporters:** get their OK before showing names or logos.

## Setting up the screen box

Tested target: Intel NUC with Debian 13 and the Xfce desktop, user `signage`, hostname `sni-screen`.

1. Open a terminal on the box (or SSH in) and get the code:
   ```
   sudo apt install -y git
   git clone https://github.com/rolandpg-maker/sni-signage.git
   cd sni-signage
   ```
2. Run the installer. It asks for your login password once, then for a new admin password:
   ```
   ./scripts/install.sh
   ```
3. Restart: `sudo reboot`. The TV should go straight to the player.
4. On another device on the same WiFi, open `http://sni-screen:8080/admin` and log in.

### Remote access from anywhere (Tailscale, free)

1. On the box:
   ```
   curl -fsSL https://tailscale.com/install.sh | sh
   sudo tailscale up
   ```
   Open the link it prints and sign in (make a free Tailscale account if needed).
2. Install the Tailscale app on your phone and sign in with the same account.
3. Open `http://sni-screen:8080/admin` on your phone, from anywhere.

To add another volunteer, invite them in the Tailscale admin console, then give them the admin password.

## Everyday jobs

| Job | How |
|---|---|
| Restart the box | Switch the socket off and on (the BIOS is set to power on after power loss) |
| Change admin password | `sudo systemctl stop sni-signage && npm run set-password && sudo systemctl start sni-signage` |
| Update the software | `cd ~/sni-signage && git pull && ./scripts/install.sh && sudo reboot` |
| See app logs | `journalctl -u sni-signage -n 50` |
| Leave full-screen mode | Over SSH: `pkill -f kiosk.sh; pkill chromium` (a reboot brings it back) |

Progress notes and the moving-to-SNI checklist: [docs/PROGRESS.md](docs/PROGRESS.md)

Uploaded files are in `media/` and the playlist is in `data/db.json`. Back these up if you care about them.
