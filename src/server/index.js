#!/usr/bin/env node
// Headless mode: run Personal Log without the desktop window, e.g. as a service.
//   node src/server/index.js --data "D:\PersonalLog"
const path = require('path');
const os = require('os');
const { createServer } = require('./app');
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const dataDir = arg('--data') || process.env.PERSONAL_LOG_DATA || path.join(os.homedir(), 'Documents', 'PersonalLog');
const server = createServer({ dataDir, webDir: path.join(__dirname, '..', '..', 'web', 'dist') });
server.listen().then(({ host, port }) => console.log(`Personal Log running at http://${host === '0.0.0.0' ? 'localhost' : host}:${port} (data: ${dataDir})`));
process.on('SIGINT', () => server.close().then(() => process.exit(0)));
