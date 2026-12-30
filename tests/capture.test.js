// Tests for background/capture.js. Run with: node --test "tests/*.test.js"

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'background', 'capture.js'), 'utf8');

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';

// A tiny stand-in for the image apis of the service worker. Blobs of the type
// image/svg+xml can't be decoded, like in a real service worker.
class FakeCanvas {
    constructor(width, height) {this.width = width; this.height = height; this.draws = []; FakeCanvas.created.push(this);}
    getContext() {return {drawImage: (...args) => this.draws.push(args), fillRect() {}};}
    async convertToBlob({type}) {return new Blob(['canvas'.padEnd(FakeCanvas.sizeOf(this, type))], {type});}
}

function harness({options = {}, sessionFails = false} = {}) {
    const session = new Map();
    const state = {
        notifications: [], injected: [], created: [], updated: [], fetched: [], now: 1000000, sessionFails, executeFails: false,
        // Answers of fetch() for urls that are not data urls
        remote: {}, captureFails: false, clipboardFails: false,
        // The "page" functions of the overlay, the debugger and the canvases that were made
        page: null, pageCalls: [], shots: 0, debuggerFails: false, debuggerCalls: [], canvases: [],
        // The size of every decoded image
        bitmap: {width: 200, height: 100},
    };
    FakeCanvas.created = state.canvases;
    FakeCanvas.sizeOf = () => 6;
    const sessionStorage = {
        async get(keys) {
            const result = {};
            for (const key of [].concat(keys)) if (session.has(key)) result[key] = structuredClone(session.get(key));
            return result;
        },
        async set(values) {
            if (state.sessionFails) throw new Error('QUOTA_BYTES quota exceeded');
            for (const [key, value] of Object.entries(values)) session.set(key, structuredClone(value));
        },
        async remove(keys) {
            for (const key of [].concat(keys)) session.delete(key);
        },
    };
    const local = new Map();
    const context = vm.createContext({
        console: {log() {}, warn() {}},
        URL, btoa, Blob, structuredClone, Promise, Uint8Array, Object, Math, Array,
        AbortController, setTimeout, clearTimeout, OffscreenCanvas: FakeCanvas,
        async fetch(url, init) {
            state.fetched.push({url, init});
            if (url.startsWith('data:')) return {ok: true, blob: async () => new Blob(['screenshot'], {type: 'image/png'})};
            const answer = state.remote[url];
            if (!answer) throw new TypeError('Failed to fetch');
            return {ok: answer.ok !== false, blob: async () => new Blob([answer.body], {type: answer.type})};
        },
        async createImageBitmap(blob) {
            if (blob.type === 'image/svg+xml') throw new Error('The source image could not be decoded.');
            return {...state.bitmap, close() {}};
        },
        Date: class extends Date {static now() {return state.now;}},
        crypto: {randomUUID: () => ID_A},
        i18n: key => key,
        BrowserSupport: {hasLastError: () => false},
        Storage: {getOptions: () => ({capture_question: '', ai_chat_claude_incognito: true, ...options})},
        chrome: {
            runtime: {lastError: undefined},
            storage: {session: sessionStorage, local: {
                get(key, callback) {callback(local.has(key) ? {[key]: local.get(key)} : {});},
                async set(values) {for (const [key, value] of Object.entries(values)) local.set(key, value);},
                async remove(key) {local.delete(key);},
            }},
            notifications: {create: details => state.notifications.push(details)},
            debugger: {
                async attach(target) {
                    state.debuggerCalls.push(['attach', target.tabId]);
                    if (state.debuggerFails) throw new Error('Another debugger is already attached');
                },
                async sendCommand(target, method, params) {
                    state.debuggerCalls.push([method, params]);
                    return {data: 'AAAA'};
                },
                async detach(target) {state.debuggerCalls.push(['detach', target.tabId]);},
            },
            scripting: {
                async executeScript(details) {
                    if (state.executeFails) throw new Error('Cannot access a chrome:// URL');
                    state.injected.push(details);
                    if (details.func && details.func.name !== 'writeImageToClipboard' && state.page) {
                        const [name, args] = details.args;
                        state.pageCalls.push([name, ...args]);
                        return [{frameId: 0, result: await state.page(name, ...args)}];
                    }
                    if (details.func) return [{frameId: 0, result: !state.clipboardFails}];
                },
            },
            tabs: {
                async captureVisibleTab() {
                    if (state.captureFails) throw new Error('Cannot capture');
                    // No waiting for the quota of Chrome in the tests
                    state.now += 1000;
                    state.shots++;
                    return 'data:image/png;base64,AAAA';
                },
                async create(properties) {
                    state.lensMarkAtCreate = local.get('capture_lens_pending');
                    state.created.push(properties);
                    return {id: 40 + state.created.length, ...properties};
                },
                async update(id, properties) {
                    state.updated.push({id, ...properties});
                    return {id, ...properties};
                },
                get(id, callback) {callback({id, url: 'https://example.com/'});},
            },
        },
    });
    vm.runInContext(source, context);
    const api = vm.runInContext(`({
        getCropArea, sanitizeCaptureRect, isCapturableUrl, buildTargetUrl, blobToDataUrl, startCapture,
        saveCaptureTask, getCaptureTask, deleteCaptureTask, purgeCaptureTasks, getCaptureTaskForSender,
        finishCaptureTask, openCaptureTarget, getLensTask, CAPTURE_TASK_TTL,
        isImageSourceUrl, loadSourceImage, startImageCapture, processCaptureSubmit, processCaptureCopy,
        processCaptureOpenTarget, sanitizeElementArea, prepareCaptureImage, getImagePieces, CAPTURE_MAX_SPLIT_BYTES
    })`, context);
    return {...api, state, session, local};
}

