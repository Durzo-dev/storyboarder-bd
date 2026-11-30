// tools/app-driver.mjs — starts the real application, unseen, and drives it (docs/en/testing-method.md,
// « Driving the application »).
//
// For checking a change on screen without anyone at the keyboard, while the computer is in use:
//   - the window is never shown (STORYBOARD_HIDDEN, electron/dev-harness.js): no window on the desktop, no
//     focus taken, no mouse; the page still draws, screenshots work;
//   - the application gets a data folder of its own, in the system's temp folder (STORYBOARD_USER_DATA):
//     the user's settings, Projects and AI connection are never touched, and a copy the user has open keeps
//     running beside it;
//   - this process and everything it starts run at the lowest priority (os.setPriority), and the
//     application is limited to its own window;
//   - whatever would leave the application (a link opened in the browser, a file shown in its folder, a
//     native dialog) is recorded instead of done (`calls`), so nothing pops up on the desktop.
//
// The AI connection (MCP) is turned on, on a free port of its own: `mcp(tool, args)` calls a tool exactly
// as an AI would, with no AI client to restart.
//
// Command line (each run starts the application, does its job and closes it):
//   node tools/app-driver.mjs shot <out.png> [--project file.json] [--eval "js"] [--size 1280x860]
//   node tools/app-driver.mjs mcp <tool> ['{"json":"args"}'] [--project file.json] [--out image.jpg]
//   node tools/app-driver.mjs tools                       the AI tools the application offers
// Options: --software (WebGL drawn by the processor, SwiftShader), --lang en|fr, --keep (keep the data folder),
// --strict (exit 1 on any error thrown in the page), --wait <ms> (before the screenshot).

import { mkdtempSync, mkdirSync, writeFileSync, copyFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir, setPriority, constants as osConstants } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'node:net';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

/** Lowest priority for this process; the processes it starts inherit it (Windows and Linux alike). */
export function lowerPriority() {
  try { setPriority(0, osConstants.priority.PRIORITY_LOW); } catch { /* not allowed: carry on */ }
}

/**
 * Lowers every process of the application again. They inherit the low priority, but Chromium raises
 * some of its threads itself where it is allowed to (seen on Linux as root: the browser's main thread at
 * nice -8): set back to low here, once the window has loaded.
 */
async function lowerAppPriority(app) {
  const pids = await app.evaluate(({ app: a }) => a.getAppMetrics().map(m => m.pid));
  for (const pid of pids) {
    try { setPriority(pid, osConstants.priority.PRIORITY_LOW); } catch { /* gone, or not allowed */ }
  }
}

/** A free TCP port on 127.0.0.1. */
function freePort() {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  });
}

/**
 * The command-line switches Electron gets. PURE. `software`: WebGL by SwiftShader (no graphics card used).
 */
export function electronSwitches({ software = false, platform = process.platform } = {}) {
  const s = [];
  // Linux (a server, a container): no graphics card to count on, WebGL is drawn by SwiftShader.
  if (software || platform === 'linux') s.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader');
  // Keep to what one window needs: no background networking, no spare renderer processes.
  s.push('--disable-background-networking', '--renderer-process-limit=2');
  return s;
}

/**
 * Linux without a display: a virtual one (Xvfb), started here and stopped with the application. Electron
 * cannot draw without one (Ozone's headless platform crashes it). Returns { env, stop } or null.
 */
async function virtualDisplay() {
  if (process.platform !== 'linux' || process.env.DISPLAY || process.env.WAYLAND_DISPLAY) return null;
  const { spawn } = await import('node:child_process');
  const { existsSync } = await import('node:fs');
  let n = 90 + Math.floor(Math.random() * 400);
  while (existsSync(`/tmp/.X11-unix/X${n}`) || existsSync(`/tmp/.X${n}-lock`)) n++;
  const xvfb = spawn('Xvfb', [`:${n}`, '-screen', '0', '1920x1080x24', '-nolisten', 'tcp'], { stdio: 'ignore' });
  xvfb.on('error', () => {});
  for (let i = 0; i < 100 && !existsSync(`/tmp/.X11-unix/X${n}`); i++) await new Promise(r => setTimeout(r, 50));
  if (!existsSync(`/tmp/.X11-unix/X${n}`)) { xvfb.kill(); throw new Error('Xvfb did not start (apt-get install xvfb)'); }
  return { env: { DISPLAY: `:${n}` }, stop: () => xvfb.kill() };
}

