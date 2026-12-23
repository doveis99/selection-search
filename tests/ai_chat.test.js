// Tests for sites/ai_chat.js. Run with: node --test "tests/*.test.js"

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'sites', 'ai_chat.js'), 'utf8');

const PENDING_KEY = '__selection_search_ai_chat_pending__';
const REDIRECT_KEY = '__selection_search_ai_chat_private_redirect__';

function harness({url = 'https://gemini.google.com/app?custom_query=test&keep=1', options = {},
        active = false, missing = false, storage: initialStorage = {}, readBack = text => text,
        readyState = 'complete',    // of the document
        visibility = 'visible',     // of the document
        frames = false,             // the page has requestAnimationFrame, the frames are made with frame()
        chatDelay = 0,              // ms until the chat shows the temporary chat that its button already shows
        generating = false,         // an answer is generated, the send button is the stop button
        lexical = false,            // the editor is a Lexical editor, like the one of Gemini since 2026-12
        } = {}) {
    const observers = new Set(), storage = new Map(Object.entries(initialStorage)), timers = new Map();
    const requirePrivate = url.includes('claude.ai')
        ? options.ai_chat_claude_incognito !== false : options.ai_chat_gemini_temp_chat !== false;
    const state = {active, clicks: 0, sends: 0, sentText: null, editorPresent: true, now: 100, replaced: null,
        activeSince: active ? -Infinity : 0, generating, stopButtons: []};
    const rafQueue = [];
    const wake = () => {for (const observer of [...observers]) observer.callback();};
    class MutationObserver {
        constructor(callback) {this.callback = callback;}
        observe() {observers.add(this);}
        disconnect() {observers.delete(this);}
    }
    const element = () => ({
        getBoundingClientRect: () => ({width: 10, height: 10}),
        getAttribute: () => null, hasAttribute: () => false,
        matches: () => true, querySelector: () => null, closest: () => null,
        className: '', classList: {contains: () => false}, focus() {}, dispatchEvent() {wake();},
    });
    const editor = Object.assign(element(), {textContent: ''});
    Object.defineProperty(editor, 'innerText', {get: () => readBack(editor.textContent)});
    const tempChat = element();
    tempChat.classList.contains = name => name === 'temp-chat-on' && state.active;
    tempChat.click = () => {state.clicks++; state.active = true; state.activeSince = state.now; wake();};
    // The chat shows that it is temporary a moment after its button does
    const chatIsPrivate = () => state.active && state.now >= state.activeSince + chatDelay;
    const send = element();
    send.closest = selector => selector === '.send-button.stop' && state.generating ? send : null;
    send.click = () => {
        assert.ok(!requirePrivate || state.active);
        assert.ok(!state.generating, 'the stop button was clicked');
        state.sends++; state.sentText = editor.textContent; wake();
    };
    const document = new EventTarget();
    document.readyState = readyState;
    document.visibilityState = visibility;
    document.documentElement = {};
    document.body = {appendChild() {}};
    document.getElementById = () => null;
    document.createElement = () => ({style: {}, remove() {}});
    document.querySelector = selector =>
        (selector.includes('.is-temporary-chat') || selector.includes('incognito-frame')) && chatIsPrivate() ? tempChat : null;
    document.querySelectorAll = selector => {
        assert.doesNotMatch(selector, /mode-option|bard-mode|menuitem|side-nav|hamburger/i);
        // The selector of the stop button, the one of Gemini names the send button as well
        if (selector.includes('.stop-button') || selector.includes('중지')) return state.stopButtons;
        if (selector.includes('temp-chat')) return missing ? [] : [tempChat];
        if (selector.includes('contenteditable')) return state.editorPresent ? [editor] : [];
        if (selector.includes('send')) return [send];
        return [];
    };
    document.execCommand = (command, ui, value) => {
        if (command === 'delete') editor.textContent = '';
        if (command === 'insertText') editor.textContent = value;
        return true;
    };
    const setUrl = href => {
        const parsed = new URL(href);
        Object.assign(window.location, {href, search: parsed.search, hostname: parsed.hostname, pathname: parsed.pathname});
    };
    const window = new EventTarget();
    window.location = {replace(href) {state.replaced = href;}};
    const lexicalGlobals = {};
    if (lexical) {
        // Lexical takes over the selection of the page only a moment after it was set. Until then
        // a paste or typed text is added to the text. 'delete' does nothing, 'insertText' drops the
        // line breaks, and the data of an input event is taken as typed text.
        let selectedAt = null;
        const synced = () => selectedAt !== null && state.now > selectedAt;
        const put = text => {
            editor.textContent = synced() ? text : editor.textContent + text;
            selectedAt = null;
            state.typed = (state.typed || 0) + 1;
        };
        editor.hasAttribute = name => name === 'data-lexical-editor';
        editor.dispatchEvent = event => {
            if (event.type === 'paste') {
                put(event.clipboardData.getData('text/plain'));
                wake();
                return false;
            }
            if (event.type === 'input' && event.data) editor.textContent += event.data;
            wake();
            return true;
        };
        document.execCommand = (command, ui, value) => {
            if (command === 'insertText') put(value.replace(/\n/g, ''));
            return true;
        };
        document.createRange = () => ({selectNodeContents(node) {assert.equal(node, editor);}});
        window.getSelection = () => ({removeAllRanges() {}, addRange() {selectedAt = state.now;}});
        lexicalGlobals.DataTransfer = class {
            constructor() {this.data = {};}
            setData(type, value) {this.data[type] = value;}
            getData(type) {return this.data[type];}
        };
        lexicalGlobals.ClipboardEvent = class {constructor(type, init) {this.type = type; Object.assign(this, init);}};
    }
    setUrl(url);
    window.history = {state: {marker: 1}, replaceState(value, title, href) {
        this.state = value; setUrl(href); window.navigation.dispatchEvent(new Event('currententrychange'));
    }};
    window.navigation = new EventTarget();
    window.getComputedStyle = () => ({display: 'block', visibility: 'visible'});
    class UIEvent {constructor(type, init) {this.type = type; Object.assign(this, init);}}
    let nextTimer = 0;
    const context = vm.createContext({
        document, window, MutationObserver, queueMicrotask, URL, URLSearchParams, console,
        sessionStorage: {getItem: key => storage.get(key) || null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key)},
        chrome: {
            runtime: {lastError: undefined},
            i18n: {getMessage: key => key},
            storage: {local: {get(key, callback) {Promise.resolve().then(() => callback({options}));}}},
        },
        Date: class extends Date {static now() {return state.now;}},
        setTimeout(callback) {timers.set(++nextTimer, callback); return nextTimer;}, clearTimeout: id => timers.delete(id),
        InputEvent: UIEvent,
        ...lexicalGlobals,
        ...(frames ? {requestAnimationFrame(callback) {rafQueue.push(callback); return rafQueue.length;}} : {}),
    });
    const startup = source.lastIndexOf('    init();');
    assert.ok(startup > 0);
    vm.runInContext(source.slice(0, startup) + `
        globalThis.api = {init, processCurrentState, getPendingQuery, getState: () => currentState};
    })();`, context);
    const drain = async () => {for (let i = 0; i < 10; i++) await Promise.resolve();};
    const advance = async ms => {state.now += ms; context.api.processCurrentState(); await drain();};
    // The script gives the page a moment before it clicks, after the private chat was
    // switched on and after it typed, each step is over after half a second
    const settle = async (steps = 3) => {for (let i = 0; i < steps; i++) await advance(500);};
    return {...context.api, state, editor, tempChat, document, observers, storage, window, wake, drain, advance, settle,
        // Only loads the script, nothing has been given time yet
        async load() {context.api.init(); await drain();},
        async start() {context.api.init(); await drain(); await settle();},
        // Draws a frame of the page
        async frame() {for (const callback of rafQueue.splice(0)) callback(state.now); await drain();},
        async navigate(href) {
            setUrl(href);
            window.navigation.dispatchEvent(new Event('currententrychange'));
            await drain();
        },
    };
}