function respond() {
    const box = {value: undefined, called: 0};
    const fn = value => {box.value = value; box.called++;};
    return Object.assign(fn, {box});
}

const task = (id, target = 'gemini', created = 1000000) => ({
    id, target, created, question: 'q', imageDataUrl: 'data:image/png;base64,AAAA', mimeType: 'image/png', filename: 'a.png', size: 3,
});


test('the crop area follows the device pixel ratio of the screenshot', () => {
    const h = harness();
    const area = h.getCropArea({x: 100, y: 50, width: 200, height: 100}, {width: 1000, height: 600}, {width: 1500, height: 900});
    assert.deepEqual({...area}, {x: 150, y: 75, width: 300, height: 150});
});

test('the crop area rounds outwards and stays inside the screenshot', () => {
    const h = harness();
    const area = h.getCropArea({x: 333.3, y: 10.2, width: 700, height: 20}, {width: 1000, height: 600}, {width: 1250, height: 750});
    assert.equal(area.x, Math.floor(333.3 * 1.25));
    assert.equal(area.x + area.width, 1250);
    assert.equal(area.y, Math.floor(10.2 * 1.25));
    assert.equal(area.y + area.height, Math.ceil(30.2 * 1.25));
});

test('an area outside the viewport is clamped and a tiny or invalid one is rejected', () => {
    const h = harness();
    const viewport = {width: 800, height: 600};
    assert.deepEqual({...h.sanitizeCaptureRect({x: -20, y: -5, width: 100, height: 100}, viewport)}, {x: 0, y: 0, width: 80, height: 95});
    assert.deepEqual({...h.sanitizeCaptureRect({x: 700, y: 500, width: 500, height: 500}, viewport)}, {x: 700, y: 500, width: 100, height: 100});
    assert.equal(h.sanitizeCaptureRect({x: 10, y: 10, width: 7, height: 100}, viewport), null);
    assert.equal(h.sanitizeCaptureRect({x: 10, y: 10, width: NaN, height: 100}, viewport), null);
    assert.equal(h.sanitizeCaptureRect({x: 10, y: 10, width: 50, height: 50}, {width: 0, height: 600}), null);
    assert.equal(h.sanitizeCaptureRect(null, viewport), null);
    assert.equal(h.sanitizeCaptureRect({x: 900, y: 10, width: 50, height: 50}, viewport), null);
});

test('only pages an extension can inject into are capturable', () => {
    const h = harness();
    assert.equal(h.isCapturableUrl('https://example.com/'), true);
    assert.equal(h.isCapturableUrl('http://localhost:3000/'), true);
    assert.equal(h.isCapturableUrl('file:///C:/a.html'), true);
    assert.equal(h.isCapturableUrl(undefined), true);
    assert.equal(h.isCapturableUrl('chrome://extensions/'), false);
    assert.equal(h.isCapturableUrl('chrome-extension://abc/page.html'), false);
    assert.equal(h.isCapturableUrl('about:blank'), false);
});

test('starting on an unavailable page shows a notification instead of injecting', async () => {
    const h = harness();
    await h.startCapture({id: 5, url: 'chrome://extensions/'});
    assert.equal(h.state.injected.length, 0);
    assert.equal(h.state.notifications.length, 1);
    assert.equal(h.state.notifications[0].message, 'capture_error_unavailable');

    await h.startCapture({id: 6, url: 'https://example.com/'});
    assert.deepEqual(h.state.injected.map(details => details.target.tabId), [6]);
    assert.deepEqual([...h.state.injected[0].files], ['capture/overlay.js']);

    h.state.executeFails = true;
    await h.startCapture({id: 7, url: 'https://example.com/'});
    assert.equal(h.state.notifications.length, 2);
});

test('target urls carry the task id and open claude in incognito mode when it is required', () => {
    const h = harness();
    assert.equal(h.buildTargetUrl(task(ID_A, 'lens'), {}), 'https://lens.google.com/');
    assert.equal(h.buildTargetUrl(task(ID_A, 'gemini'), {}), `https://gemini.google.com/app?ss_task=${ID_A}`);
    assert.equal(h.buildTargetUrl(task(ID_A, 'claude'), {ai_chat_claude_incognito: false}), `https://claude.ai/new?ss_task=${ID_A}`);
    assert.equal(h.buildTargetUrl(task(ID_A, 'claude'), {ai_chat_claude_incognito: true}), `https://claude.ai/new?ss_task=${ID_A}&incognito=true`);
});

test('blobs become data urls', async () => {
    const h = harness();
    const url = await h.blobToDataUrl(new Blob([new Uint8Array([1, 2, 3, 250])], {type: 'image/png'}));
    assert.equal(url, 'data:image/png;base64,' + Buffer.from([1, 2, 3, 250]).toString('base64'));

    // Bigger than one chunk of the conversion
    const big = new Uint8Array(100000).map((_, i) => i % 251);
    const bigUrl = await h.blobToDataUrl(new Blob([big], {type: 'image/jpeg'}));
    assert.equal(Buffer.from(bigUrl.split(',')[1], 'base64').equals(Buffer.from(big)), true);
});

