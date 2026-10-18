'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return {};
  return originalLoad.apply(this, arguments);
};
const { _internal } = require('../extension');
Module._load = originalLoad;

test('refresh requested during a poll is queued for an immediate follow-up', () => {
  const state = { disposed: false, pollInFlight: true, refreshPending: false, pollTimer: null };
  _internal.schedulePoll(state, 0);
  assert.equal(state.refreshPending, true);
  assert.equal(state.pollTimer, null, 'do not schedule a timer that the in-flight poll will overwrite');
  assert.equal(_internal.consumeRefreshDelay(state), 0);
  assert.equal(state.refreshPending, false);
});
