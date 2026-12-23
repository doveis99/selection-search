
var EventUtils = new function(){

    var _that = this;

    var _textInputTypes = {'text':1, 'search':1, 'url':1, 'tel':1, 'email':1, 'password':1, 'number':1, '':1};

    // The element the event happened on. Events from inside a shadow root (web
    // components) are reported for the host element, the path still has the real one.
    function _eventElement(event){
        var path = typeof event.composedPath === 'function' ? event.composedPath() : [];
        return path.length ? path[0] : event.target;
    }

    function _isEditable(el){
        if(!el || el.nodeType !== 1)
            return false;
        if(el.nodeName === 'TEXTAREA')
            return true;
        if(el.nodeName === 'INPUT')
            return (el.getAttribute('type') || '').toLowerCase() in _textInputTypes;
        return el.isContentEditable === true;
    }

    // The focused element, also inside shadow roots
    function _deepActiveElement(){
        var el = document.activeElement;
        while(el && el.shadowRoot && el.shadowRoot.activeElement){
            el = el.shadowRoot.activeElement;
        }
        return el;
    }

    this.isEditableElement = _isEditable;

    this.eventInInputElement = function(event){
        var el = _eventElement(event);
        // Inputs that are not for text, like checkboxes, also count, as before
        if(el && el.nodeType === 1 && el.nodeName === 'INPUT')
            return true;
        return _isEditable(el) || _isEditable(event.target);
    }

    // True when the selected text is inside an input, a textarea or an editable
    // element, wherever the mouse was pressed when it was selected.
    this.selectionInInput = function(){
        var el = _deepActiveElement();
        if(!_isEditable(el))
            return false;
        if(el.nodeName === 'TEXTAREA' || el.nodeName === 'INPUT'){
            try{
                return el.selectionStart !== el.selectionEnd;
            }catch(e){
                return false;
            }
        }
        var selection = window.getSelection();
        return selection.rangeCount > 0 && !selection.isCollapsed && el.contains(selection.anchorNode);
    }

    // Typing in an editable element, not a modifier key or a shortcut on its own
    this.isTypingEvent = function(event){
        if(event.ctrlKey || event.metaKey || event.altKey)
            return false;
        if(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Escape', 'Tab'].indexOf(event.key) !== -1)
            return false;
        return _isEditable(_eventElement(event)) || _isEditable(_deepActiveElement());
    }

    // Typing that changes the text, unlike e.g. F2 or the arrow keys. An IME reports "Process".
    this.isTextKey = function(event){
        var key = event.key || '';
        return (key.length === 1 || ['Enter', 'Backspace', 'Delete', 'Process', 'Dead', 'Unidentified'].indexOf(key) !== -1)
            && _that.isTypingEvent(event);
    }

}
