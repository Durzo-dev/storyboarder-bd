// tools/run-low.mjs — runs a command at the lowest priority, so the computer stays responsive meanwhile.
//
//   node tools/run-low.mjs <command> [args…]
//
// This process lowers its own priority, then starts the command, which inherits it (Windows: the
// priority class; Linux and macOS: the nice value), and so do the processes the command starts. Exits
// with the command's code. Used by `npm run test:low` and `npm run test:app`.

import { spawn } from 'node:child_process';
import { setPriority, constants } from 'node:os';

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error('usage: node tools/run-low.mjs <command> [args…]');
  process.exit(2);
}
try { setPriority(0, constants.priority.PRIORITY_LOW); } catch { /* not allowed: run anyway */ }
// `shell` on Windows only: `npm` and `npx` are .cmd files there, which spawn cannot start directly.
const child = spawn(command, args, { stdio: 'inherit', shell: process.platform === 'win32' });
child.on('exit', (code, signal) => process.exit(signal ? 1 : code ?? 1));
child.on('error', (e) => { console.error(e.message); process.exit(1); });