test('tasks are stored, read and deleted', async () => {
    const h = harness();
    await h.saveCaptureTask(task(ID_A));
    assert.equal((await h.getCaptureTask(ID_A)).question, 'q');
    assert.equal(await h.getCaptureTask(ID_B), null);
    await h.deleteCaptureTask(ID_A);
    assert.equal(await h.getCaptureTask(ID_A), null);
    assert.equal(h.session.has('capture_task_' + ID_A), false);
    assert.deepEqual({...h.session.get('capture_task_index')}, {});
});

test('ids that are not uuids never reach the storage', async () => {
    const h = harness();
    assert.equal(await h.getCaptureTask('capture_task_index'), null);
    assert.equal(await h.getCaptureTask(undefined), null);
    assert.equal(await h.getCaptureTask({}), null);
});

test('tasks nobody took are removed when the next one is saved', async () => {
    const h = harness();
    await h.saveCaptureTask(task(ID_A, 'gemini', h.state.now));
    h.state.now += h.CAPTURE_TASK_TTL + 1;
    await h.saveCaptureTask(task(ID_B, 'claude', h.state.now));
    assert.equal(await h.getCaptureTask(ID_A), null);
    assert.notEqual(await h.getCaptureTask(ID_B), null);
});

test('a task that is too old is not handed out even if it was not removed yet', async () => {
    const h = harness();
    await h.saveCaptureTask(task(ID_A, 'gemini', h.state.now));
    assert.notEqual(await h.getCaptureTask(ID_A), null);
    h.state.now += h.CAPTURE_TASK_TTL + 1;
    assert.equal(await h.getCaptureTask(ID_A), null);
});

test('a full session storage falls back to memory', async () => {
    const h = harness({sessionFails: true});
    await h.saveCaptureTask(task(ID_A));
    assert.equal((await h.getCaptureTask(ID_A)).id, ID_A);
    await h.deleteCaptureTask(ID_A);
    assert.equal(await h.getCaptureTask(ID_A), null);
});

test('only the page of the target gets the image', async () => {
    const h = harness();
    await h.saveCaptureTask(task(ID_A, 'gemini'));

    const ok = respond();
    await h.getCaptureTaskForSender({taskId: ID_A}, {url: 'https://gemini.google.com/app?x=1'}, ok);
    assert.equal(ok.box.value.task.id, ID_A);

    const wrongHost = respond();
    await h.getCaptureTaskForSender({taskId: ID_A}, {url: 'https://claude.ai/new'}, wrongHost);
    assert.equal(wrongHost.box.value.task, null);

    const noUrl = respond();
    await h.getCaptureTaskForSender({taskId: ID_A}, {}, noUrl);
    assert.equal(noUrl.box.value.task, null);

    const lookalike = respond();
    await h.getCaptureTaskForSender({taskId: ID_A}, {url: 'https://gemini.google.com.evil.example/'}, lookalike);
    assert.equal(lookalike.box.value.task, null);
});

test('finishing a task removes the image', async () => {
    const h = harness();
    await h.saveCaptureTask(task(ID_A));
    const response = respond();
    await h.finishCaptureTask({taskId: ID_A}, {}, response);
    assert.equal(response.box.called, 1);
    assert.equal(await h.getCaptureTask(ID_A), null);
});

// Searches open in the current tab unless new tabs are enabled
const NEW_TAB = {newtab: true, background_tab: false};

test('the lens page finds its image by the id of its tab', async () => {
    const h = harness({options: NEW_TAB});
    await h.saveCaptureTask(task(ID_A, 'lens'));
    await h.openCaptureTarget(task(ID_A, 'lens'), {id: 3, index: 4});

    assert.deepEqual({...h.state.created[0]}, {url: 'https://lens.google.com/', active: true, openerTabId: 3, index: 5});

    const own = respond();
    await h.getLensTask({tab: {id: 41}}, own);
    assert.equal(own.box.value.task.id, ID_A);

    const other = respond();
    await h.getLensTask({tab: {id: 99}}, other);
    assert.equal(other.box.value.task, null);

    const noTab = respond();
    await h.getLensTask({}, noTab);
    assert.equal(noTab.box.value.task, null);
});

test('an image for lens is marked as waiting before its tab opens, until it was taken', async () => {
    const h = harness({options: NEW_TAB});
    await h.saveCaptureTask(task(ID_A, 'lens'));
    await h.openCaptureTarget(task(ID_A, 'lens'), {id: 3, index: 0});
    // The page of the tab reads the mark as soon as it has loaded
    assert.equal(h.state.lensMarkAtCreate, h.state.now);
    assert.equal(h.local.get('capture_lens_pending'), h.state.now);

    await h.finishCaptureTask({taskId: ID_A}, {}, () => {});
    assert.equal(h.local.has('capture_lens_pending'), false);
});

