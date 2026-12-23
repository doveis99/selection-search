// Tests for the fixes of 0.10.1: resetting, syncing, sorting, the "%s" engine and the
// hotkeys in text fields. Run with: node --test tests/fixes_0_10_1.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

function load(stored = {}) {
    const state = {sync: {}, notifications: []};
    const context = vm.createContext({
        console,
        i18n: key => key,
        chrome: {
            runtime: {},
            notifications: {create: details => state.notifications.push(details)},
            storage: {sync: {
                set: (data, callback) => { Object.assign(state.sync, plain(data)); callback(); },
                remove: keys => [].concat(keys).forEach(key => delete state.sync[key]),
            }},
        },
    });
    const files = ['common/browsersupport.js', 'background/storage.js', 'background/sync.js', 'background/click-counter.js'];
    vm.runInContext(files.map(read).join('\n') + '\nglobalThis.api = {Storage, Sync, ClickCounter};', context);
    context.api.Storage.setData(stored);
    return {...context.api, state};
}

const G = {name: 'G', url: 'https://g.test/?q=%s'};
const N = {name: 'N', url: 'https://n.test/?q=%s'};
const Y = {name: 'Y', url: 'https://y.test/?q=%s'};
const folder = (name, engines, extra = {}) => ({name, url: '', is_submenu: true, engines, ...extra});


test('a reset clears everything and turns syncing off', () => {
    const {Storage} = load({searchEngines: [G], options: {newtab: true}, blacklist: ['a.test'], 'click-count': {x: 1}, styleSheet: 'a{}'});
    Storage.reset();
    assert.equal(Storage.isSyncEnabled(), false);
    assert.equal(Storage.getOptions().newtab, false);
    assert.deepEqual(plain(Storage.getBlacklistDefinitions()), []);
    assert.deepEqual(plain(Storage.getClickCount()), {});
    assert.deepEqual(plain(Storage.getSearchEngines()).map(en => en.name), ['Google', 'Youtube', 'Stackoverflow']);
});

test('values that were removed from the local storage are forgotten', () => {
    const {Storage} = load({searchEngines: [G], options: {newtab: true}});
    Storage.replaceData({options: {newtab: true}});
    assert.equal(Storage.getSearchEngines()[0].name, 'Google');
    assert.equal(Storage.getOptions().newtab, true);
    // The store itself still works
    Storage.clear();
    assert.equal(Storage.getOptions().newtab, false);
});

test('synced engines stay below the size of an item and are read back', () => {
    const engines = [1, 2, 3, 4].map(i => ({name: 'AI ' + i, url: 'https://a.test/?q=<b>"\\' + '요약해줘😀'.repeat(700) + '%s'}));
    const {Storage, Sync, state} = load({searchEngines: engines});
    Sync.saveStorage(Storage);
    assert.ok(state.sync.engines_chunk_count > 1);
    for (const [key, value] of Object.entries(state.sync)) {
        const stored = JSON.stringify(value).replace(/[<>]/g, '\\u003C');
        assert.ok(Buffer.byteLength(stored) + key.length <= 8192, `${key}: ${Buffer.byteLength(stored)}`);
    }
    const other = load({searchEngines: [G]});
    other.Sync.loadStorage(other.Storage, state.sync);
    assert.deepEqual(plain(other.Storage.getSearchEngines()), engines);
});

test('synced engines that can not be read do not replace the engines', () => {
    const {Storage, Sync, state} = load({searchEngines: [G]});
    Sync.loadStorage(Storage, {engines_chunk_count: 2, engines_chunk_0: '[{"name"'});
    assert.deepEqual(plain(Storage.getSearchEngines()), [G]);
    assert.equal(state.notifications.length, 1);
});

test('engines that are left out are not synced, also inside submenus, and are kept', () => {
    const local = [{...G, nosync: true}, folder('F', [N, {...Y, nosync: true}, G]), folder('F', [{...N, nosync: true}])];
    const {Storage, Sync, state} = load({searchEngines: local});
    Sync.saveStorage(Storage);
    assert.deepEqual(state.sync.engines, [folder('F', [N, G]), folder('F', [])]);
    // What this browser saved comes back as a change
    Sync.loadStorage(Storage, state.sync);
    assert.deepEqual(plain(Storage.getSearchEngines()), local);
    Sync.loadStorage(Storage, state.sync);
    assert.deepEqual(plain(Storage.getSearchEngines()), local);
});