test('temporary chat and auto-send run once despite repeated DOM changes', async () => {
    const h = harness();
    await h.start();
    assert.equal(h.state.clicks, 1);
    assert.equal(h.state.sends, 1);
    assert.equal(h.editor.textContent, 'test');
    assert.equal(h.getState(), 'SENDING');
    for (let i = 0; i < 10; i++) h.wake();
    await h.drain();
    assert.equal(h.state.sends, 1);
    h.editor.textContent = '';
    h.wake(); await h.drain();
    assert.equal(h.getState(), 'COMPLETED');
    assert.equal(h.getPendingQuery(), null);
    assert.equal(h.observers.size, 0);
    assert.equal(h.window.location.href, 'https://gemini.google.com/app?keep=1');
    assert.equal(h.window.history.state.marker, 1);
});

test('an already active temporary chat is not toggled off', async () => {
    const h = harness({active: true});
    await h.start();
    assert.equal(h.state.clicks, 0);
    assert.equal(h.state.sends, 1);
});

test('missing temporary chat stops without sending in a normal chat', async () => {
    const h = harness({missing: true});
    await h.start();
    await h.advance(20001);
    assert.equal(h.getState(), 'FAILED');
    assert.equal(h.getPendingQuery(), 'test');
    assert.equal(h.state.sends, 0);
    assert.equal(h.observers.size, 0);
});

