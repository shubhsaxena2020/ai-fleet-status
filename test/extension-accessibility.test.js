'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const fakeVscode = {
  EventEmitter: class { constructor() { this.event = () => ({ dispose() {} }); } fire() {} },
  TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } },
  TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
  ThemeIcon: class { constructor(id) { this.id = id; } }
};
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return fakeVscode;
  return originalLoad.apply(this, arguments);
};
const { _internal } = require('../extension');
Module._load = originalLoad;

test('tree tool, session, and process entries have screen-reader labels', () => {
  const provider = new _internal.FleetTreeDataProvider();
  const session = { id: 's1', displayName: 'Claude Code', mode: 'interactive', rootPid: 42, processCount: 1, members: [{ name: 'claude.exe', pid: 42, commandLine: 'claude' }], confidence: 'high' };
  provider.fleet = { tools: new Map([['claude', { id: 'claude', displayName: 'Claude Code', sessions: [session] }]]), sessions: [session] };
  const tool = provider.getChildren()[0];
  const sessionNode = provider.getChildren(tool)[0];
  const processNode = provider.getChildren(sessionNode)[0];
  assert.match(tool.accessibilityInformation.label, /Claude Code, 1 sessions/);
  assert.match(sessionNode.accessibilityInformation.label, /interactive session/);
  assert.match(processNode.accessibilityInformation.label, /claude.exe, process 42/);
});
