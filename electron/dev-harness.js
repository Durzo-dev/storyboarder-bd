// THE DRIVEN MODE (docs/en/testing-method.md, « Driving the application »): in development only, three
// environment variables let a script start the application without disturbing the person at the computer.
//
//   STORYBOARD_USER_DATA  a data folder of its own (settings, mcp.json, window state): the user's real one
//                         is never read nor written, and the driven copy can run beside the user's.
//   STORYBOARD_HIDDEN     '1': the window is never shown (no window opens on the desktop, focus is never
//                         taken); the page still draws, and screenshots work.
//   STORYBOARD_SIZE       'WIDTHxHEIGHT': the window's size, for screenshots that compare from one run to
//                         the next.
//   STORYBOARD_TAPE       'record:<folder>' or 'replay:<folder>': a real place's requests written to a folder,
//                         or read from it with the network never asked (bibliotheque/request-tape.js).
//
// PURE: the decision only. main.js applies it (app.setPath, BrowserWindow options) before anything reads
// the data folder. An installed application ignores all four: none of this is for a user.

/** The smallest size accepted, the window's own minimum (window-state.js). */
const { LARGEUR_MINI, HAUTEUR_MINI } = require('./window-state');
const { tapeOptions } = require('./bibliotheque/request-tape');

/**
 * What the driven mode changes, or null when it is off. `packaged`: app.isPackaged; `env`: process.env.
 * Returns { userData: string|null, hidden: boolean, size: {width,height}|null, tape: {mode,dir}|null }.
 * A size that does not parse, or is below the window's minimum, is refused (thrown), not corrected:
 * a script that asked for a size and silently got another would compare the wrong screenshots.
 */
function harnessOptions({ packaged, env }) {
  if (packaged) return null;
  const userData = typeof env.STORYBOARD_USER_DATA === 'string' && env.STORYBOARD_USER_DATA.trim()
    ? env.STORYBOARD_USER_DATA.trim() : null;
  const hidden = env.STORYBOARD_HIDDEN === '1';
  let size = null;
  if (env.STORYBOARD_SIZE) {
    const m = /^(\d{3,5})x(\d{3,5})$/.exec(String(env.STORYBOARD_SIZE).trim());
    if (!m) throw new Error(`STORYBOARD_SIZE: "${env.STORYBOARD_SIZE}" is not WIDTHxHEIGHT`);
    size = { width: Number(m[1]), height: Number(m[2]) };
    if (size.width < LARGEUR_MINI || size.height < HAUTEUR_MINI) {
      throw new Error(`STORYBOARD_SIZE: ${m[0]} is below the window's minimum ${LARGEUR_MINI}x${HAUTEUR_MINI}`);
    }
  }
  const tape = tapeOptions(env.STORYBOARD_TAPE);
  if (!userData && !hidden && !size && !tape) return null;
  return { userData, hidden, size, tape };
}

module.exports = { harnessOptions };