test('unconfirmed submission times out instead of repeatedly sending', async () => {
    const h = harness();
    await h.start();
    await h.advance(30001);
    assert.equal(h.getState(), 'FAILED');
    assert.equal(h.state.sends, 1);
    assert.equal(h.getPendingQuery(), 'test');
    assert.equal(h.observers.size, 0);
});

test('a temporarily missing editor does not clear the pending query', async () => {
    const h = harness();
    await h.start();
    h.state.editorPresent = false;
    h.wake(); await h.drain();
    assert.equal(h.getState(), 'SENDING');
    assert.equal(h.getPendingQuery(), 'test');
});

test('idle tabs have no DOM observer and a later SPA query starts normally', async () => {
    const h = harness({url: 'https://gemini.google.com/app'});
    await h.start();
    assert.equal(h.observers.size, 0);
    await h.navigate('https://gemini.google.com/app?q=test');
    await h.settle();
    assert.equal(h.state.sends, 1);
    assert.equal(h.window.location.href, 'https://gemini.google.com/app');
});

test('a sent query restored into the url by the page is not sent again', async () => {
    const h = harness();
    await h.start();
    h.editor.textContent = '';
    h.wake(); await h.drain();
    assert.equal(h.getState(), 'COMPLETED');
    await h.navigate('https://gemini.google.com/app?q=test');
    assert.equal(h.state.sends, 1);
    assert.equal(h.window.location.href, 'https://gemini.google.com/app');
});

test('multi-line queries read back with blank lines are still sent', async () => {
    const h = harness({url: 'https://gemini.google.com/app?q=line1%0Aline2', readBack: text => text.replace(/\n/g, '\n\n')});
    await h.start();
    assert.equal(h.editor.textContent, 'line1\nline2');
    assert.equal(h.state.sends, 1);
});

test('without the temporary chat option the query is sent in the current chat', async () => {
    const h = harness({options: {ai_chat_gemini_temp_chat: false}});
    await h.start();
    assert.equal(h.state.clicks, 0);
    assert.equal(h.state.sends, 1);
});

test('nothing happens when auto send is disabled', async () => {
    const h = harness({options: {ai_chat_autosend: false}});
    await h.start();
    assert.equal(h.state.sends, 0);
    assert.equal(h.observers.size, 0);
    assert.equal(h.getPendingQuery(), null);
    assert.equal(h.window.location.href, 'https://gemini.google.com/app?custom_query=test&keep=1');
});

test('claude reopens the new chat page in incognito mode before sending', async () => {
    const h = harness({url: 'https://claude.ai/new?q=test'});
    await h.start();
    assert.equal(h.state.replaced, 'https://claude.ai/new?incognito=true');
    assert.equal(h.getPendingQuery(), 'test');
    assert.equal(h.state.sends, 0);
});

test('claude sends once incognito mode is confirmed', async () => {
    const h = harness({url: 'https://claude.ai/new?incognito=true', storage: {[PENDING_KEY]: 'test'}});
    await h.start();
    assert.equal(h.state.sends, 0);
    h.state.active = true;
    h.wake(); await h.drain();
    await h.settle();
    assert.equal(h.state.replaced, null);
    assert.equal(h.state.sends, 1);
});

test('claude keeps the incognito parameter when the query is removed from the url', async () => {
    const h = harness({url: 'https://claude.ai/new?incognito=true&q=test', active: true});
    await h.start();
    assert.equal(h.state.replaced, null);
    assert.equal(h.state.sends, 1);
    assert.equal(h.window.location.href, 'https://claude.ai/new?incognito=true');
});

