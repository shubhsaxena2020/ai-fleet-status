'use strict';

// Regression: compileTools() is invoked with whatever
// `vscode.workspace.getConfiguration('aiFleetStatus').get('tools', undefined)`
// returns, and VS Code's config API returns the package.json-declared schema
// DEFAULT (not `undefined`) whenever the user hasn't customized the setting —
// so this is the path nearly every real activation takes, not a fallback edge
// case. compileDetectorFromConfig() used to read `spec.resumeFlags`, but the
// package.json schema and every contributed default tool entry use
// `resumeSubcommands` — so resume-session classification silently never
// fired for any built-in tool out of the box. Found during the Codex/Hermes
// fleet audit (2026-10-19).

const test = require('node:test');
const assert = require('node:assert/strict');
const pkg = require('../package.json');
const { compileTools, detect } = require('../lib/detect');

function getContributedDefaultTools() {
  return pkg.contributes.configuration.properties['aiFleetStatus.tools'].default;
}

test('tools setting description includes an inline configuration example', () => {
  const description = pkg.contributes.configuration.properties['aiFleetStatus.tools'].markdownDescription;
  assert.match(description, /Example:.*processNames/);
});

test('every contributed default tool with resumeSubcommands compiles to a non-empty resumeFlags set', () => {
  const defaults = getContributedDefaultTools();
  const compiled = compileTools(defaults);
  assert.equal(compiled.length, defaults.length, 'every contributed default must compile');

  for (const spec of defaults) {
    const compiledTool = compiled.find((t) => t.id === spec.name);
    assert.ok(compiledTool, `compiled detector found for ${spec.name}`);
    if (Array.isArray(spec.resumeSubcommands) && spec.resumeSubcommands.length > 0) {
      assert.ok(
        compiledTool.resumeFlags.size > 0,
        `${spec.name} declares resumeSubcommands in package.json but compiled to an empty resumeFlags set`
      );
    }
  }
});

test('community built-in detectors are active in contributed defaults', () => {
  const defaults = getContributedDefaultTools();
  const expectedFlags = {
    Aider: ['-m', '--message'],
    Amp: ['-p', '--print', '--json'],
    Crush: ['-p', '--prompt', '--print'],
    'GitHub Copilot CLI': ['-p', '--prompt', '--chat']
  };
  for (const [name, flags] of Object.entries(expectedFlags)) {
    const spec = defaults.find((entry) => entry.name === name);
    assert.ok(spec, `${name} is enabled by default`);
    assert.deepEqual(spec.delegatedFlags, flags, `${name} retains its built-in mode flags`);
  }
});

test('a resume flag from the CONTRIBUTED DEFAULT config (not the hardcoded builtin) classifies as resume end-to-end', () => {
  const defaults = getContributedDefaultTools();
  const claude = defaults.find((t) => t.name === 'Claude Code');
  assert.ok(claude, 'Claude Code present in contributed defaults');
  const resumeFlag = claude.resumeSubcommands[0];
  assert.ok(resumeFlag, 'Claude Code declares at least one resumeSubcommands entry');

  const compiled = compileTools(defaults);
  const det = detect({ Name: 'claude', CommandLine: `claude ${resumeFlag}` }, compiled);
  assert.ok(det, 'a resume-flagged command line must match a detector');
  assert.equal(det.mode, 'resume');
});