test('the mark stays while another image is waiting for lens', async () => {
    const h = harness({options: NEW_TAB});
    await h.saveCaptureTask(task(ID_A, 'lens'));
    await h.openCaptureTarget(task(ID_A, 'lens'), {id: 3, index: 0});
    await h.saveCaptureTask(task(ID_B, 'lens'));
    await h.openCaptureTarget(task(ID_B, 'lens'), {id: 3, index: 0});

    await h.finishCaptureTask({taskId: ID_A}, {}, () => {});
    assert.equal(h.local.has('capture_lens_pending'), true);
    await h.finishCaptureTask({taskId: ID_B}, {}, () => {});
    assert.equal(h.local.has('capture_lens_pending'), false);
});

test('an image that only exists in memory keeps its mark as well', async () => {
    const h = harness({options: NEW_TAB, sessionFails: true});
    await h.saveCaptureTask(task(ID_A, 'lens'));
    await h.openCaptureTarget(task(ID_A, 'lens'), {id: 3, index: 0});
    await h.finishCaptureTask({taskId: ID_B}, {}, () => {});
    assert.equal(h.local.has('capture_lens_pending'), true);
    await h.finishCaptureTask({taskId: ID_A}, {}, () => {});
    assert.equal(h.local.has('capture_lens_pending'), false);
});

test('images for gemini and claude are not marked as waiting for lens', async () => {
    const h = harness({options: NEW_TAB});
    await h.saveCaptureTask(task(ID_A, 'gemini'));
    await h.openCaptureTarget(task(ID_A, 'gemini'), {id: 3, index: 0});
    assert.equal(h.local.has('capture_lens_pending'), false);
});

test('the lens image is found even when it only exists in memory', async () => {
    const h = harness({options: NEW_TAB, sessionFails: true});
    await h.saveCaptureTask(task(ID_A, 'lens'));
    await h.openCaptureTarget(task(ID_A, 'lens'), {id: 3, index: 0});
    const own = respond();
    await h.getLensTask({tab: {id: 41}}, own);
    assert.equal(own.box.value.task.id, ID_A);
});

test('gemini and claude tabs open next to the opener and are not registered as lens tabs', async () => {
    const h = harness({options: NEW_TAB});
    await h.saveCaptureTask(task(ID_A, 'gemini'));
    await h.openCaptureTarget(task(ID_A, 'gemini'), {id: 8, index: 2});
    assert.equal(h.state.created[0].url, `https://gemini.google.com/app?ss_task=${ID_A}`);
    assert.equal(h.state.created[0].index, 3);
    const lens = respond();
    await h.getLensTask({tab: {id: 41}}, lens);
    assert.equal(lens.box.value.task, null);
});

test('the target opens in the current tab when new tabs are disabled', async () => {
    const h = harness({options: {newtab: false}});
    await h.saveCaptureTask(task(ID_A, 'gemini'));
    await h.openCaptureTarget(task(ID_A, 'gemini'), {id: 8, index: 2});
    assert.equal(h.state.created.length, 0);
    assert.deepEqual({...h.state.updated[0]}, {id: 8, url: `https://gemini.google.com/app?ss_task=${ID_A}`});
});

test('a new target tab follows the background and tab position options', async () => {
    const h = harness({options: {newtab: true, background_tab: true, open_new_tab_last: true}});
    await h.openCaptureTarget(task(ID_A, 'claude'), {id: 8, index: 2});
    assert.equal(h.state.updated.length, 0);
    assert.equal(h.state.created[0].active, false);
    assert.equal(h.state.created[0].openerTabId, 8);
    assert.equal('index' in h.state.created[0], false);
});

test('a lens search in the current tab takes the newest task of the tab', async () => {
    const h = harness({options: {newtab: false}});
    await h.saveCaptureTask(task(ID_A, 'lens', 1000000));
    await h.openCaptureTarget(task(ID_A, 'lens'), {id: 3, index: 0});
    // The first search failed and the tab is used again
    h.state.now += 1000;
    await h.saveCaptureTask(task(ID_B, 'lens', h.state.now));
    await h.openCaptureTarget(task(ID_B, 'lens'), {id: 3, index: 0});

    assert.equal(h.state.created.length, 0);
    assert.deepEqual(h.state.updated.map(details => details.id), [3, 3]);
    const own = respond();
    await h.getLensTask({tab: {id: 3}}, own);
    assert.equal(own.box.value.task.id, ID_B);
});


// The image of the stored task as text, the fakes put their name into it
function storedImage(h) {
    const key = [...h.session.keys()].find(name => name.startsWith('capture_task_') && name !== 'capture_task_index');
    const stored = h.session.get(key);
    return {task: stored, content: Buffer.from(stored.imageDataUrl.split(',')[1], 'base64').toString()};
}

const submitRequest = fields => ({
    action: 'captureSubmit', target: 'gemini', question: '',
    rect: {x: 10, y: 10, width: 100, height: 50}, viewport: {width: 800, height: 600},
    imageUrl: '', imageData: '', ...fields,
});
const sender = {tab: {id: 3, index: 0, windowId: 1}};

test('only http and image data urls are loaded by the background script', () => {
    const h = harness();
    assert.equal(h.isImageSourceUrl('https://cdn.example/a.jpg'), true);
    assert.equal(h.isImageSourceUrl('http://example/a.png'), true);
    assert.equal(h.isImageSourceUrl('data:image/webp;base64,AAAA'), true);
    assert.equal(h.isImageSourceUrl('data:text/html;base64,AAAA'), false);
    assert.equal(h.isImageSourceUrl('blob:https://example/1234'), false);
    assert.equal(h.isImageSourceUrl('file:///C:/a.png'), false);
    assert.equal(h.isImageSourceUrl('javascript:alert(1)'), false);
    assert.equal(h.isImageSourceUrl(undefined), false);
});