test('claude does not reload again when incognito mode is not confirmed', async () => {
    const h = harness({url: 'https://claude.ai/new', storage: {[PENDING_KEY]: 'test', [REDIRECT_KEY]: 'test'}});
    await h.start();
    await h.advance(20001);
    assert.equal(h.state.replaced, null);
    assert.equal(h.getState(), 'FAILED');
    assert.equal(h.state.sends, 0);
});

test('claude sends in a normal chat without the incognito option', async () => {
    const h = harness({url: 'https://claude.ai/new?q=test', options: {ai_chat_claude_incognito: false}});
    await h.start();
    assert.equal(h.state.replaced, null);
    assert.equal(h.state.sends, 1);
});

test('claude ignores the q parameter outside the new chat page', async () => {
    const h = harness({url: 'https://claude.ai/recents?q=test', active: true});
    await h.start();
    assert.equal(h.state.sends, 0);
    assert.equal(h.getPendingQuery(), null);
    assert.equal(h.window.location.href, 'https://claude.ai/recents?q=test');
});

// ---------------------------------------------------------------- The page gets time like a user gives it

test('nothing is clicked or typed before the page was left alone for a moment', async () => {
    const h = harness();
    await h.load();
    assert.equal(h.state.clicks, 0);
    assert.equal(h.editor.textContent, '');
    await h.advance(399);
    assert.equal(h.state.clicks, 0);
    await h.advance(1);
    assert.equal(h.state.clicks, 1);
    assert.equal(h.state.sends, 0);
});

test('the query is typed a moment after the temporary chat is on and sent a moment after it was typed', async () => {
    const h = harness();
    await h.load();
    await h.advance(400);
    assert.equal(h.state.clicks, 1);
    await h.advance(299);
    assert.equal(h.editor.textContent, '');
    await h.advance(1);
    assert.equal(h.editor.textContent, 'test');
    assert.equal(h.state.sends, 0);
    await h.advance(199);
    assert.equal(h.state.sends, 0);
    await h.advance(1);
    assert.equal(h.state.sends, 1);
    assert.equal(h.state.sentText, 'test');
});

test('a temporary chat that only its button shows is waited for until the chat shows it', async () => {
    const h = harness({chatDelay: 800});
    await h.load();
    await h.advance(400);
    assert.equal(h.state.clicks, 1);
    await h.advance(700);
    assert.equal(h.editor.textContent, '');
    assert.equal(h.getState(), 'PREPARE_PRIVATE_CHAT');
    // The chat is temporary now, and gets its moment
    await h.advance(100);
    assert.equal(h.editor.textContent, '');
    await h.settle();
    assert.equal(h.state.clicks, 1);
    assert.equal(h.state.sends, 1);
});

test('the button of the temporary chat alone counts when the chat never shows it', async () => {
    const h = harness({chatDelay: 60000});
    await h.load();
    await h.advance(400);
    await h.advance(1400);
    assert.equal(h.editor.textContent, '');
    await h.advance(100);
    await h.settle();
    assert.equal(h.state.clicks, 1);
    assert.equal(h.state.sends, 1);
});

test('a page that is still loading is waited for', async () => {
    const h = harness({readyState: 'interactive'});
    await h.start();
    assert.equal(h.state.clicks, 0);
    assert.equal(h.state.sends, 0);
    h.document.readyState = 'complete';
    await h.settle(4);
    assert.equal(h.state.clicks, 1);
    assert.equal(h.state.sends, 1);
});

test('a page that never finishes loading still gets its query', async () => {
    const h = harness({readyState: 'interactive'});
    await h.load();
    await h.advance(7900);
    assert.equal(h.state.clicks, 0);
    await h.advance(100);
    await h.settle(4);
    assert.equal(h.state.sends, 1);
});

test('a page that is not drawn is waited for until it has frames', async () => {
    const h = harness({frames: true});
    await h.start();
    await h.settle(4);
    assert.equal(h.state.clicks, 0);
    assert.equal(h.state.sends, 0);
    // The frames have to go on, old ones do not count
    for (let i = 0; i < 12; i++) {
        await h.frame();
        await h.advance(250);
    }
    assert.equal(h.state.clicks, 1);
    assert.equal(h.state.sends, 1);
});

test('a tab in the background gets its query after a short wait', async () => {
    const h = harness({visibility: 'hidden', frames: true});
    await h.load();
    await h.advance(2900);
    assert.equal(h.state.clicks, 0);
    await h.advance(100);
    await h.settle(4);
    assert.equal(h.state.clicks, 1);
    assert.equal(h.state.sends, 1);
});

