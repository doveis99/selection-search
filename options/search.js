// Searches the settings of all tabs.
//
// While text is typed into the search box of the sidebar, all tabs are shown at
// once and only the settings that contain the text are left visible: a setting
// row matches by its label and description, a card by its title (then the whole
// card stays visible). Clearing the search goes back to the tab that was open.

function initSettingsSearch(){

	var input = $('#settings-search');
	if(!input.length)
		return;

	function normalize(text){
		return (text || '').replace(/\s+/g, ' ').trim().toLowerCase();
	}

	function clear(){
		$('body').removeClass('searching');
		$('.search-miss').removeClass('search-miss');
		$('.search-hit').removeClass('search-hit');
		$('#search-empty').hide();
	}

	function run(){
		var query = normalize(input.val());
		clear();
		if(!query)
			return;

		var count = 0;
		$('body').addClass('searching');
		$('.dropdown-popup, #hotkey_info').hide();

		$('.panel').each(function(){
			var panel = $(this);
			var panelHits = 0;

			panel.find('.card').each(function(){
				var card = $(this);
				var title = card.children('.card-title');

				if(!this.getClientRects().length){
					card.addClass('search-miss');
					return;
				}
				if(title.length && normalize(title.text()).indexOf(query) !== -1){
					card.addClass('search-hit');
					panelHits += 1;
					count += 1;
					return;
				}

				var rows = card.find('.setting, .setting-block');
				var cardHits = 0;
				rows.each(function(){
					var row = $(this);
					// Rows that the page hides, like the options of an unused activator, don't count
					var shown = this.getClientRects().length > 0;
					if(shown && normalize(row.text()).indexOf(query) !== -1){
						row.addClass('search-hit');
						cardHits += 1;
					}else{
						row.addClass('search-miss');
					}
				});

				if(cardHits){
					// Only the matching rows of the card are shown, with its title
					card.children().not('.card-title').not('.search-hit').not('.activator_options').addClass('search-miss');
					card.find('.activator_options').each(function(){
						if(!$(this).find('.search-hit').length)
							$(this).addClass('search-miss');
					});
					panelHits += cardHits;
					count += cardHits;
				}else{
					card.addClass('search-miss');
				}
			});

			if(!panelHits)
				panel.addClass('search-miss');
		});

		$('#search-summary-text').text(i18n('search_results', [input.val().trim(), String(count)]));
		$('#search-empty').toggle(count === 0);
		window.scrollTo(0, 0);
	}

	input.on('input', run);

	input.on('keydown', function(e){
		if(e.key === 'Escape'){
			input.val('');
			run();
		}
	});

	$('#search-clear').on('click', function(){
		input.val('').focus();
		run();
	});

	// Choosing a tab ends the search
	$('#nav').on('click', 'a', function(){
		if(input.val()){
			input.val('');
			run();
		}
	});

	// "/" focuses the search box, like on many sites
	$(document).on('keydown', function(e){
		if(e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey)
			return;
		var target = e.target;
		if(target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
			return;
		e.preventDefault();
		input.focus();
	});
}

$(document).ready(initSettingsSearch);