test('"search this image" starts the overlay with the image selected', async () => {
    const h = harness();
    await h.startImageCapture({srcUrl: 'https://cdn.example/a.jpg'}, {id: 6, url: 'https://example.com/'});
    assert.equal(h.state.injected.length, 2);
    assert.deepEqual([...h.state.injected[0].files], ['capture/overlay.js']);
    assert.deepEqual([...h.state.injected[1].args], ['https://cdn.example/a.jpg']);
    assert.equal(h.state.injected[1].target.tabId, 6);

    // An image the background script can't use still gets the overlay, without a selection
    await h.startImageCapture({srcUrl: 'blob:https://example.com/1'}, {id: 7, url: 'https://example.com/'});
    assert.equal(h.state.injected.length, 3);
    assert.deepEqual([...h.state.injected[2].files], ['capture/overlay.js']);
});

test('the original image is used instead of the screenshot when it can be loaded', async () => {
    const h = harness();
    h.state.remote['https://cdn.example/a.jpg'] = {body: 'original', type: 'image/jpeg'};
    await h.processCaptureSubmit(submitRequest({imageUrl: 'https://cdn.example/a.jpg'}), sender);
    const {task: stored, content} = storedImage(h);
    assert.equal(content, 'original');
    assert.equal(stored.mimeType, 'image/jpeg');
    assert.equal(stored.filename, 'selection-search-capture.jpg');
    const remote = h.state.fetched.find(request => request.url === 'https://cdn.example/a.jpg');
    assert.equal(remote.init.credentials, 'omit');
});

test('images in other formats are converted to png', async () => {
    const h = harness();
    h.state.remote['https://cdn.example/a.webp'] = {body: 'webp', type: 'image/webp'};
    await h.processCaptureSubmit(submitRequest({imageUrl: 'https://cdn.example/a.webp'}), sender);
    const {task: stored, content} = storedImage(h);
    assert.equal(content, 'canvas');
    assert.equal(stored.mimeType, 'image/png');
});

test('the image read by the page is preferred over its url', async () => {
    const h = harness();
    await h.processCaptureSubmit(submitRequest({imageUrl: 'https://cdn.example/a.jpg', imageData: 'data:image/png;base64,AAAA'}), sender);
    assert.equal(h.state.fetched.some(request => request.url === 'https://cdn.example/a.jpg'), false);
    assert.equal(storedImage(h).content, 'screenshot');
});

test('the screenshot is used when the original image can not be loaded or decoded', async () => {
    for (const remote of [undefined, {ok: false, body: 'x', type: 'image/png'}, {body: '<svg/>', type: 'image/svg+xml'}]) {
        const h = harness();
        if (remote) h.state.remote['https://cdn.example/a'] = remote;
        await h.processCaptureSubmit(submitRequest({imageUrl: 'https://cdn.example/a'}), sender);
        const {task: stored, content} = storedImage(h);
        // The crop of the screenshot
        assert.equal(content, 'canvas');
        assert.equal(stored.mimeType, 'image/png');
    }
});

test('an image without an area needs the original image', async () => {
    const h = harness();
    h.state.remote['https://frame.example/a.png'] = {body: 'original', type: 'image/png'};
    await h.processCaptureSubmit(submitRequest({rect: null, imageUrl: 'https://frame.example/a.png'}), sender);
    assert.equal(storedImage(h).content, 'original');

    const failing = harness();
    await assert.rejects(failing.processCaptureSubmit(submitRequest({rect: null, imageUrl: 'https://frame.example/b.png'}), sender),
        err => err.captureMessage === 'capture_error_image');
    assert.equal(failing.state.created.length, 0);
    assert.equal(failing.state.updated.length, 0);
});

test('a missing or tiny area without an image is rejected', async () => {
    const h = harness();
    await assert.rejects(h.processCaptureSubmit(submitRequest({rect: null}), sender), err => err.captureMessage === 'capture_error_failed');
    await assert.rejects(h.processCaptureSubmit(submitRequest({rect: {x: 0, y: 0, width: 3, height: 3}}), sender),
        err => err.captureMessage === 'capture_error_too_small');
    // A url the background script must not load is ignored
    await assert.rejects(h.processCaptureSubmit(submitRequest({rect: null, imageUrl: 'file:///C:/a.png'}), sender),
        err => err.captureMessage === 'capture_error_failed');
});

test('a failing screenshot does not matter when the original image loads', async () => {
    const h = harness();
    h.state.captureFails = true;
    h.state.remote['https://cdn.example/a.png'] = {body: 'original', type: 'image/png'};
    await h.processCaptureSubmit(submitRequest({imageUrl: 'https://cdn.example/a.png'}), sender);
    assert.equal(storedImage(h).content, 'original');

    const areaOnly = harness();
    areaOnly.state.captureFails = true;
    await assert.rejects(areaOnly.processCaptureSubmit(submitRequest({}), sender), err => err.captureMessage === 'capture_error_unavailable');
});


