# Progress and to-do list

Last updated: 1 December 2026

## Where we are

Phase 1 is working on the NUC at home: photos uploaded from a tablet show on the screen.

| Thing | Value |
|---|---|
| Screen box | Intel NUC DC3217IYE, 8 GB RAM, Debian 13 |
| Hostname | `sni-screen` |
| Login user | `sni-centre-screen` (password: the one you set at install, not written here) |
| App folder | `~/sni-signage` |
| Admin page | `http://<NUC IP address>:8080/admin` (find the IP with `hostname -I`) |

Things learned the hard way:
- The tablet can't find the name `sni-screen` on the home WiFi, so use the IP address until Tailscale is set up.
- To paste in the terminal use **Ctrl+Shift+V**. Easiest way to copy commands: open the Claude chat in Firefox on the NUC.
- The `|` key on a UK keyboard is Shift + the key left of Z.

## Switching off and on

- **Off:** press **Ctrl+Alt+T** to open a terminal, type `sudo poweroff`, Enter, then your password.
- **On:** press the NUC's power button. It starts the player by itself.
- If it ever freezes: hold the power button for 5 seconds, then switch it on again.

## To do before moving it to SNI

1. **Set up Tailscale** (remote access from anywhere, by name). See "Remote access" in the README.
   Do this at home first, so the box is reachable as soon as it joins the SNI WiFi.
2. **Check the BIOS setting** "After Power Failure: Power On", so switching the socket off and on restarts it.
3. Check how the TV's own on/off timer works.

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

## Next things to build (Phase 2)

- Schedule: e.g. weekdays 9:00 to 17:00, black screen outside those hours
- Start and expiry dates per item (posters vanish after the event)
- "Show this now" interrupt button, for X minutes or until cancelled
- Show the admin address on the "No content yet" screen
- Later: logins for other volunteers, web pages as content, a supporters slide