test('text that the page replaced, like a restored draft, is typed again before it is sent', async () => {
    const h = harness({options: {ai_chat_gemini_temp_chat: false}});
    await h.load();
    await h.advance(400);
    assert.equal(h.editor.textContent, 'test');
    h.editor.textContent = 'a draft';
    await h.advance(200);
    assert.equal(h.state.sends, 0);
    assert.equal(h.editor.textContent, 'test');
    await h.advance(200);
    assert.equal(h.state.sends, 1);
    assert.equal(h.state.sentText, 'test');
});

test('the send button is not clicked while it stops an answer', async () => {
    const h = harness({generating: true, options: {ai_chat_gemini_temp_chat: false}});
    await h.start();
    assert.equal(h.editor.textContent, 'test');
    assert.equal(h.state.sends, 0);
    h.state.generating = false;
    await h.advance(250);
    assert.equal(h.state.sends, 1);
});

test('the button that turns the temporary chat off is not taken for the stop button', async () => {
    const h = harness();
    // Labelled "임시 채팅 사용 중지", so it matches the selector of the stop button
    h.tempChat.closest = selector => selector.includes('temp-chat') ? h.tempChat : null;
    h.state.stopButtons = [h.tempChat];
    await h.start();
    assert.equal(h.state.sends, 1);
    assert.equal(h.getState(), 'SENDING');
    h.editor.textContent = '';
    h.wake(); await h.drain();
    assert.equal(h.getState(), 'COMPLETED');
});

test('a stop button confirms that the query was sent', async () => {
    const h = harness();
    await h.start();
    assert.equal(h.getState(), 'SENDING');
    h.state.stopButtons = [h.tempChat];
    h.wake(); await h.drain();
    assert.equal(h.getState(), 'COMPLETED');
});

test('gemini ignores the query that it puts back into the url of a chat', async () => {
    const h = harness({url: 'https://gemini.google.com/app'});
    await h.start();
    await h.navigate('https://gemini.google.com/app/0123456789abcdef?q=test');
    await h.settle();
    assert.equal(h.state.sends, 0);
    assert.equal(h.getPendingQuery(), null);
    await h.navigate('https://gemini.google.com/u/1/app/0123456789abcdef?q=test');
    await h.navigate('https://gemini.google.com/gem/coding-partner/0123456789abcdef?q=test');
    await h.settle();
    assert.equal(h.state.sends, 0);
});

test('gemini takes queries on the pages that start a chat', async () => {
    for (const url of ['https://gemini.google.com/?q=test', 'https://gemini.google.com/u/1/app?q=test',
            'https://gemini.google.com/gem/coding-partner?q=test']) {
        const h = harness({url});
        await h.start();
        assert.equal(h.state.sends, 1, url);
    }
});

test('lexical: the text is selected, then replaced by pasting it a moment later, and sent once', async () => {
    const h = harness({lexical: true, storage: {}});
    h.editor.textContent = 'a draft';
    await h.start();
    await h.settle(4);
    assert.equal(h.editor.textContent, 'test');
    assert.equal(h.state.typed, 1);
    assert.equal(h.state.sends, 1);
    assert.equal(h.state.sentText, 'test');
});

test('lexical: no input event adds the text a second time', async () => {
    const h = harness({lexical: true, options: {ai_chat_gemini_temp_chat: false}});
    await h.start();
    await h.settle(4);
    assert.equal(h.state.sentText, 'test');
    assert.equal(h.state.sends, 1);
});

test('lexical: the line breaks of a multi-line query are kept', async () => {
    const h = harness({lexical: true, url: 'https://gemini.google.com/app?q=line1%0Aline2',
        readBack: text => text.replace(/\n/g, '\n\n')});
    await h.start();
    await h.settle(4);
    assert.equal(h.state.sentText, 'line1\nline2');
});

test('lexical: an editor that keeps the wrong text gives up after three tries', async () => {
    const h = harness({lexical: true, options: {ai_chat_gemini_temp_chat: false}});
    h.editor.dispatchEvent = () => true;
    h.document.execCommand = () => true;
    await h.start();
    await h.settle(10);
    assert.equal(h.getState(), 'FAILED');
    assert.equal(h.state.sends, 0);
    assert.equal(h.getPendingQuery(), 'test');
});
