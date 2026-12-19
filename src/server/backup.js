// Daily backups: copies of the encrypted database file plus the vault (both are
// needed to restore; neither is readable without your password or recovery key).
const fs = require('fs');
const path = require('path');

function backupNow(db, dbFile, vaultFile, dir, keep = 30) {
  fs.mkdirSync(dir, { recursive: true });
  db.pragma('wal_checkpoint(TRUNCATE)');
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
  const target = path.join(dir, `personal-log-${stamp}`);
  fs.mkdirSync(target);
  fs.copyFileSync(dbFile, path.join(target, 'journal.db'));
  fs.copyFileSync(vaultFile, path.join(target, 'vault.json'));
  const all = fs.readdirSync(dir).filter(n => n.startsWith('personal-log-')).sort();
  for (const old of all.slice(0, Math.max(0, all.length - keep))) {
    fs.rmSync(path.join(dir, old), { recursive: true, force: true });
  }
  return target;
}

function lastBackup(dir) {
  try {
    const all = fs.readdirSync(dir).filter(n => n.startsWith('personal-log-')).sort();
    return all.length ? all[all.length - 1] : null;
  } catch { return null; }
}

module.exports = { backupNow, lastBackup };
