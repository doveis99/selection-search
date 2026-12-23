/**
 * The popup works like this:
 *
 * All search engines that are not disabled for the toolbar popup is loaded into
 * the search engine list. Separators are currently not added to the toolbar popup.
 *
 * Then the icons are loaded and inserted into each search engine.
 *
 * The engines are initially hidden from the popup. Depending on if a sub menu or the
 * top level menue is active, the relevant search engines are shown.
 *
 * The initial hiding of the engines is done to make it easier to match the correct icon
 * with the correct search engine, because the icons and the search engine will have the same
 * index in their respective lists.
 *
 */


/**
 * Used to match a search engine with a DOM element.
 */
function EngineNode(engine, node, children){
    this.engine = engine;
    this.node = node;
    this.children = children;
}

// Hide all the items in the menu
function clearMenu(){
    searchEngines.querySelectorAll('.node').forEach(node => {
        hideElement(node);
    })
}

function showElement(el){
    el.classList.remove("is-hidden")
}

function hideElement(el){
    el.classList.add("is-hidden")
}
function showItem(selector){
    showElement(document.querySelector(selector));
}

function hideItem(selector){
    hideElement(document.querySelector(selector));
}


function showEngines(engineNodes, show_back_button, add_back_focus){

    clearMenu()

    engineNodes.forEach((engineNode) => {
        showElement(engineNode.node);
    });

    updateNumberBadges();

    if(show_back_button){
        // We only want back button focus if sub menu was activated by keyboard enter key
        if(add_back_focus){
            document.querySelector('.back-link:not(.is-hidden) a').focus();
        }
    }else{
        document.querySelector('.search-input').focus();
    }
}
function createEngineListNode(label){

    let tpl = engineTemplate.content.cloneNode(true);

    let labelNode = tpl.querySelector('.engine-name')
    labelNode.innerText = label

    let anchor = tpl.querySelector('.engine-link')
    anchor.title = label

    let engineNode = tpl.firstElementChild

    searchEngines.appendChild(tpl)

    return engineNode
}

function createEngineNode(label){
    let node = createEngineListNode(label)
    node.classList.add('engine')
    return node
}

function createSeparatorNode(){
    let node = createEngineListNode("")
    node.classList.add('separator')
    node.querySelector(".engine-link").remove()
    return node
}

function createBackNode(label){
    let node = createEngineListNode(label)
    node.classList.add('back-link')
    node.querySelector('.engine-img').src = '/img/back.png'
    return node
}

function getQuery(){
    return document.querySelector('.search-input').value.trim();
}

function setQuery(query){
    return document.querySelector('.search-input').value = query;
}

function hasQuery(){
    if (cachedOptions && cachedOptions.allow_engines_without_selection) {
        return true;
    }
    return getQuery().length > 0;
}

// Opens a search engine. Without a query the site of the engine is opened. In the
// background the popup stays open.
function openEngineFromToolbar(en, background){
    let query = getQuery();

    // These need a query: the url is the query itself, or the query is copied
    if(!query && (en.url === '%s' || isSpecialSearchEngine(en))){
        highlightQueryBox();
        return;
    }

    if(background){
        utils.openEngineInBackground(en, query);
    }else{
        utils.openEngine(en, query);
    }
    chrome.runtime.sendMessage({action: 'updateClickCount', engine: en}, () => BrowserSupport.hasLastError());

    if(!background && en.hide_on_click){
        window.close();
    }
}

const KEY_NAMES = {16: 'Shift', 17: 'Ctrl', 18: 'Alt', 91: 'Meta', 92: 'Meta', 93: 'Meta', 32: 'Space',
    13: 'Enter', 9: 'Tab', 37: '←', 38: '↑', 39: '→', 40: '↓', 186: ';', 187: '=', 188: ',', 189: '-',
    190: '.', 191: '/', 192: '`', 219: '[', 220: '\\', 221: ']', 222: "'"};

function hotkeyName(keys){
    return keys.map(code => {
        if(KEY_NAMES[code])
            return KEY_NAMES[code];
        if(code >= 112 && code <= 123)
            return 'F' + (code - 111);
        if(code >= 96 && code <= 105)
            return 'Num' + (code - 96);
        return String.fromCharCode(code);
    }).join('+');
}

function visibleEngineLinks(){
    return Array.from(searchEngines.querySelectorAll('.node:not(.is-hidden):not(.separator) .engine-link'));
}

