// Covers the rule that text files are checked out with LF on every system (.gitattributes), and its
// effect on the sources the tests read: they are read as text and matched against "\n", so a checkout
// in CRLF fails them by the dozen, each with a message that says nothing of the cause.
// Excludes what git itself does with the rule: seen with `git ls-files --eol`.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** The rules of a .gitattributes file, comments and blank lines left out. PURE. */
export function attributeRules(text) {
  return text.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
}

test('attributeRules: comments and blank lines are left out', () => {
  assert.deepEqual(attributeRules('# why\n\n* text=auto eol=lf\r\n  a.txt -text  \n'), ['* text=auto eol=lf', 'a.txt -text']);
  assert.deepEqual(attributeRules(''), []);
});

test('.gitattributes asks for LF on every text file', () => {
  const rules = attributeRules(readFileSync(join(ROOT, '.gitattributes'), 'utf8'));
  assert.ok(rules.includes('* text=auto eol=lf'), 'the rule that keeps a Windows checkout in LF is gone');
  // No rule may ask for CRLF anywhere: one would bring the failures back for the files it names.
  assert.deepEqual(rules.filter(r => /eol=crlf/.test(r)), []);
});

test('the sources hold no CRLF (a checkout made before the rule: delete the tracked files, then git checkout -- .)', () => {
  const withCrlf = [];
  for (const dir of ['src', 'tests', 'tools', 'electron']) {
    for (const name of readdirSync(join(ROOT, dir))) {
      if (!/\.(js|mjs|cjs)$/.test(name)) continue;
      if (readFileSync(join(ROOT, dir, name), 'utf8').includes('\r\n')) withCrlf.push(`${dir}/${name}`);
    }
  }
  // Real value: 0 file. A whole checkout in CRLF gives every file read here.
  assert.deepEqual(withCrlf, []);
});
