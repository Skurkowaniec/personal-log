# Setting up Personal Log

## 1. Home PC

1. Install Personal Log and start it. Choose **This is my home PC** and keep the default data folder (Documents\PersonalLog) or pick another.
2. Follow the wizard. **Print your recovery key** and keep it safe: without your password or this key nobody can open the journal.
3. Settings → Backups and export: point the backup folder at a USB drive or your OneDrive folder. Backups stay encrypted.

## 2. Phone and work PC (companion app)

No accounts and no network setup. While Personal Log is open on the home PC, it opens a private encrypted link to the internet by itself, and your devices find it automatically, even after the home PC restarts.

1. On the home PC: **Settings → Phone and work PC**, turn on **Companion app**.
2. Type a name for the new device (e.g. "My iPhone") and click **Connect new device**. A QR code and a 10-character code appear.
3. **iPhone:** scan the QR code with the Camera, open the link in Safari, tap **Share → Add to Home Screen**, open **Personal Log** from the Home Screen and type the code.
   **Android:** scan, then tap **Install** (or menu → Add to Home screen) and enter the code.
   **Work PC:** open the address shown under the QR code in any browser and type the code. Nothing to install.
4. The code works once and expires after 15 minutes; make a new one if needed.

What the companion can do: write entries, check in with GPS ("I'm here"), and browse the last 60 days and upcoming appointments while the home PC is on.
Home PC off, or no signal? Entries wait on the device (encrypted) and are sent automatically next time both are online.
Disconnect a lost phone in Settings → Phone and work PC.
Before clearing a browser, use **Download unsent entries** in the companion Settings; import the file on the home PC (Settings → Backups and export → Import).

How it works: the home PC uses a Cloudflare quick tunnel (no account) for a temporary https address, and posts that address, encrypted, to ntfy.sh (no account). Paired devices look it up whenever the old address stops answering. Everything is end-to-end encrypted with keys that only your devices and home PC have.

## 3. Security key (YubiKey)

Settings → Security → **Add security key**, touch the key. Then switch on **Require it when unlocking on this PC** so the journal needs your password and your YubiKey.
Optional backup: **Set up authenticator** (works with Yubico Authenticator, Google/Microsoft Authenticator).

## 4. Gmail calendar

Google Calendar on a computer → ⚙ Settings → choose your calendar under "Settings for my calendars" → **Integrate calendar** → copy **Secret address in iCal format**.
In Personal Log: Settings → Calendars → Add a calendar → paste the link. It refreshes every 15 minutes (read-only).
Any other calendar: import its .ics file (Settings → Calendars → Import .ics file).

## 5. Mailboxes

Personal Log reads only the date, sender, recipients and subject. It never sends, moves or deletes mail.

**Gmail:** turn on 2-Step Verification in your Google account, then create an App password at https://myaccount.google.com/apppasswords. Settings → Email → Gmail → your address + the app password.

**Interia.pl:** in Interia Poczta settings make sure access for mail programs (IMAP) is enabled. Settings → Email → Interia.pl → full address + password (server poczta.interia.pl, port 993, SSL).

---

## For the owner: hosting the companion app

The companion app is a static web app (`companion/`). `npm run build:companion` produces `companion/dist`, which is published to the public repository `Skurkowaniec.github.io` under `/log/` (GitHub Pages). Its address is `companionUrl` in `package.json`.