// Shows 1 to 9 on the first engines, Alt+number opens them
function updateNumberBadges(){
    searchEngines.querySelectorAll('.number-badge').forEach(badge => badge.remove());
    visibleEngineLinks().slice(0, 9).forEach((link, index) => {
        let badge = document.createElement('span');
        badge.className = 'number-badge';
        badge.textContent = index + 1;
        link.appendChild(badge);
    });
}

// Moves the focus between the engines with the arrow keys. The engines are shown
// in a grid, up and down go to the engine above or below.
function moveEngineFocus(current, key){
    let links = visibleEngineLinks();
    let index = links.indexOf(current);
    if(index === -1)
        return;

    let top = current.getBoundingClientRect().top;
    let columns = links.filter(link => Math.abs(link.getBoundingClientRect().top - top) < 2).length || 1;

    let next = index;
    if(key === 'ArrowRight') next = index + 1;
    else if(key === 'ArrowLeft') next = index - 1;
    else if(key === 'ArrowDown') next = index + columns;
    else if(key === 'ArrowUp') next = index - columns;

    if(next < 0){
        highlightQueryBox();
    }else if(next < links.length){
        links[next].focus();
    }
}


// ---------------------------------------------------------------- Recent queries

const RECENT_KEY = 'toolbar_recent_queries';
const RECENT_MAX = 8;
let recentEnabled = false;

function loadRecentQueries(callback){
    chrome.storage.local.get(RECENT_KEY, values => {
        callback(Array.isArray(values[RECENT_KEY]) ? values[RECENT_KEY] : []);
    });
}

function rememberQuery(query){
    // Nothing is remembered in incognito windows
    if(!recentEnabled || !query || chrome.extension.inIncognitoContext)
        return;
    loadRecentQueries(list => {
        list = [query].concat(list.filter(item => item !== query)).slice(0, RECENT_MAX);
        chrome.storage.local.set({[RECENT_KEY]: list});
    });
}

function showRecentQueries(){
    let box = document.querySelector('.recent');
    if(!recentEnabled || getQuery() || isSuggestionsActive()){
        hideElement(box);
        return;
    }
    loadRecentQueries(list => {
        let items = box.querySelector('.recent-items');
        items.textContent = '';
        list.forEach(query => {
            let chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'recent-chip';
            chip.textContent = query;
            chip.title = query;
            chip.addEventListener('click', () => {
                setQuery(query);
                highlightQueryBox();
                hideElement(box);
            });
            items.appendChild(chip);
        });
        if(list.length && !getQuery()){
            showElement(box);
        }else{
            hideElement(box);
        }
    });
}

function setupRecentQueries(){
    recentEnabled = true;

    // Every search with a query is remembered, also the ones of the hotkeys
    ['openEngine', 'openEngineInBackground', 'openAllInSubmenu'].forEach(name => {
        let original = utils[name];
        utils[name] = function(engine, selection){
            rememberQuery(typeof selection === 'string' ? selection.trim() : '');
            return original.apply(this, arguments);
        };
    });

    document.querySelector('.recent-clear').addEventListener('click', () => {
        chrome.storage.local.remove(RECENT_KEY);
        hideElement(document.querySelector('.recent'));
        highlightQueryBox();
    });

    document.querySelector('.search-input').addEventListener('input', showRecentQueries);
    showRecentQueries();
}

function highlightQueryBox(){
    return document.querySelector('.search-input').focus();
}

function isSpecialSearchEngine(en){
    // TODO: Replace with actions system like in the normal page popup
    return ['COPY'].indexOf(en.url) !== -1;
}

function isTriggeredByKeyboard(event){
    // if click is activated by enter key e.x = e.y = 0 seems to be true
    return event.x === 0 && event.y === 0;
}

