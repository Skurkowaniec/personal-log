// Email integration over IMAP (Gmail, Interia.pl, Outlook/Hotmail, iCloud, any IMAP mailbox).
// Reads only message headers (date, from, to, subject); never sends, moves or deletes mail.
const { ImapFlow } = require('imapflow');
const { uuid, now } = require('./db');

const PRESETS = {
  gmail: { name: 'Gmail', host: 'imap.gmail.com', port: 993, secure: true, help: 'Turn on 2-Step Verification in your Google account, then create an App password at myaccount.google.com/apppasswords and paste it here.' },
  interia: { name: 'Interia.pl', host: 'poczta.interia.pl', port: 993, secure: true, help: 'In Interia mail settings, make sure IMAP access ("Programy pocztowe") is turned on, then use your full address and password.' },
  outlook: { name: 'Outlook / Hotmail', host: 'outlook.office365.com', port: 993, secure: true, help: 'Microsoft may require an app password (account.microsoft.com → Security → Advanced security options).' },
  icloud: { name: 'iCloud Mail', host: 'imap.mail.me.com', port: 993, secure: true, help: 'Create an app-specific password at appleid.apple.com and use it here.' },
  other: { name: 'Other (IMAP)', host: '', port: 993, secure: true, help: 'Ask your provider for the IMAP server name. Port 993 with SSL is standard.' },
};

const localDay = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const SENT_NAMES = ['[Gmail]/Sent Mail', '[Gmail]/Wysłane', 'Sent', 'Sent Items', 'Sent Messages', 'Wysłane', 'Wyslane', 'INBOX.Sent', 'Gesendet', 'Enviados'];

function client(acc) {
  return new ImapFlow({ host: acc.host, port: acc.port, secure: !!acc.secure, auth: { user: acc.username, pass: acc.password }, logger: false, socketTimeout: 60000 });
}

async function testAccount(acc) {
  const c = client(acc);
  try { await c.connect(); const list = await c.list(); await c.logout(); return { ok: true, mailboxes: list.length }; }
  catch (e) { try { c.close(); } catch {} return { ok: false, error: friendly(e) }; }
}
function friendly(e) {
  const m = String(e.responseText || e.message || e);
  if (/auth|credential|login|password/i.test(m)) return 'Sign-in was refused. Check the address and (app) password. ' + m;
  if (/ENOTFOUND|EAI_AGAIN/.test(m)) return 'Server not found. Check the server name.';
  return m;
}

async function syncAccount(db, acc) {
  const c = client(acc);
  const state = JSON.parse(acc.state || '{}');
  let added = 0;
  try {
    await c.connect();
    const boxes = await c.list();
    const sent = boxes.find(b => b.specialUse === '\\Sent') || boxes.find(b => SENT_NAMES.includes(b.path));
    const targets = [{ path: 'INBOX', direction: 'in' }, ...(sent ? [{ path: sent.path, direction: 'out' }] : [])];
    const ins = db.prepare(`INSERT OR IGNORE INTO emails(id, account_id, mailbox, direction, uid, message_id, day, date, from_name, from_addr, recipients, subject)
      VALUES (@id, @account_id, @mailbox, @direction, @uid, @message_id, @day, @date, @from_name, @from_addr, @recipients, @subject)`);
    for (const tgt of targets) {
      const lock = await c.getMailboxLock(tgt.path);
      try {
        const st = state[tgt.path] || {};
        const validity = String(c.mailbox.uidValidity);
        if (st.uidValidity !== validity) { db.prepare('DELETE FROM emails WHERE account_id = ? AND mailbox = ?').run(acc.id, tgt.path); st.lastUid = 0; st.uidValidity = validity; }
        let range;
        if (st.lastUid) range = { uid: `${st.lastUid + 1}:*` };
        else {
          const since = new Date(Date.now() - (acc.days_back || 365) * 864e5);
          const uids = await c.search({ since }, { uid: true });
          range = uids.length ? { uid: uids.join(',') } : null;
        }
        if (range) {
          const batch = [];
          for await (const m of c.fetch(range.uid, { uid: true, envelope: true, internalDate: true }, { uid: true })) {
            if (st.lastUid && m.uid <= st.lastUid) continue;
            const env = m.envelope || {};
            const date = env.date || m.internalDate || new Date();
            const from = (env.from || [])[0] || {};
            batch.push({
              id: uuid(), account_id: acc.id, mailbox: tgt.path, direction: tgt.direction, uid: m.uid, message_id: env.messageId || null,
              day: localDay(date), date: new Date(date).toISOString(), from_name: from.name || '', from_addr: from.address || '',
              recipients: (env.to || []).map(a => a.name ? `${a.name} <${a.address}>` : a.address).join(', ').slice(0, 1000),
              subject: String(env.subject || '').slice(0, 500),
            });
            st.lastUid = Math.max(st.lastUid || 0, m.uid);
          }
          db.transaction(() => { for (const r of batch) added += ins.run(r).changes; })();
        }
        state[tgt.path] = st;
      } finally { lock.release(); }
    }
    await c.logout();
    db.prepare('UPDATE email_accounts SET state = ?, last_sync = ?, last_error = NULL WHERE id = ?').run(JSON.stringify(state), now(), acc.id);
    return { ok: true, added };
  } catch (e) {
    try { c.close(); } catch {}
    db.prepare('UPDATE email_accounts SET state = ?, last_error = ? WHERE id = ?').run(JSON.stringify(state), friendly(e), acc.id);
    return { ok: false, error: friendly(e), added };
  }
}

let running = false;
async function syncAll(db) {
  if (running) return;
  running = true;
  try { for (const a of db.prepare('SELECT * FROM email_accounts WHERE enabled = 1').all()) await syncAccount(db, a); }
  finally { running = false; }
}

module.exports = { PRESETS, testAccount, syncAccount, syncAll };
