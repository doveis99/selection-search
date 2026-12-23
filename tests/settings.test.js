// Tests for the settings that were combined or removed in 0.10.0, the search without a
// query and the detection of text fields. Run with: node --test tests/settings.test.js

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

function loadStorage(stored = {}) {
    const context = vm.createContext({console, i18n: key => key, chrome: {notifications: {create() {}}}});
    vm.runInContext(read('background/storage.js') + '\nglobalThis.api = {Storage};', context);
    const Storage = context.api.Storage;
    Storage.setData(stored);
    return Storage;
}

test('the three switches of text fields become one setting', () => {
    const cases = [
        [{show_in_inputs: false, auto_popup_in_inputs: true}, 'off'],
        [{show_in_inputs: true, auto_popup_in_inputs: false}, 'ctrl_click'],
        [{show_in_inputs: true, auto_popup_in_inputs: true}, 'button'],
        [{}, 'ctrl_click'],
    ];
    for (const [stored, mode] of cases) {
        const options = loadStorage({options: stored}).getOptions();
        assert.equal(options.input_mode, mode, JSON.stringify(stored));
        assert.equal(options.show_in_inputs, mode !== 'off');
        assert.equal(options.auto_popup_in_inputs, mode === 'button');
        assert.equal(options.dblclick_in_inputs, mode === 'button');
    }
});

test('a saved text field setting wins over the old switches', () => {
    const options = loadStorage({options: {input_mode: 'off', show_in_inputs: true, auto_popup_in_inputs: true}}).getOptions();
    assert.equal(options.input_mode, 'off');
    assert.equal(options.show_in_inputs, false);
    assert.equal(options.auto_popup_in_inputs, false);
});

test('removed settings that are still stored have no effect', () => {
    const options = loadStorage({options: {circular_menu: true, toolbar_popup: 'disabled'}}).getOptions();
    assert.equal('circular_menu' in options, false);
    assert.equal('toolbar_popup' in options, false);
});

test('syncing is on or off as a whole', () => {
    assert.deepEqual({...loadStorage({sync: {sync_engines: false, sync_settings: true, sync_style: false}}).getSyncOptions()},
        {sync_engines: true, sync_settings: true, sync_style: true});
    assert.deepEqual({...loadStorage({sync: {sync_engines: false, sync_settings: false, sync_style: false}}).getSyncOptions()},
        {sync_engines: false, sync_settings: false, sync_style: false});
});


function loadActionUtils() {
    const context = vm.createContext({console, chrome: {runtime: {getURL: file => 'chrome-extension://id/' + file}}});
    vm.runInContext(read('common/actionutils.js') + '\nglobalThis.utils = new BaseActionUtils();', context);
    const utils = context.utils;
    if (!utils.replaceVariables) utils.replaceVariables = url => url;
    return utils;
}

test('an engine without a query opens its site instead of an empty search', () => {
    const utils = loadActionUtils();
    const home = url => utils.createSearchUrl({url}, '');
    assert.equal(home('https://www.google.com/search?q=%s'), 'https://www.google.com/search');
    assert.equal(home('https://en.wikipedia.org/wiki/%s'), 'https://en.wikipedia.org/wiki/');
    assert.equal(home('https://dict.naver.com/#/search?query=%s'), 'https://dict.naver.com/');
    assert.equal(home('https://gemini.google.com/app?q=%s'), 'https://gemini.google.com/app');
    assert.equal(home('https://www.youtube.com/results?search_query={%+s|lower}'), 'https://www.youtube.com/results');
    // Without a place for the query the url is opened as it is
    assert.equal(home('https://example.com/'), 'https://example.com/');
});

test('urls without a site to go to are searched as before', () => {
    const utils = loadActionUtils();
    assert.equal(utils.createSearchUrl({url: 'COPY'}, ''), 'COPY');
    // The query is part of the host name
    assert.equal(utils.createSearchUrl({url: 'https://%s.example.com/'}, ''), 'https://.example.com/');
    assert.equal(utils.createHomeUrl({url: 'https://%s.example.com/'}), null);
});

test('a query is still searched', () => {
    const utils = loadActionUtils();
    assert.equal(utils.createSearchUrl({url: 'https://www.google.com/search?q=%s'}, 'a b'), 'https://www.google.com/search?q=a%20b');
});


function loadEventUtils(activeElement, selection = {rangeCount: 0, isCollapsed: true}) {
    const context = vm.createContext({console, document: {activeElement}, window: {getSelection: () => selection}});
    vm.runInContext(read('popup/event_utils.js') + '\nglobalThis.EventUtils = EventUtils;', context);
    return context.EventUtils;
}

const element = (nodeName, extra = {}) => ({nodeType: 1, nodeName, getAttribute: () => null, isContentEditable: false, ...extra});

test('a text field inside a shadow root is found through the path of the event', () => {
    const textarea = element('TEXTAREA');
    const host = element('DIV');
    const utils = loadEventUtils(null);
    assert.equal(utils.eventInInputElement({target: host, composedPath: () => [textarea, host]}), true);
    assert.equal(utils.eventInInputElement({target: host, composedPath: () => [host]}), false);
});

test('a selection in a text field is found from the focused element', () => {
    const input = element('INPUT', {selectionStart: 2, selectionEnd: 5});
    const host = element('DIV', {shadowRoot: {activeElement: input}});
    assert.equal(loadEventUtils(host).selectionInInput(), true);
    assert.equal(loadEventUtils(element('INPUT', {selectionStart: 3, selectionEnd: 3})).selectionInInput(), false);
    assert.equal(loadEventUtils(element('DIV')).selectionInInput(), false);
});

test('typing in a text field is told apart from shortcuts', () => {
    const textarea = element('TEXTAREA');
    const utils = loadEventUtils(textarea);
    const key = (k, extra = {}) => ({key: k, target: textarea, composedPath: () => [textarea], ...extra});
    assert.equal(utils.isTypingEvent(key('a')), true);
    assert.equal(utils.isTypingEvent(key('Backspace')), true);
    assert.equal(utils.isTypingEvent(key('c', {ctrlKey: true})), false);
    assert.equal(utils.isTypingEvent(key('Shift')), false);
    const page = element('DIV');
    assert.equal(loadEventUtils(page).isTypingEvent({key: 'a', target: page, composedPath: () => [page]}), false);
});
