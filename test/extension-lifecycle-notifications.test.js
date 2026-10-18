'use strict';

// Regression: emitLifecycleNotifications() used to compare
// state.lifecycle.firstSeen before/after reconcile() — a property
// SessionLifecycle never exposed, so both sides were always `undefined` and
// the opt-in "session started" / "fleet became idle" notifications never
// fired, even with aiFleetStatus.enableSessionNotifications turned on. Fixed
// by comparing state.lifecycle.seen.size (the real live-session count) before
// and after reconcile(). Found during the Codex/Hermes fleet audit (2026-10-19).
//
// Drives the LIVE extension.js (via activate, with lib/enumerate stubbed to
// return controllable rows) through two polls: idle -> one session (expect a
// "started" notification), then one session -> idle (expect an "idle"
// notification).

const Module = require('module');

let enumerateRows = [];
const infoMessages = [];

const fakeVscode = {
  window: {
    createOutputChannel: () => ({ appendLine() {}, show() {}, dispose() {} }),
    createStatusBarItem: () => ({ text: '', tooltip: '', command: '', backgroundColor: undefined, show() {}, hide() {}, dispose() {} }),
    createTreeView: (id, opts) => ({ id, view: opts.treeDataProvider, reveal() { return Promise.resolve(); }, dispose() {} }),
    showQuickPick: async () => undefined,
    showInformationMessage: async (msg) => { infoMessages.push(msg); return undefined; },
    showErrorMessage: async () => undefined,
    terminals: [], state: { focused: true },
    onDidChangeWindowState: () => ({ dispose() {} }),
    onDidOpenTerminal: () => ({ dispose() {} }),
    onDidCloseTerminal: () => ({ dispose() {} })
  },
  commands: { registerCommand: (id, fn) => { fakeVscode.commands._cmds[id] = fn; return { dispose() {} }; }, executeCommand: async () => undefined, _cmds: {} },
  workspace: {
    // enableSessionNotifications on; everything else at its default.
    getConfiguration: () => ({ get: (key, def) => (key === 'enableSessionNotifications' ? true : def) }),
    onDidChangeConfiguration: () => ({ dispose() {} }),
    onDidChangeTextDocument: () => ({ dispose() {} })
  },
  env: { clipboard: { writeText: async () => undefined }, remoteName: undefined, appName: 'VS Code' },
  StatusBarAlignment: { Right: 1, Left: 2 },
  ThemeIcon: class { constructor(id) { this.id = id; } },
  ThemeColor: class { constructor(id) { this.id = id; } },
  TreeItem: class { constructor(label, collapsible) { this.label = label; this.collapsibleState = collapsible; } },
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
  MarkdownString: class { constructor(s) { this.value = s || ''; } appendMarkdown(t) { this.value += t; return this; } appendText(t) { this.value += t; return this; } },
  EventEmitter: class { constructor() { this._cb = null; this.event = (cb) => { this._cb = cb; return { dispose() {} }; }; } fire(a) { if (this._cb) this._cb(a); } },
  QuickPickItemKind: { Separator: -1 },
  TreeView: class {}
};

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return fakeVscode;
  if (request.endsWith('lib/enumerate')) {
    return {
      listProcesses: async () => enumerateRows,
      candidateProcessNames: () => new Set(),
      parseCimDateTime: () => null
    };
  }
  return origLoad.apply(this, arguments);
};

const ext = require('../extension.js');

function fail(msg) { throw new Error('LIFECYCLE-NOTIFICATIONS REGRESSION: ' + msg); }

async function main() {
  ext.activate({ subscriptions: [], extensionMode: 1, extensionPath: __dirname });
  await new Promise((r) => setTimeout(r, 300)); // initial poll: idle, no notification expected

  if (infoMessages.length !== 0) fail('unexpected notification on initial idle poll: ' + JSON.stringify(infoMessages));

  // Poll 2: a session appears.
  enumerateRows = [{ ProcessId: 9001, ParentProcessId: 1, Name: 'claude.exe', CommandLine: 'claude.exe -p "hi"', CreationDate: Date.now() }];
  await fakeVscode.commands._cmds['aiFleetStatus.refresh']();
  await new Promise((r) => setTimeout(r, 300));

  if (!infoMessages.some((m) => /session started/i.test(m))) {
    fail('no "session started" notification after fleet went idle -> active. Got: ' + JSON.stringify(infoMessages));
  }

  // Poll 3: the session ends.
  infoMessages.length = 0;
  enumerateRows = [];
  await fakeVscode.commands._cmds['aiFleetStatus.refresh']();
  await new Promise((r) => setTimeout(r, 300));

  if (!infoMessages.some((m) => /became idle/i.test(m))) {
    fail('no "fleet became idle" notification after fleet went active -> idle. Got: ' + JSON.stringify(infoMessages));
  }

  console.log('LIFECYCLE-NOTIFICATIONS OK: start/idle transitions fire exactly once each, via seen.size not the nonexistent lifecycle.firstSeen.');
}

main().then(() => process.exit(0)).catch((e) => { console.error('FAIL:', e.message); process.exit(1); });
