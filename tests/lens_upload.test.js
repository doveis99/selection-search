// Tests for capture/lens_upload.js. Run with: node --test "tests/*.test.js"

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'capture', 'lens_upload.js'), 'utf8');
const capture = fs.readFileSync(path.join(__dirname, '..', 'background', 'capture.js'), 'utf8');

const NOW = 1000000000;

// A Google page. mark is the value stored by the background script, undefined for none.
function load({pathname = '/', mark, storageError = false, top = true} = {}) {
    const state = {reads: [], messages: []};
    const window = {location: {pathname}};
    window.top = top ? window : {};
    const context = vm.createContext({
        window,
        Date: class extends Date {static now() {return NOW;}},
        chrome: {
            runtime: {
                lastError: undefined,
                sendMessage(message, callback) {state.messages.push(message.action); callback({task: null});},
            },
            storage: {local: {get(key, callback) {
                state.reads.push(key);
                context.chrome.runtime.lastError = storageError ? {message: 'failed'} : undefined;
                callback(mark === undefined ? {} : {[key]: mark});
                context.chrome.runtime.lastError = undefined;
            }}},
            i18n: {getMessage: key => key},
        },
    });
    vm.runInContext(source, context);
    return state;
}

test('a google start page does not ask the background script when no image is waiting', () => {
    const state = load();
    assert.deepEqual(state.reads, ['capture_lens_pending']);
    assert.deepEqual(state.messages, []);
});

test('the image is asked for while one is marked as waiting', () => {
    assert.deepEqual(load({mark: NOW - 5000}).messages, ['getLensTask']);
    // The clock of the mark can be a little ahead
    assert.deepEqual(load({mark: NOW + 5000}).messages, ['getLensTask']);
});

test('an old mark, or one that is not a time, is ignored', () => {
    assert.deepEqual(load({mark: NOW - 31 * 60 * 1000}).messages, []);
    assert.deepEqual(load({mark: 'yes'}).messages, []);
});

test('the background script is asked when the mark can not be read', () => {
    assert.deepEqual(load({storageError: true}).messages, ['getLensTask']);
});

test('other google pages and frames do nothing', () => {
    assert.deepEqual(load({pathname: '/search', mark: NOW}).reads, []);
    assert.deepEqual(load({top: false, mark: NOW}).reads, []);
});

test('the key and the age of the mark match the background script', () => {
    const key = /const PENDING_KEY = '([^']+)'/.exec(source)[1];
    assert.match(capture, new RegExp(`const CAPTURE_LENS_PENDING_KEY = '${key}';`));
    assert.match(source, /const PENDING_MAX_AGE = 30 \* 60 \* 1000;/);
    assert.match(capture, /const CAPTURE_TASK_TTL = 30 \* 60 \* 1000;/);
});
