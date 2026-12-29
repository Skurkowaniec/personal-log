# Personal Log

**Your private journal, calendar, travel log and email timeline in one Windows app.**
Everything lives in one encrypted file on your own PC. Your phone and work PC can add entries and look back at recent days through a companion app, with no accounts to create and no network setup. Your data is always yours: export it any time in open formats.

---

## Contents

- [At a glance](#at-a-glance)
- [Today (dashboard)](#today-dashboard)
- [Journal](#journal)
- [Calendar](#calendar)
- [Places (location history)](#places-location-history)
- [Email timeline](#email-timeline)
- [Search](#search)
- [Companion app: phone and work PC](#companion-app-phone-and-work-pc)
- [Security and privacy](#security-and-privacy)
- [Your data: export, import, backups](#your-data-export-import-backups)
- [Personalisation](#personalisation)
- [Install](#install-windows)
- [Roadmap](#roadmap)
- [Develop](#develop)

---

## At a glance

| Module | What it does |
| --- | --- |
| Today | One screen for the day: quick writing, where you were, appointments, emails, recent entries, "on this day" and yearly stats |
| Journal | Unlimited entries per day with mood and tags, a full editor, browsing by day |
| Calendar | Day, week and month views; your journal, places and appointments together; Google/Gmail, Outlook, iCloud and any .ics calendar |
| Places | Several cities and countries per day, offline search of 135,000 places, GPS check-in from the phone, travel statistics |
| Email | Gmail, Interia.pl, Outlook, iCloud or any IMAP mailbox shown per day (headers only, read-only) |
| To-do | Shared to-dos on the home PC, phone and work PC; open ones work on each device even while the home PC is off |
| Search | Instant full-text search over everything, accent-insensitive (Kraków = krakow) |
| Companion app | iPhone, Android and any browser: write, check in, view the last 60 days; works offline and sends later |
| Security | AES-256 encrypted database, password + printable recovery key, YubiKey or authenticator app |
| Your data | JSON, Markdown and CSV export, JSON import, automatic daily encrypted backups |
| Personalisation | App name, theme (light, dark, auto), accent colour, week start, language, modules on/off |

---

## Today (dashboard)

The home screen for any day (use the arrows or date picker to move between days).

- **Greeting and route of the day**, e.g. *Kraków → Katowice*.
- **Stats:** writing streak, entries this year, countries and places visited this year.
- **Quick composer:** type what happened, pick a mood, press **Ctrl + Enter** to save, or open the full editor.
- **Journal:** the day's entries.
- **Where I was:** a timeline of the day's places with region and country; add more with **+ Place**.
- **Appointments:** the day's events from all calendars, with **Sync now** to refresh calendar links.
- **Emails:** mail sent and received that day, with in/out counts and **Sync now** for mailboxes.
- **Recent** entries and **On this day:** what you wrote on the same date in earlier years.

## Journal

- Any number of entries per day, each with title, text, **mood** (8 moods) and **tags**.
- Full editor for long entries; entries from the phone are marked as such.
- Browse all entries by date; open any day from the calendar or search.
- **One entry per day** (setting, on by default): writing from the phone, work PC or home PC on the same day is added to that day's entry, so a day reads as one. Re-sent items never duplicate.
- Edits from different devices are merged by "latest change wins", so nothing is overwritten by an older copy.

## Calendar

- **Month, week and day views** with a "now" line, all-day events and timed events.
- **Cities at the top of each day:** every day shows the places you were in, in order, with country codes.
- Journal entries appear next to appointments, so you see what was planned and what happened.
- **Your own appointments:** create, edit and delete events in the built-in calendar.
- **Imported calendars (read-only):**
  - Google / Gmail: paste the *Secret address in iCal format*.
  - Outlook.com and iCloud: paste the published calendar link.
  - Any other calendar: import an **.ics** file.
- Links refresh **every 15 minutes** while the app is open; **Sync now** refreshes immediately (in Calendar, Today and Settings).
- Each calendar has its own colour and can be shown or hidden.

## Places (location history)

- **Several places per day**, with optional arrival and departure times and notes.
- **Offline city search:** 135,000 cities and towns worldwide with region and country, no internet needed.
- **Add a place** from the phone: GPS lists the nearest towns (from the home PC's full list, or 49,000 towns offline) so you tap the right one, or search for any place, or type it freely; day and time can be changed.
- **Travel statistics:** countries visited, places per year, days abroad (based on your home country).
- Places show in Today, the calendar and search.

## Email timeline

- Connect **Gmail** (with an app password), **Interia.pl**, **Outlook**, **iCloud** or any IMAP server.
- Personal Log reads **only headers**: date, sender, recipients and subject. It never sends, moves or deletes mail.
- Each day shows the mail you received and sent, so you can reconstruct what you were working on.
- Imports up to a year back on first connect, then new mail every 15 minutes or with **Sync now**.
- Mailbox passwords are stored inside the encrypted database.

## Search

- One search box (**Ctrl + K**) across journal entries, places, appointments and emails.
- Full-text index with highlighted matches; accents are ignored (*gesla* finds *gęślą*).

## Companion app: phone and work PC

Personal Log runs on your home PC. Other devices use the **companion app**, a web app you can install on your Home Screen:

- **iPhone first, also Android**, and any browser on a work PC where nothing can be installed.
- **Pairing in seconds:** on the home PC choose *Settings → Phone and work PC → Connect new device*, give it a name, then scan the QR code or type the 10-character code. Codes work once and expire after 15 minutes.
- **Write entries** with mood and **check in** with GPS.
- **Look back:** today's places, appointments and entries, plus the last 60 days of journal (searchable) and upcoming appointments, while the home PC is on.
- **No accounts, no network setup:** the home PC opens its own encrypted link (a Cloudflare quick tunnel) when the app starts and publishes its current address, encrypted, to a beacon (ntfy.sh). Devices find it again by themselves after restarts.
- **Offline and home-PC-off friendly:** entries wait on the device, encrypted, and are sent automatically when both are online again, even weeks later.
- **Your own writing stays visible:** entries, places and to-dos waiting to be sent are shown on the device (marked "waiting to be sent") and removed there once the home PC has them.
- **Download unsent entries** as a file (a safety net before clearing a browser); import it on the home PC with no duplicates.
- **Nothing stored on the device** except the pairing and unsent entries; history is only shown, never saved there.
- **End-to-end encrypted:** the tunnel and beacon only ever see scrambled data. Disconnect a lost device from the home PC at any time.

The companion app is hosted at `https://skurkowaniec.github.io/log/` (source in `companion/`).

## Writing

- One entry per day. Tap a day's entry (or **+**, or **Write**) and the cursor is already at the end of it, ready to type; on the phone the day so far is shown above and what you type is added below it.
- **+** opens writing straight away; *Place* and *To-do* buttons sit at the top of it.

## To-do

- Add to-dos on any device with an optional date, hour and note; tick them off anywhere.
- Three kinds: **Task**, **Appointment** (date and hour) and **Trip** (from date to date). Appointments and trips also show in the calendar on every device.
- Today shows what is due; the To-do page lists open ones and those finished in the last 14 days.
- Open to-dos are kept (encrypted) on the phone and work PC so they work while the home PC is off; finished ones are removed from devices once the home PC has them.

## Home PC in the background

- Closing the window keeps Personal Log running in the tray, so devices keep syncing; **Quit** in the tray stops it.
- Optional: **Start with Windows** and **Unlock automatically on this PC** (the key is protected by your Windows account), so the home PC is ready for your devices as soon as it is on.

## Security and privacy

- **Encrypted database:** SQLCipher 4 (AES-256). Without your password or recovery key the file is unreadable.
- **Printable recovery key** shown at setup; a new one can be generated any time.
- **YubiKey (security key, WebAuthn)** and/or an **authenticator app** (TOTP: Yubico Authenticator, Google or Microsoft Authenticator, Aegis) as a second step. You can require it even when unlocking on the home PC.
- **Locks itself** when closed; sessions can be signed out everywhere.
- **No cloud, no telemetry.** Data leaves the PC only end-to-end encrypted to your own paired devices.
- Requests through the internet link can reach only the encrypted companion endpoints, never the rest of the app.

## Your data: export, import, backups

- **Export everything:** JSON (complete), Markdown (readable diary by day) and CSV (entries and places) for spreadsheets.
- **Import** a Personal Log JSON export or a companion "unsent entries" file.
- **Automatic daily backups** of the encrypted database to a folder you choose (e.g. USB drive or OneDrive); backups stay encrypted.
- Change your password or recovery key without re-encrypting your data.

## Personalisation

- First-run wizard: your name, home city, language, theme and accent colour.
- **Light, dark or automatic** theme, any accent colour, modern design that scales with the window.
- App name, week start day and date format.
- Turn modules on or off: Calendar, Location history, Email integration, AI assistant.
- English now; Polish, German and Spanish are prepared (all text goes through translations).

## Install (Windows)

1. Download the latest installer: **Actions → Build Windows installer → personal-log-windows** (or a Release).
2. Run it and choose **This is my home PC** on first start.
3. Follow the wizard and **print your recovery key**.

Step-by-step guides for the phone, work PC, calendars and mailboxes: [docs/SETUP.md](docs/SETUP.md).

## Roadmap

- AI assistant (ask questions about your history; bring your own key or a local model)
- Map view of places
- Imports: Google Takeout location history, iOS Trip Log CSV
- Polish, German and Spanish
- Sellable edition (own domain for the companion app), native iOS app

## Develop

```bash
npm install
npm test            # API tests against a temporary encrypted database
npm start           # builds the web UI and opens the desktop app
npm run server      # headless server only (http://127.0.0.1:4321)
npm run dev:web     # UI with hot reload (run `npm run server` alongside)
npm run dist        # Windows installer into release/ (run on Windows)
npm run build:companion  # companion PWA into companion/dist
npm run get:cloudflared  # tunnel binary into resources/bin (CI does this for Windows)
```

### Layout

```
src/main/      Electron shell (home PC mode or "connect to my home PC" mode)
companion/     Companion PWA (hosted on GitHub Pages)
src/server/    Express API: vault (keys), db (SQLCipher + FTS5), calendar (iCal), email (IMAP), places, backup, totp,
               link (quick tunnel + beacon for the companion), e2e (end-to-end encryption)
web/           React UI (Vite); also served to phone and work PC; PWA manifest + service worker
resources/     Offline world city list (generated by tools/build-cities.cjs)
test/          node:test API, encryption and companion tests
tools/         city list, icons, cloudflared download
```

### How encryption works

A random 256-bit master key encrypts the database (SQLCipher 4 format, so it can also be opened with DB Browser for SQLCipher using the raw key).
The master key is stored only wrapped: once with a key derived from your password (scrypt), once with your recovery key.
Backups are copies of the encrypted file plus `vault.json`; both are needed and neither is readable without your password or recovery key.

### Translations

Screens use English text as keys through `t()` in `web/src/i18n.js`. To add a language, create `web/src/locales/pl.js` exporting `{ 'Save': 'Zapisz', … }`, register it in `catalogs` and mark it `ready` in `languages`.

## Licences of bundled data

City data: GeoNames (CC BY 4.0) via `all-the-cities`; region names: `country-state-city` (ODbL).