test('the copy button copies the image to the clipboard of the page and does not search', async () => {
    const h = harness();
    h.state.remote['https://cdn.example/a.webp'] = {body: 'webp', type: 'image/webp'};
    await h.processCaptureCopy(submitRequest({target: 'clipboard', imageUrl: 'https://cdn.example/a.webp'}), {...sender, frameId: 0});
    const copy = h.state.injected.find(details => details.func);
    assert.equal(copy.func.name, 'writeImageToClipboard');
    assert.equal(copy.target.tabId, 3);
    assert.deepEqual([...copy.target.frameIds], [0]);
    // Always png, the clipboard takes no other images
    assert.match(copy.args[0], /^data:image\/png;base64,/);
    assert.equal(h.state.created.length, 0);
    assert.equal(h.state.updated.length, 0);
    assert.equal([...h.session.keys()].some(key => key.startsWith('capture_task_') && key !== 'capture_task_index'), false);
});

test('a failing copy is reported and a search does not touch the clipboard', async () => {
    for (const field of ['clipboardFails', 'executeFails']) {
        const h = harness();
        h.state[field] = true;
        await assert.rejects(h.processCaptureCopy(submitRequest({target: 'clipboard'}), sender),
            err => err.captureMessage === 'capture_error_copy');
    }

    const tiny = harness();
    await assert.rejects(tiny.processCaptureCopy(submitRequest({target: 'clipboard', rect: {x: 0, y: 0, width: 3, height: 3}}), sender),
        err => err.captureMessage === 'capture_error_too_small');

    const search = harness();
    await search.processCaptureSubmit(submitRequest({}), sender);
    assert.equal(search.state.injected.length, 0);
    assert.equal(search.state.updated.length, 1);
});


test('a new active tab of gemini and claude is opened by the page with a link', async () => {
    for (const target of ['gemini', 'claude']) {
        const h = harness({options: NEW_TAB});
        const result = await h.processCaptureSubmit(submitRequest({target}), sender);
        const id = storedImage(h).task.id;
        assert.equal(result.taskId, id);
        assert.equal(new URL(result.link).searchParams.get('ss_task'), id);
        assert.equal(h.state.created.length + h.state.updated.length, 0);
    }
});

test('lens, the current tab and background tabs are opened by the extension', async () => {
    for (const [options, target] of [[NEW_TAB, 'lens'], [{newtab: false}, 'gemini'], [{newtab: true, background_tab: true}, 'claude']]) {
        const h = harness({options});
        assert.equal(await h.processCaptureSubmit(submitRequest({target}), sender), undefined);
        assert.equal(h.state.created.length + h.state.updated.length, 1);
    }
});

test('the extension opens the link when the page could not', async () => {
    const h = harness({options: NEW_TAB});
    const {taskId} = await h.processCaptureSubmit(submitRequest({target: 'claude'}), sender);
    await h.processCaptureOpenTarget({taskId}, sender);
    assert.equal(h.state.created[0].url, `https://claude.ai/new?ss_task=${taskId}&incognito=true`);
    assert.equal(h.state.created[0].active, true);

    await assert.rejects(h.processCaptureOpenTarget({taskId: ID_B}, sender), err => err.captureMessage === 'capture_error_failed');
    assert.equal(h.state.created.length, 1);
});


// A page of 200 x 100 css pixels that can't be scrolled further than maxScroll
const PAGE = {scrollX: 0, scrollY: 0, clientWidth: 200, clientHeight: 100, devicePixelRatio: 1};
const scrollingPage = maxScroll => async (name, y) => name === 'scroll' ? {scrollX: 0, scrollY: Math.min(y, maxScroll)} : true;
const elementRequest = fields => submitRequest({
    rect: {x: 0, y: 50, width: 200, height: 50}, viewport: {width: 200, height: 100},
    element: {x: 0, y: 50, width: 200, height: 250}, page: PAGE, ...fields,
});
// The source and target rows of every piece that was drawn
const pieces = canvas => canvas.draws.map(([, sx, sy, sw, sh, dx, dy]) => [sx, sy, sw, sh, dx, dy]);

test('the whole area of an element is validated', () => {
    const h = harness();
    const area = h.sanitizeElementArea({x: -3, y: 40, width: 200, height: 900}, {...PAGE, devicePixelRatio: 'x'});
    assert.deepEqual(JSON.parse(JSON.stringify(area)), {x: 0, y: 40, width: 200, height: 900, page: {...PAGE, devicePixelRatio: 1}});
    assert.equal(h.sanitizeElementArea({x: 0, y: 0, width: 200, height: 5}, PAGE), null);
    assert.equal(h.sanitizeElementArea({x: 0, y: NaN, width: 200, height: 900}, PAGE), null);
    assert.equal(h.sanitizeElementArea({x: 0, y: 0, width: 200, height: 900}, {...PAGE, clientHeight: 0}), null);
    assert.equal(h.sanitizeElementArea({x: 0, y: 0, width: 200, height: 900}, null), null);
});

