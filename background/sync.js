

const Sync = new function(){


    // The engines without the ones that are not synced, also inside submenus
    function _withoutNosync(engines)
    {
        return engines.filter(en => !en.nosync).map(en => {
            return en.is_submenu ? {...en, engines: _withoutNosync(en.engines || [])} : en;
        });
    }

    function _hasNosync(engines)
    {
        return engines.some(en => en.nosync || (en.is_submenu && _hasNosync(en.engines || [])));
    }

    // Only the engines that are not synced, with the submenus they are in
    function _onlyNosync(engines)
    {
        return engines.filter(en => en.nosync || (en.is_submenu && _hasNosync(en.engines || []))).map(en => {
            return en.nosync ? en : {...en, engines: _onlyNosync(en.engines)};
        });
    }

    // Puts the engines that are not synced back to where they are in this browser. A
    // submenu is found by its name. If it is gone, it is kept with these engines only.
    function _mergeNosync(engines, synced)
    {
        var ret = synced.slice();
        var used = new Set();

        engines.forEach((en, i) => {
            if(en.nosync){
                ret.splice(i, 0, en);
                return;
            }
            if(!en.is_submenu)
                return;

            var match = ret.find(other => other.is_submenu && !other.nosync && other.name === en.name && !used.has(other));
            if(match)
                used.add(match);
            if(!_hasNosync(en.engines || []))
                return;

            if(match){
                var merged = {...match, engines: _mergeNosync(en.engines, match.engines || [])};
                used.add(merged);
                ret[ret.indexOf(match)] = merged;
            }else{
                ret.splice(i, 0, _onlyNosync([en])[0]);
            }
        });

        return ret;
    }

    function _getEnginesToSave(storage)
    {
        return _withoutNosync(storage.getSearchEngines());
    }

    function _getEnginesToLoad(storage, newengines)
    {
        // Engines inside submenus were synced before 0.10.1 even when they were left out
        return _mergeNosync(storage.getSearchEngines(), _withoutNosync(newengines));
    }

    this.saveStorage = function(storage){

        let opts = storage.getSyncOptions();

        let data = {}

        if(opts.sync_engines){
            var engines = _getEnginesToSave(storage);

            var chunks = _splitSearchEnginesIntoChunks(engines);

            data = {...data, ...chunks};

        }
        if(opts.sync_settings){
            data.settings = storage.getOptions();
            data.blacklist = storage.getBlacklistDefinitions();
        }
        if(opts.sync_style){
            data.style = storage.getStyle();
            data.toolbarStyle = storage.getToolbarStyle();
        }

        if(Object.keys(data).length === 0)
            return;


        chrome.storage.sync.set(data, function(){

            if(!BrowserSupport.hasLastError())
                return;

            storage.setSyncOptions({
                sync_engines : false,
                sync_settings: false,
                sync_style : false
            });

            chrome.notifications.create({
                type: 'basic',
                iconUrl: '/img/icon48.png',
                title: i18n('notif_sync_error_title'),
                message: i18n('notif_sync_failed', [chrome.runtime.lastError['message']])
            });

        });


    }

    this.loadStorage = function(storage, items){

        var opts = storage.getSyncOptions();

        if(opts.sync_engines){

            if(items.hasOwnProperty('engines_chunk_count') && items.engines_chunk_count > 0){
                var synced_engines = _getChunkedEngines(items);
                // The engines of this browser are kept when the synced ones can't be read
                if(synced_engines !== null)
                    storage.setSearchEngines(_getEnginesToLoad(storage, synced_engines));
            }
            else if(items.hasOwnProperty('engines'))
                storage.setSearchEngines(_getEnginesToLoad(storage, items.engines));

        }

        if(items.hasOwnProperty('settings') && opts.sync_settings)
        {
            storage.setOptions(items.settings);
        }

        if(items.hasOwnProperty('blacklist') && opts.sync_settings)
        {
            storage.setBlacklistDefinitions(items.blacklist);
        }

        if(items.hasOwnProperty('style') && opts.sync_style)
        {
            storage.setStyle(items.style);
        }

        if(items.hasOwnProperty('toolbarStyle') && opts.sync_style)
        {
            storage.setToolbarStyle(items.toolbarStyle);
        }


    }

    this.updateStorage = function(storage, changes){

        var opts = storage.getSyncOptions();


        if(changes.hasOwnProperty('settings') && opts.sync_settings)
        {
            storage.setOptions(_getNewValueOrDefault(changes.settings, {}));
        }

        if(changes.hasOwnProperty('blacklist') && opts.sync_settings)
        {
            storage.setBlacklistDefinitions(_getNewValueOrDefault(changes.blacklist, []));
        }

        if(changes.hasOwnProperty('style') && opts.sync_style)
        {
            storage.setStyle(_getNewValueOrDefault(changes.style, ''));
        }

        if(changes.hasOwnProperty('toolbarStyle') && opts.sync_style)
        {
            storage.setToolbarStyle(_getNewValueOrDefault(changes.toolbarStyle, ''));
        }

        if(opts.sync_engines){

            if(changes.hasOwnProperty('engines')){
                storage.setSearchEngines(_getEnginesToLoad(storage, _getNewValueOrDefault(changes.engines, [])));
            }
            else{

                var chunks = Object.keys(changes).filter(function(value,index){
                    return value.startsWith('engines_chunk_');
                });

                if(chunks.length > 0){
                    _reloadFromSync(storage);
                }

            }



        }
    }

    function _getNewValueOrDefault(option, default_value){
        if(option.newValue === undefined){
            return default_value;
        }
        return option.newValue;
    }

    function _getChunkedEngines(sync_items)
    {

        var count = sync_items.engines_chunk_count;

        var chunks = [];

        for(var i=0; i < count; i++){

            var key = 'engines_chunk_' + i;

            if(sync_items.hasOwnProperty(key)){
                chunks.push(sync_items[key]);
            }
        }


        try{
            var engines = JSON.parse(chunks.join(''));
        }
        catch(e){
            chrome.notifications.create({
                type: 'basic',
                iconUrl: '/img/icon48.png',
                title: i18n('notif_sync_error_title'),
                message: i18n('notif_sync_parse_failed', [String(e)])
            });
            return null;

        }

        return engines;

    }

    function _reloadFromSync(storage)
    {

        chrome.storage.sync.get(null, function(items){

            if(BrowserSupport.hasLastError()){

                chrome.notifications.create({
                    type: 'basic',
                    iconUrl: '/img/icon48.png',
                    title: i18n('notif_sync_error_title'),
                    message: i18n('notif_sync_update_failed', [chrome.runtime.lastError['message']])
                });
                return;
            }

            Sync.loadStorage(storage, items);

        });

    }


    // The size of a character of a stored string. The quota counts the bytes of the value as
    // json, where a Korean character has 3 bytes. Chrome also writes "<" and ">" as \u003C.
    function _storedSize(char)
    {
        if(char === '"' || char === '\\')
            return 2;
        var code = char.codePointAt(0);
        if(char === '<' || char === '>' || code === 0x2028 || code === 0x2029)
            return 6;
        return code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    }

    function _splitSearchEnginesIntoChunks(original_engines)
    {
        // An item can have 8192 bytes, with its key
        var max_size = 7000;

        var chunks = [];
        var chunk = '';
        var size = 0;

        // Goes through whole characters, so the parts of an emoji are not separated
        for(var char of JSON.stringify(original_engines)){
            var char_size = _storedSize(char);
            if(size + char_size > max_size){
                chunks.push(chunk);
                chunk = '';
                size = 0;
            }
            chunk += char;
            size += char_size;
        }
        chunks.push(chunk);

        if(chunks.length === 1){

            // try to remove some old values if they are present.
            chrome.storage.sync.remove(
                Array.from({length: 30}, function(_, i){return 'engines_chunk_'+i})
            );

            return {'engines' : original_engines, 'engines_chunk_count' : 0}
        }

        var ret = {'engines_chunk_count' : chunks.length};

        for(var i=0; i<chunks.length; ++i){
            ret['engines_chunk_'+i] = chunks[i];
        }

        return ret;

    }



}