function createEngineNodes(engines, options, in_submenu, backCallback){

    let engineNodes = []


    if(in_submenu){
        let backNode = createBackNode(i18n('toolbar_back'))
        let a = backNode.querySelector('.engine-link')
        a.addEventListener('click', (e) => {
            if(isTriggeredByKeyboard(e)){
                backTriggeredByKeyboard = true;
            }
            backCallback()
        });
        engineNodes.push(
            new EngineNode(null, backNode, [])
        )
    }


    engines.forEach(en => {

        if(options.separate_menus && en.hide_in_toolbar){
            return;
        }

        if(en.is_separator){
            let node = createSeparatorNode()
            node.classList.add("separator")
            engineNodes.push(
                new EngineNode(en, node, [])
            )
            return
        }

        let node = createEngineNode(en.name)

        let a = node.querySelector('.engine-link')

        // A click on these searches, a click on other submenus only shows their engines
        if(!en.is_submenu || (en.openall && !en.openall_aux)){
            node.classList.add('searchable')
        }

        a.addEventListener('mouseenter', () => {
            a.href = utils.createSearchUrl(en, getQuery())
        })

        if(en.is_submenu){
            let engineNode = new EngineNode(en, node, createEngineNodes(en.engines, options, true, function(){
                showEngines(engineNodes, in_submenu, in_submenu);
            }))

            a.addEventListener('click', (e) => {
                e.stopPropagation()
                e.preventDefault()
                if(en.openall && hasQuery() && !en.openall_aux){
                    utils.openAllInSubmenu(en, getQuery());
                    if(en.hide_on_click){
                        window.close();
                    }
                }else{
                    showEngines(engineNode.children, true, isTriggeredByKeyboard(e));
                }
            });
            engineNodes.push(engineNode)
        }else{
            engineNodes.push(new EngineNode(en, node, []))
            a.addEventListener('click', (e) => {
                e.stopPropagation()
                e.preventDefault()
                openEngineFromToolbar(en, e.ctrlKey || e.metaKey)
            })
        }

        // Middle click: the search opens in a background tab and the popup stays open,
        // so the same query can be searched with several engines
        a.addEventListener('auxclick', (e) => {
            if(e.button !== 1)
                return;
            e.stopPropagation()
            e.preventDefault()
            if(en.is_submenu){
                if(en.openall && getQuery()){
                    utils.openAllInSubmenu(en, getQuery());
                }
            }else{
                openEngineFromToolbar(en, true)
            }
        })

        if(en.hotkey && options.toolbar_popup_hotkeys){
            let hint = document.createElement('kbd')
            hint.className = 'hotkey-hint'
            hint.textContent = hotkeyName(en.hotkey)
            a.appendChild(hint)
        }

    });

    return engineNodes
}


// Used by the SearchEngineHotKeys
function SelectionUtil(){

    this.getSelection = function(){
        return getQuery();
    }

    this.hasSelection = function(){
        return hasQuery();
    }

}



applyI18n(document);

let engineTemplate = document.getElementById('search-engine-template')
let suggestionTemplate = document.getElementById('suggestion-template')
let searchEngines = document.querySelector('.search-engines')
let suggestions = document.querySelector('.suggestions')
let utils = new ToolbarMenuActionUtils()

// Keep track of if the back button was triggered using the keyboard.
// Used to prevent triggering the search input when the keyup event
// fires, after the click on the back button back to the root menu.
let backTriggeredByKeyboard = false;



// Load the selected text, if any, from the current active tab and place
// it into the search query input when the popup loads.
chrome.tabs.query({active: true, currentWindow: true}, tabs =>{
    if(tabs.length == 1 && tabs[0].id != undefined){

        utils.addVariables(tabs[0].url);

        chrome.tabs.sendMessage(tabs[0].id, {action: "getSelection"}, {frameId: 0}, function(response){

            if(BrowserSupport.hasLastError()){
                return
            }

            if(response !== undefined && response.selection !== undefined){
                setQuery(response.selection);
            }
        });
    }
})


// Opens the first engine that is shown, also inside a submenu. Submenus that only show
// their engines are skipped. Returns false when there is nothing to search with.
function openFirstSearch(){
    let link = document.querySelector('.engine.searchable:not(.is-hidden) .engine-link');
    if(!link)
        return false;
    link.click();
    return true;
}

// Starts the area capture on the tab the popup was opened on. Opening the popup
// grants the activeTab permission for that tab, which the capture needs.
document.querySelector('.capture-button').addEventListener('click', () => {
    chrome.tabs.query({active: true, currentWindow: true}, tabs => {
        if(tabs.length == 1 && tabs[0].id != undefined){
            chrome.runtime.sendMessage({action: 'startCapture', tabId: tabs[0].id}, () => {
                BrowserSupport.hasLastError();
                window.close();
            });
        }
    });
});

// Cache options for use in hasQuery() and other functions
let cachedOptions = null;

chrome.runtime.sendMessage({action:"getToolbarOptions"}, function(response){
    if(response.extra_style){
        let styleNode = document.createElement('style')
        styleNode.appendChild(document.createTextNode(response.extra_style));
        document.querySelector("head").appendChild(styleNode)
    }
})

