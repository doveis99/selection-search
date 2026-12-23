
function initFormExtractor(engineEditor){

	// The types of inputs a search term can be typed into
	var _types = ['text', 'search', 'url'];

	function is_search_field(el){
		if(!el || el.nodeType !== 1)
			return false;
		return el.nodeName === 'TEXTAREA' || (el.nodeName === 'INPUT' && _types.indexOf(el.type) !== -1);
	}


	// Listens on the document, so it also works for inputs the page adds later. The path
	// has the real input when it is inside of a web component.
	document.addEventListener('click', function(e){

		if(!e.ctrlKey || !e.altKey)
			return;

		var input = e.composedPath()[0];

		if(!is_search_field(input))
			return;

		var form = $(input.form || []);

		var method = form.attr('method') || 'get';

		engineEditor.show(e.pageX, e.pageY);

		if(form.length == 0 || !(method.toLowerCase() == 'get' || method.toLowerCase() == 'post') || !input.name){
			engineEditor.showError(i18n('editor_error_parse_form'));
			return;
		}

		var action = form.attr('action') || '';

		var url = location.protocol + '//' + location.host + location.pathname;
		url = urlparse.urljoin(url, action);

		var this_name = input.name;

		var params = jQuery.map(form.serializeArray(), function(q, i){
			if(q.name == this_name){
				return null;
			}
			return q;
		});

		var query = this_name + '=%s';
		if(params.length > 0)
			query += '&' + jQuery.param(params);

		if (method.toLowerCase() == 'post')
			url = url + '{POSTARGS}'+query + '{POSTENCODING}'+(document.inputEncoding || 'UTF-8');
		else
			url = urlparse.urljoin(url, '?' + query);

		var en = {
			name : location.host,
			url : url,
			post: method.toLowerCase() == 'post',
		}
		var icon = $('head link[rel="shortcut icon"]').first().attr('href');

		if (icon)
			en.icon_url = urlparse.urljoin(location.protocol + '//' + location.host + location.pathname, icon);

		engineEditor.load(en);
	}, true);

}