test('an element larger than the screen is captured piece by piece and the page is restored', async () => {
    const h = harness();
    h.state.page = scrollingPage(1000);
    await h.prepareCaptureImage(elementRequest(), sender);

    assert.deepEqual(h.state.pageCalls, [['begin'], ['scroll', 50, false], ['scroll', 150, true], ['scroll', 250, true], ['end']]);
    assert.equal(h.state.shots, 3);
    assert.equal(h.state.canvases.length, 1);
    assert.deepEqual([h.state.canvases[0].width, h.state.canvases[0].height], [200, 250]);
    assert.deepEqual(pieces(h.state.canvases[0]), [[0, 0, 200, 100, 0, 0], [0, 0, 200, 100, 0, 100], [0, 0, 200, 50, 0, 200]]);
});

test('the pieces stop where the page does not scroll any further', async () => {
    const h = harness();
    h.state.page = scrollingPage(100);
    await h.prepareCaptureImage(elementRequest(), sender);

    // The second piece starts in the middle of the viewport, the third adds nothing
    assert.deepEqual(pieces(h.state.canvases[0]), [[0, 0, 200, 100, 0, 0], [0, 50, 200, 50, 0, 100]]);
    const result = h.state.canvases[h.state.canvases.length - 1];
    assert.deepEqual([result.width, result.height], [200, 150]);
    assert.deepEqual(h.state.pageCalls[h.state.pageCalls.length - 1], ['end']);
});

test('with the debugger turned on the element is captured in tiles of the viewport without scrolling', async () => {
    const h = harness({options: {capture_debugger: true}});
    h.state.page = scrollingPage(1000);
    // Tiles of 100 x 60 css pixels
    h.state.bitmap = {width: 200, height: 120};
    const page = {...PAGE, clientWidth: 100, clientHeight: 60, devicePixelRatio: 2};
    await h.prepareCaptureImage(elementRequest({page, element: {x: 10.3, y: 50, width: 150, height: 130}}), sender);

    assert.deepEqual(h.state.pageCalls, [['begin'], ['end']]);
    assert.equal(h.state.shots, 0);
    const calls = JSON.parse(JSON.stringify(h.state.debuggerCalls));
    assert.deepEqual([calls[0], calls.at(-1)], [['attach', 3], ['detach', 3]]);
    assert.ok(calls.slice(1, -1).every(([method, params]) => method === 'Page.captureScreenshot' && params.captureBeyondViewport));
    assert.deepEqual(calls.slice(1, -1).map(([, {clip}]) => [clip.x, clip.y, clip.width, clip.height]), [
        [10.5, 50, 100, 60], [110.5, 50, 50, 60],
        [10.5, 110, 100, 60], [110.5, 110, 50, 60],
        [10.5, 170, 100, 10], [110.5, 170, 50, 10],
    ]);
    const canvas = h.state.canvases.at(-1);
    assert.deepEqual([canvas.width, canvas.height], [300, 260]);
    assert.deepEqual(canvas.draws.map(([, x, y]) => [x, y]), [[0, 0], [200, 0], [0, 120], [200, 120], [0, 240], [200, 240]]);
});

test('the image of the debugger is not larger than a canvas allows', async () => {
    const h = harness({options: {capture_debugger: true}});
    h.state.page = scrollingPage(1000);
    h.state.bitmap = {width: 400, height: 2000};
    await h.prepareCaptureImage(elementRequest({page: {...PAGE, clientHeight: 1000, devicePixelRatio: 2}, element: {x: 0, y: 0, width: 200, height: 20000}}), sender);
    const last = h.state.debuggerCalls.at(-2)[1].clip;
    assert.equal(last.y + last.height, 8192);
    assert.equal(h.state.canvases.at(-1).height, 16384);
});

test('the page is scrolled when the debugger can not be attached', async () => {
    const h = harness({options: {capture_debugger: true}});
    h.state.page = scrollingPage(1000);
    h.state.debuggerFails = true;
    await h.prepareCaptureImage(elementRequest(), sender);

    assert.deepEqual(h.state.debuggerCalls, [['attach', 3]]);
    assert.equal(h.state.shots, 3);
});

test('only the visible part is used when the whole element can not be captured', async () => {
    const h = harness();
    // The overlay is gone
    h.state.page = async () => null;
    await h.prepareCaptureImage(elementRequest(), sender);

    assert.deepEqual(h.state.pageCalls, [['begin']]);
    assert.equal(h.state.shots, 1);
    assert.deepEqual(pieces(h.state.canvases[0]), [[0, 50, 200, 50, 0, 0]]);
});

test('the original image of a large element is preferred to any screenshot', async () => {
    const h = harness();
    h.state.page = scrollingPage(1000);
    h.state.remote['https://cdn.example/tall.png'] = {body: 'original', type: 'image/png'};
    const blob = await h.prepareCaptureImage(elementRequest({imageUrl: 'https://cdn.example/tall.png'}), sender);

    assert.equal(await blob.text(), 'original');
    assert.deepEqual(h.state.pageCalls, []);
    assert.equal(h.state.shots, 0);

    // The original is not loaded twice when it fails
    const failing = harness();
    failing.state.page = scrollingPage(1000);
    await failing.prepareCaptureImage(elementRequest({imageUrl: 'https://cdn.example/missing.png'}), sender);
    assert.equal(failing.state.fetched.filter(entry => entry.url === 'https://cdn.example/missing.png').length, 1);
    assert.equal(failing.state.shots, 3);
});

