'use strict';

// Regression for the reproduced Windows "poll error": a command line containing
// a non-ASCII character (e.g. a smart quote) used to corrupt ConvertTo-Json's
// output under PowerShell 5.1's default OEM console encoding, breaking
// JSON.parse for the ENTIRE batch, not just the offending row. See
// buildWindowsScript() in lib/enumerate.js for the fix (force UTF-8 output
// encoding before ConvertTo-Json runs).

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { listProcesses } = require('../lib/enumerate');
const { compileTools } = require('../lib/detect');

if (process.platform !== 'win32') {
  test('skipped: Windows-only encoding regression', { skip: true }, () => {});
} else {
  test('live enumeration survives a non-ASCII (smart-quote) command line argument', async () => {
    const marker = `afs-enc-test-“needle”`; // U+201C/U+201D curly quotes
    // node.exe is always a candidate (interpreter-hosted detection), so a real
    // node child with a distinctive, non-ASCII-bearing argument gives us a live
    // row to find without needing a configured tool.
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 5000)', marker], {
      windowsHide: true
    });

    try {
      const tools = compileTools(undefined);
      let rows;
      try {
        rows = await listProcesses(tools, () => {});
      } catch (err) {
        assert.fail(`listProcesses must not throw on a non-ASCII command line: ${err.message}`);
      }

      assert.ok(Array.isArray(rows), 'listProcesses must still return an array for the whole batch');

      const found = rows.find((r) => typeof r.CommandLine === 'string' && r.CommandLine.includes('afs-enc-test-'));
      assert.ok(found, 'the spawned process with a non-ASCII argument must be enumerated');
      assert.ok(
        found.CommandLine.includes('“') && found.CommandLine.includes('”'),
        `non-ASCII characters must round-trip intact, got: ${JSON.stringify(found.CommandLine)}`
      );
    } finally {
      try { child.kill(); } catch (_) { /* ignore */ }
    }
  });
}