chrome.runtime.sendMessage({action:"getContentScriptData"}, function(response){

    // Cache options for use in hasQuery()
    cachedOptions = response.options;

    if(response.options.capture_toolbar_button){
        showElement(document.querySelector('.capture-row'));
    }

    if(response.options.toolbar_popup_style === 'icons-only'){
        document.querySelector('.search-engines').classList.add('icons-only');
    }

    if(response.options.toolbar_popup_hotkeys){
        // The query box is the popup's own input, so the hotkeys always work there.
        SearchEngineHotKeys(response.engines, Object.assign({}, response.options, {show_in_inputs: true, hotkeys_while_typing: true}), utils);
    }

    let engineNodes = createEngineNodes(response.engines, response.options, false)

    if(response.options.toolbar_recent_queries){
        setupRecentQueries();
    }

    // Alt+1 to Alt+9 open the engines with the numbers, Alt+Shift+number in the background.
    // The arrow keys move between the engines.
    document.addEventListener('keydown', e => {
        if(e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-9]$/.test(e.code)){
            let link = visibleEngineLinks()[parseInt(e.code.slice(5), 10) - 1];
            if(link){
                e.preventDefault();
                link.dispatchEvent(new MouseEvent('click', {bubbles: true, cancelable: true, shiftKey: e.shiftKey, ctrlKey: e.shiftKey}));
            }
            return;
        }

        let onLink = e.target.classList && e.target.classList.contains('engine-link');
        if(onLink && ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].indexOf(e.key) !== -1){
            e.preventDefault();
            moveEngineFocus(e.target, e.key);
        }else if(onLink && e.key === 'Escape'){
            e.preventDefault();
            highlightQueryBox();
        }else if(e.target.classList && e.target.classList.contains('search-input') && e.key === 'ArrowDown'
                && !isSuggestionsActive()){
            let links = visibleEngineLinks();
            if(links.length){
                e.preventDefault();
                links[0].focus();
            }
        }
    });


    chrome.runtime.sendMessage({action:"getToolbarIcons"}, function(response){
        var images = document.querySelectorAll(".engine .engine-img");
        response.icons.forEach((iconUrl, index) => {
            images[index].src = iconUrl
        });

        if (response.needsCurrentDomain){
            chrome.tabs.query({active: true, currentWindow: true}, tabs =>{
                if(tabs.length == 1 && tabs[0].id != undefined){
                    chrome.runtime.sendMessage({action: "getCurrentDomainIconToolbar", url: tabs[0].url}, function(response){
                        if(response !== undefined && response.indexes.length > 0 && response.icon){
                            var images = document.querySelectorAll(".engine .engine-img");
                            response.indexes.forEach((iconIndex) => {
                                images[iconIndex].src = response.icon;
                            })

                        }
                    });
                }
            })
        }

    });


    hideSuggestions();
    // Show top level menu
    showEngines(engineNodes, false);


    if(response.options.toolbar_popup_suggestions){
        setupSuggestions();
    }

    document.querySelector('.search-input').addEventListener('keydown', e => {
        if(e.code === 'Tab' && isSuggestionsActive()){
            hideSuggestions();
        }
    })

    let isIMEConfirm = false;

    document.querySelector('.search-input').addEventListener("compositionend", e => {
        // The Enter that ends a Japanese or Chinese composition only confirms the text. In
        // Korean every last syllable is still composed when Enter is pressed to search.
        isIMEConfirm = !/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]$/.test(e.data || '');
    });

    document.querySelector('.search-input').addEventListener('keyup', e => {

        if(backTriggeredByKeyboard){
            // When clicking the last back button that opens the root menu using the keyboard,
            // the search input gets focus before the enter button gets released. In this case
            // we don't want to open the first search engine, as that is probably not what
            // the user expects.
            backTriggeredByKeyboard = false;
            return
        }

        if(isIMEConfirm){
            isIMEConfirm = false;
            return;
        }

        if(e.code == 'Enter' && hasQuery()){
            if(!isSuggestionsActive() || !hasActiveSuggestion()){
                if(openFirstSearch())
                    setTimeout(window.close, 10)
                return;
            }
        }else if(!isSuggestionsActive() || !response.options.toolbar_popup_suggestions){
            return;
        }

        if(e.code === 'ArrowDown'){
            nextSuggestions();
        }
        else if(e.code === 'ArrowUp'){
            previousSuggestion();
        }else if(e.code === 'Enter'){
            setActiveSuggestion();
        }
    })


})