test('only images that are long and too high for one image are split', () => {
    const h = harness();
    assert.equal(h.getImagePieces(1920, 1080), null);
    // A phone screenshot and a portrait photo
    assert.equal(h.getImagePieces(1080, 2400), null);
    assert.equal(h.getImagePieces(3000, 4500), null);
    assert.equal(h.getImagePieces(1000, 2576), null);
    assert.equal(h.getImagePieces(1000, 2577).length, 2);
    assert.equal(h.getImagePieces(1500, 3000), null);
    assert.equal(h.getImagePieces(1500, 3001).length, 2);
});

test('the pieces cover the whole image, overlap and are not scaled down by the chats', () => {
    const h = harness();
    for (const [width, height] of [[300, 9000], [690, 16384], [1080, 7777], [1800, 9001], [1920, 16384], [2576, 6000]]) {
        const pieces = h.getImagePieces(width, height);
        const name = `${width} x ${height}`;
        assert.ok(pieces.length >= 2 && pieces.length <= 10, name);
        assert.equal(pieces[0].top, 0, name);
        assert.equal(pieces.at(-1).top + pieces.at(-1).height, height, name);
        pieces.forEach((piece, i) => {
            assert.ok(piece.height <= 2576, name);
            assert.ok(Math.ceil(width / 28) * Math.ceil(piece.height / 28) <= 4784, name);
            // One pixel may be lost by rounding
            if (i) assert.ok(pieces[i - 1].top + pieces[i - 1].height - piece.top >= 119, name);
        });
    }
});

test('an extremely long image gets higher pieces instead of more than ten', () => {
    const h = harness();
    const pieces = h.getImagePieces(800, 60000);
    assert.equal(pieces.length, 10);
    assert.ok(pieces[0].height > 2576);
    assert.equal(pieces[9].top + pieces[9].height, 60000);
});

test('a long image is stored in numbered pieces for gemini and claude', async () => {
    for (const target of ['gemini', 'claude']) {
        const h = harness();
        h.state.bitmap = {width: 1000, height: 6000};
        h.state.remote['https://cdn.example/a.jpg'] = {body: 'original', type: 'image/jpeg'};
        await h.processCaptureSubmit(submitRequest({target, imageUrl: 'https://cdn.example/a.jpg', question: ' q '}), sender);

        const stored = h.session.get('capture_task_' + ID_A);
        assert.equal(stored.question, 'q');
        assert.equal(stored.imageDataUrl, undefined);
        assert.deepEqual(stored.pieces.map(piece => piece.filename),
            ['selection-search-capture-01.png', 'selection-search-capture-02.png', 'selection-search-capture-03.png']);
        const expected = h.getImagePieces(1000, 6000);
        assert.deepEqual(stored.pieces.map(piece => piece.top), Array.from(expected, piece => piece.top));
        // Each piece is drawn from its place in the image
        const canvases = h.state.canvases.slice(-3);
        assert.deepEqual(canvases.map(canvas => canvas.draws[0].slice(1)),
            Array.from(expected, piece => [0, piece.top, 1000, piece.height, 0, 0, 1000, piece.height]));
    }
});

test('google lens gets a long image as a whole', async () => {
    const h = harness();
    h.state.bitmap = {width: 1000, height: 6000};
    h.state.remote['https://cdn.example/a.jpg'] = {body: 'original', type: 'image/jpeg'};
    await h.processCaptureSubmit(submitRequest({target: 'lens', imageUrl: 'https://cdn.example/a.jpg'}), sender);
    const {task: stored, content} = storedImage(h);
    assert.equal(content, 'original');
    assert.equal(stored.pieces, undefined);
});

test('pieces that are too big together are compressed, then made smaller', async () => {
    const h = harness();
    h.state.bitmap = {width: 1000, height: 6000};
    h.state.remote['https://cdn.example/a.png'] = {body: 'original', type: 'image/png'};
    const request = submitRequest({imageUrl: 'https://cdn.example/a.png'});
    const stored = () => h.session.get('capture_task_' + ID_A).pieces;
    const third = Math.floor(h.CAPTURE_MAX_SPLIT_BYTES / 3);

    FakeCanvas.sizeOf = (canvas, type) => type === 'image/png' ? third + 2 : third;
    await h.processCaptureSubmit(request, sender);
    assert.deepEqual(stored().map(piece => piece.filename.slice(-7)), ['01.webp', '02.webp', '03.webp']);
    assert.equal(stored()[0].mimeType, 'image/webp');
    assert.equal(h.state.canvases.at(-1).width, 1000);

    // The png is kept when compressing makes the piece bigger, like plain text
    FakeCanvas.sizeOf = (canvas, type) => (canvas.width >= 1000 ? third + 2 : third - 1) + (type === 'image/png' ? 0 : 1);
    await h.processCaptureSubmit(request, sender);
    assert.equal(h.state.canvases.at(-1).width, 900);
    assert.equal(stored()[0].mimeType, 'image/png');
    // The places of the pieces are scaled with them
    const last = h.getImagePieces(1000, 6000).at(-1);
    assert.equal(stored().at(-1).top, Math.round(last.top * 0.9));
});

test('the debugger is a required permission, Chrome does not grant it as an optional one', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manifest.json'), 'utf8'));
    assert.ok(manifest.permissions.includes('debugger'));
    assert.ok(!(manifest.optional_permissions || []).includes('debugger'));
});