/**
 * The settings.json the driven application starts with. PURE. `projectsDir`: its Projects folder;
 * `lastFilePath`: a Project to open at once (or null); `lang`: 'en' | 'fr'; `extra`: any other setting.
 */
export function drivenSettings({ projectsDir, lastFilePath = null, lang = 'en', extra = {} }) {
  return { projectsDir, lang, mcpEnabled: true, ...(lastFilePath ? { lastFilePath } : {}), ...extra };
}

/**
 * Starts the application. Returns { app, page, dir, port, calls, mcp, screenshot, evaluate, close }.
 * `project`: a Project file (.json) copied into the driven Projects folder and opened at start.
 * `tape`: 'record:<folder>' or 'replay:<folder>', a real place's requests recorded or replayed
 * (electron/bibliotheque/request-tape.js); `env`: more environment variables for the application.
 */
export async function launchApp({ project = null, size = '1280x860', software = false, lang = 'en', settings = {}, keep = false, tape = null, env = {} } = {}) {
  lowerPriority();
  const { _electron: electron } = require('playwright-core');
  const dir = mkdtempSync(join(tmpdir(), 'storyboarder-driven-'));
  const userData = join(dir, 'user-data');
  const projectsDir = join(dir, 'Projets');
  mkdirSync(userData, { recursive: true });
  mkdirSync(projectsDir, { recursive: true });
  let lastFilePath = null;
  if (project) {
    lastFilePath = join(projectsDir, basename(project));
    copyFileSync(project, lastFilePath);
  }
  const port = await freePort();
  writeFileSync(join(userData, 'settings.json'), JSON.stringify(drivenSettings({ projectsDir, lastFilePath, lang, extra: settings })));
  writeFileSync(join(userData, 'mcp.json'), JSON.stringify({ port }));

  const screen = await virtualDisplay();
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [...electronSwitches({ software }), ROOT],
    cwd: ROOT,
    env: {
      ...process.env,
      ...(screen ? screen.env : {}),
      STORYBOARD_USER_DATA: userData,
      STORYBOARD_HIDDEN: '1',
      STORYBOARD_SIZE: size,
      ELECTRON_DISABLE_SECURITY_WARNINGS: '1',
      ...(tape ? { STORYBOARD_TAPE: tape } : {}),
      ...env,
    },
  });
  // Nothing leaves the application: links, folders, dialogs are recorded and answered « cancelled ».
  await app.evaluate(({ shell, dialog }) => {
    const calls = (globalThis.__drivenCalls = []);
    const record = (name, value) => (...args) => { calls.push({ name, args: JSON.parse(JSON.stringify(args.filter(a => typeof a !== 'object' || !a || !a.webContents))) }); return value(); };
    shell.openExternal = record('shell.openExternal', () => Promise.resolve());
    shell.openPath = record('shell.openPath', () => Promise.resolve(''));
    shell.showItemInFolder = record('shell.showItemInFolder', () => undefined);
    dialog.showOpenDialog = record('dialog.showOpenDialog', () => Promise.resolve({ canceled: true, filePaths: [] }));
    dialog.showSaveDialog = record('dialog.showSaveDialog', () => Promise.resolve({ canceled: true }));
    dialog.showMessageBox = record('dialog.showMessageBox', () => Promise.resolve({ response: 0, checkboxChecked: false }));
    dialog.showErrorBox = record('dialog.showErrorBox', () => undefined);
  });
  const page = await app.firstWindow();
  await page.waitForLoadState('load');
  await lowerAppPriority(app);

  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e && e.message || e)));

  async function mcp(tool, args = {}) {
    const { token } = JSON.parse(readFileSync(join(userData, 'mcp.json'), 'utf-8'));
    const call = async (method, params, id) => {
      const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`MCP ${method}: HTTP ${res.status} ${text}`);
      const msg = JSON.parse(text);
      if (msg.error) throw new Error(`MCP ${method}: ${msg.error.message}`);
      return msg.result;
    };
    // The window answers once loaded; the endpoint says « still opening » until then.
    for (let i = 0; ; i++) {
      try { await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'app-driver', version: '1' } }, 0); break; }
      catch (e) { if (i > 40) throw e; await new Promise(r => setTimeout(r, 500)); }
    }
    return tool === null ? call('tools/list', {}, 1) : call('tools/call', { name: tool, arguments: args }, 1);
  }

  return {
    app, page, dir, port, errors,
    calls: () => app.evaluate(() => globalThis.__drivenCalls || []),
    /** The requests a replayed tape did not hold (none: the replay is complete). */
    tapeMissing: () => app.evaluate(() => (globalThis.__drivenTape ? [...globalThis.__drivenTape.missing] : [])),
    mcp,
    evaluate: (fn, arg) => page.evaluate(fn, arg),
    screenshot: (path) => page.screenshot({ path, animations: 'disabled' }),
    async close() {
      // The window's « close » asks the user about unsaved changes: exit the process instead.
      try { await app.evaluate(({ app: a }) => a.exit(0)); } catch { /* already gone */ }
      try { await app.close(); } catch { /* already gone */ }
      if (screen) screen.stop();
      if (!keep) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}

/** Waits until the application has drawn its first view (the page is idle for two frames). */
export async function settle(page, ms = 800) {
  await page.evaluate(() => new Promise(r => globalThis.requestAnimationFrame(() => globalThis.requestAnimationFrame(r))));
  await page.waitForTimeout(ms);
}

/** Reads `--name value` and bare `--flag` options. PURE. */
export function parseArgs(argv) {
  const positional = [], options = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { positional.push(a); continue; }
    const name = a.slice(2);
    if (['software', 'keep', 'strict'].includes(name)) options[name] = true;
    else options[name] = argv[++i];
  }
  return { positional, options };
}

