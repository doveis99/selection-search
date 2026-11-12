// Tests for background/storage.js. Run with: node --test "tests/*.test.js"

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const source = read('background/storage.js');

function load() {
    const state = {notifications: []};
    const context = vm.createContext({
        console,
        i18n: key => key,
        chrome: {notifications: {create: details => state.notifications.push(details)}},
    });
    vm.runInContext(source + '\nglobalThis.api = {Storage};', context);
    return {Storage: context.api.Storage, state};
}

const OLD_STYLE = '.popup li:first-child { color: red; }';

test('the storage upgrades compare the numbers of the versions, not their text', () => {
    // As text 0.8.10 is older than 0.8.4, and the fix of 0.8.4 would run again
    const newer = load();
    newer.Storage.setStyle(OLD_STYLE);
    newer.Storage.storage_upgrades('0.8.10');
    assert.equal(newer.Storage.getStyle(''), OLD_STYLE);

    const older = load();
    older.Storage.setStyle(OLD_STYLE);
    older.Storage.storage_upgrades('0.8.3');
    assert.notEqual(older.Storage.getStyle(''), OLD_STYLE);
});

test('current settings are left alone by the storage upgrades', () => {
    for (const version of ['0.9.9', '0.9.16', '0.9.21', '0.10.0', undefined]) {
        const {Storage, state} = load();
        Storage.setStyle(OLD_STYLE);
        Storage.storage_upgrades(version);
        assert.equal(Storage.getStyle(''), OLD_STYLE, String(version));
        assert.equal(state.notifications.length, 0, String(version));
    }
});

test('the stored version is the version of the manifest', () => {
    assert.match(read('background/init.js'), /CURRENT_VERSION = chrome\.runtime\.getManifest\(\)\.version;/);
});

// sites/ai_chat.js runs in the pages of the chats and can't load the settings code, so it
// has its own copy of the defaults of its options
test('the defaults of the ai chat options are the same in the page script', () => {
    const block = /const DEFAULT_OPTIONS = (\{[^}]*\});/.exec(read('sites/ai_chat.js'));
    assert.ok(block, 'DEFAULT_OPTIONS not found');
    const pageDefaults = vm.runInNewContext('(' + block[1] + ')');
    const defaults = load().Storage.getOptions();

    assert.ok(Object.keys(pageDefaults).length > 0);
    for (const [key, value] of Object.entries(pageDefaults)) {
        assert.equal(defaults[key], value, key);
    }
    // And no ai chat option is missing in the page script
    const aiChatOptions = Object.keys(defaults).filter(key => key.startsWith('ai_chat_'));
    assert.deepEqual(aiChatOptions.sort(), Object.keys(pageDefaults).sort());
});