test('left out engines survive changes of the submenu in another browser', () => {
    const {Storage, Sync} = load({searchEngines: [folder('F', [N, {...Y, nosync: true}])]});
    Sync.loadStorage(Storage, {engines: [G, folder('F', [G])]});
    assert.deepEqual(plain(Storage.getSearchEngines()), [G, folder('F', [G, {...Y, nosync: true}])]);
    // The submenu was deleted there
    Sync.loadStorage(Storage, {engines: [G]});
    assert.deepEqual(plain(Storage.getSearchEngines()), [G, folder('F', [{...Y, nosync: true}])]);
});

test('engines that older versions synced by mistake are not added twice', () => {
    const local = [folder('F', [N, {...Y, nosync: true}])];
    const {Storage, Sync} = load({searchEngines: local});
    Sync.loadStorage(Storage, {engines: plain(local)});
    assert.deepEqual(plain(Storage.getSearchEngines()), local);
});

test('sorting by clicks does not change the stored order in submenus', () => {
    const {Storage, ClickCounter} = load({searchEngines: [folder('F', [G, {is_separator: true}, N, Y])]});
    const counter = new ClickCounter(Storage);
    counter.clicked(Y);
    const sorted = counter.sortEngines(Storage.getSearchEngines());
    assert.deepEqual(plain(sorted[0].engines.map(en => en.name || '-')), ['Y', '-', 'G', 'N']);
    assert.deepEqual(plain(Storage.getSearchEngines()[0].engines.map(en => en.name || '-')), ['G', '-', 'N', 'Y']);
});

test('the engine "%s" opens the selected address', () => {
    const context = vm.createContext({console, chrome: {runtime: {getURL: url => url}}});
    vm.runInContext(read('common/actionutils.js') + '\nglobalThis.BaseActionUtils = BaseActionUtils;', context);
    const utils = new context.BaseActionUtils();
    const open = selection => utils.createSearchUrl({url: '%s'}, selection);
    assert.equal(open('https://example.com/a?b=c d'), 'https://example.com/a?b=c d');
    assert.equal(open(' example.com/a '), 'http://example.com/a');
    assert.equal(open(''), '');
});


function loadHotKeys(engines, options, target) {
    const listeners = {};
    const opened = [];
    const context = vm.createContext({
        console,
        document: {activeElement: target, addEventListener: (type, fn) => { listeners[type] = fn; }},
        window: {addEventListener() {}},
        SelectionUtil: function () { this.hasSelection = () => true; this.getSelection = () => 'x'; },
    });
    vm.runInContext(read('popup/event_utils.js') + read('popup/search_engine_hotkeys.js') + '\nglobalThis.run = SearchEngineHotKeys;', context);
    context.run(engines, options, {
        openEngine: en => opened.push(en.name),
        openAllInSubmenu: en => opened.push('all ' + en.name),
        isSubmenuWithUrl: en => Boolean(en.is_submenu && en.url),
    });
    listeners.selectionchange();
    return (which, key, extra = {}) => {
        opened.length = 0;
        const event = {which, key, target, composedPath: () => [target], ...extra};
        listeners.keydown(event);
        listeners.keyup(event);
        return opened.slice();
    };
}

const element = nodeName => ({nodeType: 1, nodeName, getAttribute: () => null, isContentEditable: false});

test('typing over selected text in a text field does not start a hotkey', () => {
    const engines = [{...G, hotkey: [71]}, {...N, hotkey: [113]}];
    const inInput = loadHotKeys(engines, {show_in_inputs: true}, element('INPUT'));
    assert.deepEqual(inInput(71, 'g'), []);
    assert.deepEqual(inInput(71, 'Process'), []);
    assert.deepEqual(inInput(71, 'g', {altKey: true}), ['G']);
    assert.deepEqual(inInput(113, 'F2'), ['N']);
    assert.deepEqual(loadHotKeys(engines, {show_in_inputs: true}, element('DIV'))(71, 'g'), ['G']);
    // The query box of the toolbar popup
    assert.deepEqual(loadHotKeys(engines, {show_in_inputs: true, hotkeys_while_typing: true}, element('INPUT'))(71, 'g'), ['G']);
});

test('the hotkey of a submenu opens all or its url, not both', () => {
    const page = element('DIV');
    const press = extra => loadHotKeys([{...folder('F', [G]), url: 'https://f.test/', hotkey: [70], ...extra}], {}, page)(70, 'f');
    assert.deepEqual(press({openall: true}), ['all F']);
    assert.deepEqual(press({}), ['F']);
});