async function main(argv) {
  const { positional: [command, ...rest], options } = parseArgs(argv);
  if (!['shot', 'mcp', 'tools'].includes(command)) {
    console.error('usage: node tools/app-driver.mjs shot <out.png> | mcp <tool> [json] | tools   (see the file header)');
    process.exit(2);
  }
  const driven = await launchApp({
    project: options.project || null, size: options.size || '1280x860', software: !!options.software,
    lang: options.lang || 'en', keep: !!options.keep,
  });
  let code = 0;
  try {
    if (command === 'shot') {
      await settle(driven.page, Number(options.wait || 1500));
      if (options.eval) {
        console.log(JSON.stringify(await driven.page.evaluate(options.eval)));
        await settle(driven.page, 500);
      }
      await driven.screenshot(rest[0] || 'shot.png');
      console.log(`screenshot: ${rest[0] || 'shot.png'}`);
    } else if (command === 'tools') {
      const { tools } = await driven.mcp(null);
      for (const t of tools) console.log(`${t.name}: ${t.description.split('\n')[0]}`);
    } else {
      const result = await driven.mcp(rest[0], rest[1] ? JSON.parse(rest[1]) : {});
      for (const part of result.content || []) {
        if (part.type === 'image' && options.out) { writeFileSync(options.out, Buffer.from(part.data, 'base64')); console.log(`image: ${options.out}`); }
        else if (part.type === 'text') console.log(part.text);
      }
      if (result.isError) code = 1;
    }
    // Reported always; fatal with --strict only (a screenshot of a page that threw is still worth having).
    if (driven.errors.length) { console.error('page errors:\n' + driven.errors.join('\n')); if (options.strict) code = 1; }
    const calls = await driven.calls();
    if (calls.length) console.log('blocked on the way out: ' + JSON.stringify(calls));
  } finally {
    await driven.close();
    if (options.keep) console.log(`data folder kept: ${driven.dir}`);
  }
  process.exit(code);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main(process.argv.slice(2)).catch((e) => { console.error(e); process.exit(1); });
}
