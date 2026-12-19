# Setting up Personal Log

## 1. Home PC

1. Install Personal Log and start it. Choose **This is my home PC** and keep the default data folder (Documents\PersonalLog) or pick another.
2. Follow the wizard. **Print your recovery key** and keep it safe: without your password or this key the journal cannot be opened by anyone.
3. Settings → Backups: point the backup folder at a USB drive or your OneDrive folder. Backups stay encrypted.

## 2. Security key (YubiKey)

Remote sign-in (phone, work PC) asks for your password plus a second step. The desktop window on the home PC does not.

1. Finish step 3 or 4 below first, so you have your https address.
2. Open that https address in a browser, sign in, go to **Settings → Security → Security key**, and touch your YubiKey when asked.
3. Optional backup: **Set up authenticator** and scan the QR code with Yubico Authenticator (stores the code on the YubiKey) or any authenticator app.

Security keys are tied to the address they were added on, so add your key once per address you use.

## 3. Phone (companion app)

1. Install [Tailscale](https://tailscale.com/download) on the home PC and your phone, signed in to the same account.
2. On the home PC, open PowerShell and run: `tailscale serve --bg 4321`
3. It prints an address like `https://homepc.tailXXXX.ts.net`. Open it on your phone, sign in, and choose **Add to Home Screen** (iPhone: Share → Add to Home Screen).

The phone app can write entries and check in with GPS. Offline, they wait on the phone and are sent automatically when the home PC is reachable. Nothing else is stored on the phone.

## 4. Work PC (no installation allowed)

The work PC only needs a browser. On the home PC run:

```
tailscale funnel --bg 4321
```

This publishes the same https address on the internet (only this app, nothing else on your PC). Sign-in requires your password **and** your YubiKey or authenticator code, with 10 attempts per 10 minutes. Turn it off any time with `tailscale funnel reset`.

The home PC must be on (or set to wake on LAN) for remote access.

## 5. Gmail calendar

Google Calendar on a computer → ⚙ Settings → choose your calendar under "Settings for my calendars" → **Integrate calendar** → copy **Secret address in iCal format**.
In Personal Log: Settings → Calendars → Add a calendar → paste the link. It refreshes every 15 minutes (read-only).

Other calendars: any .ics file can be imported (Settings → Calendars → Import .ics file), and Outlook/iCloud publish links work the same way.

## 6. Mailboxes

Personal Log reads only the date, sender, recipients and subject. It never sends, moves or deletes mail.

**Gmail:** turn on 2-Step Verification in your Google account, then create an App password at https://myaccount.google.com/apppasswords. Settings → Email → Gmail → your address + the app password.

**Interia.pl:** in Interia Poczta settings make sure access for mail programs (IMAP) is enabled. Settings → Email → Interia.pl → full address + password. Server: poczta.interia.pl, port 993, SSL.

## Note on "Let my phone and work PC connect"

Tailscale serve/funnel reach the app on the home PC itself, so this switch is **not** needed for them. Turn it on only if you want to open the app by IP address on your home Wi-Fi (plain http, so no security keys or phone app install there).
