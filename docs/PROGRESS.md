# Progress and to-do list

Last updated: 5 December 2026

## Where we are

**19 December 2026: TV replaced.** The Sony developed a screen fault; now an **LG OLED** (webOS).
Settings made on the LG: clock set, Power On / Off Timer (input = the Pi's HDMI, volume 0),
Auto Power Off and 2-hour auto off turned off, SIMPLINK (HDMI-CEC) and Auto Power Sync on.
OLED care: don't cut its power at the wall overnight (it runs screen care in standby), and avoid
anything static in the same spot for hours (burn-in). Waiting to see if it wakes reliably each morning.
TV timer times now match the app's screen hours.

**LG menu paths (confirmed correct on this TV):**
- Clock: Settings > All settings > General > System > Time & Date (automatic on)
- Timers: General > System > Time & Date > Timers > Power On Timer / Power Off Timer (set Input to the Pi's HDMI, volume 0)
- Auto off: General > System > Additional Settings (or Eco / Energy Saving) > Auto Power Off and 2 Hours Auto Off: off
- HDMI-CEC: General > Devices > HDMI Settings > SIMPLINK (HDMI-CEC) on, Auto Power Sync on

**5 December 2026: installed in the SNI Centre window and working.** Passers-by are stopping to look.
The Pi switched the Sony TV on by itself over HDMI (CEC / Bravia Sync), so TV control from screen hours looks possible.

**4 December 2026: the NUC died** (no power at all, even with another power supply).
Replaced with a **Raspberry Pi 4**, set up the same day with Raspberry Pi OS. MP4 animations play smoothly on it.
Content uploaded to the NUC was lost with it and needs uploading again.
In the Tailscale admin console, remove the old `sni-screen` machine before adding the Pi, so the Pi gets the same name.

Phases 1 and 2 had been working on the NUC: content uploaded from the iPhone, MP4 animations, show now, screen hours.
Tailscale is set up on the iPhone: the admin page works on mobile data, from anywhere.

| Thing | Value |
|---|---|
| Screen box | Raspberry Pi 4, Raspberry Pi OS (64-bit, desktop). Previously Intel NUC DC3217IYE, now dead |
| Hostname | `sni-screen` |
| Login user | Set in Raspberry Pi Imager (password not written here) |
| App folder | `~/sni-signage` |
| Admin page | `http://sni-screen:8080/admin` (iPhone with the Tailscale app switched on) |

Things learned the hard way:
- Without Tailscale, the name `sni-screen` doesn't work on the home WiFi; use the IP address from `hostname -I` instead.
- To paste in the terminal use **Ctrl+Shift+V**. Easiest way to copy commands: open the Claude chat in Firefox on the NUC.
- The `|` key on a UK keyboard is Shift + the key left of Z.

## Switching off and on

- **Off:** press **Ctrl+Alt+T** to open a terminal (or SSH in), type `sudo poweroff`, wait for the green light to stop flashing, then unplug.
- **On:** the Pi has no power button. It starts whenever it gets power, and opens the player by itself.
- If it ever freezes: switch off at the wall, wait 10 seconds, switch on.
- The NUC's BIOS "power on after power failure" step is no longer needed.

## Updating the screen remotely (set up 5 December 2026)

From the iPhone, with Tailscale on: open **Termius**, tap the `sni-screen` host, then paste
```
cd ~/sni-signage && git pull && sudo systemctl restart sni-signage
```
and enter the Pi password if asked. Success looks like `Updating ... Fast-forward` then the `$` prompt with no error.
If an update changes the player (the TV side), use `sudo reboot` instead of the restart.

## To do before moving it to SNI

1. ~~Set up Tailscale~~ Done 2 December 2026.
2. ~~Check the BIOS setting~~ Not needed on the Pi.
3. Check how the TV's own on/off timer works.
4. ~~Check the NUC's clock is UK time~~ Done, it's Europe/London. Notes kept for reference: (screen hours depend on it): `timedatectl` should say `Europe/London`.
   If not: `sudo timedatectl set-timezone Europe/London`.

## Moving checklist (at SNI)

Take: the NUC, its power supply, an HDMI cable, a USB keyboard and mouse.

1. Plug the NUC into the TV and power, switch on.
2. **Join the SNI WiFi:** press **Ctrl+Alt+T**, then type
   ```
   nmtui
   ```
   Choose **Activate a connection**, pick the SNI WiFi, enter its password, then **Back** and **Quit**.
   (One-line alternative: `nmcli device wifi connect "WIFI NAME" password "WIFI PASSWORD"`.)
3. Check it's online: `hostname -I` should show an address. Write it down.
4. Restart with `sudo reboot`. The player should come up full screen.
5. On your phone:
   - With Tailscale: open `http://sni-screen:8080/admin` from anywhere.
   - Without Tailscale (on the SNI WiFi only): `http://<new IP address>:8080/admin`.
6. If the picture's edges are cut off on the Sony, open the TV's picture/screen settings and set
   **Wide mode** to **Full** and **Display area** (or "Auto display area") to **Full pixel**.
   Also set the TV's input to the NUC's HDMI port so it starts there.
7. Set the TV's on/off timer (e.g. on 8:55, off 17:05) and turn the TV's own sleep/eco "auto power off" OFF, so it doesn't switch itself off during the day.
8. Ask whoever runs the SNI WiFi whether devices on it can talk to each other. Some guest WiFi blocks this, which stops the IP address method but not Tailscale.

## Phase 2 (built and installed on the NUC 2 December 2026, Show now tested and working)

- **Screen hours:** e.g. Mon to Fri 9:00 to 17:00, black screen outside those hours. Off until you switch it on in the admin page.
- **From / Until dates** per item: posters appear and vanish by themselves.
- **Show now:** any item for 15 minutes, 1 hour, 4 hours or until stopped. Works even outside screen hours. A yellow banner has a "Back to playlist" button.

To install it on the NUC: Ctrl+Alt+T, then
```
cd ~/sni-signage && git pull && sudo reboot
```

## Next: Phase 3, after the move to SNI

**Top priority: web page content.** Promote SNI's **Events** and **Volunteer Opportunities** pages on the screen.
Things to decide when we start:
- Show the live page as it is, or a screen-friendly version built from it (big text, auto-updating)?
- Add a **QR code** so passers-by can open the page on their phone.
- Need: the two page addresses.

Content so far: MP4 animations added and playing well on the TV (2 December 2026).

## Other ideas for later

- The Pi can switch the TV on and off over HDMI (CEC), so screen hours could control the TV itself

- Logins for other volunteers
- Claude-made HTML animations as content
- A built-in "Our supporters" slide
- Date, time or upcoming events on screen
