# Selection Search

This is the code for the Selection Search extension for
[Chrome](https://chrome.google.com/webstore/detail/selection-search/gipnlpdeieaidmmeaichnddnmjmcakoe)
and
[Firefox](https://addons.mozilla.org/en-US/firefox/addon/selection-search-ff/).

* https://chrome.google.com/webstore/detail/selection-search/gipnlpdeieaidmmeaichnddnmjmcakoe
* https://addons.mozilla.org/en-US/firefox/addon/selection-search-ff/

## Changelog

*0.10.2*
- Long images are split into up to 10 pieces for Gemini and Claude, which scale a single long image down
  until its text can't be read. The pieces are attached from top to bottom and overlap a little. Google
  Lens still gets the whole image.
- Fixed: "Capture elements larger than the screen at once" could not be turned on. Chrome does not allow
  `debugger` as an optional permission, so it is a required permission now and the switch is a normal
  setting, which is off by default.
- Fixed: with that setting long elements were captured as the visible part of the page over and over. They
  are captured in parts as big as the screen now, still without scrolling.

*0.10.1*
- Fixed: after resetting everything, the old settings came back from the synced data. A reset now
  turns syncing off in this browser, and also clears the block list.
- Fixed: Enter in the toolbar popup did nothing when the first item is a submenu, and used the first
  engine of the main menu inside a submenu. It uses the first engine that is shown now.
- Fixed: Enter had to be pressed twice in the toolbar popup after typing Korean.
- Fixed: the search engine with the url `%s`, which opens the selected address, did not work in the
  context menu, with a hotkey and with "open all".
- Fixed: syncing was turned off when the search engines contain long Korean text, e.g. AI prompts.
  The size is now counted like Chrome does. Synced engines that can't be read no longer replace the
  engines of the browser.
- Fixed: "Put frequently used engines first" also changed the stored order of the engines in submenus.
- Fixed: search engines inside submenus were synced when they are set to be left out.
- The setting for text fields now applies to every way of opening the menu: "off" also with keyboard
  and mouse, and "show button" also when the menu of the page is not opened with the button.
- Typing over selected text in a text field no longer starts a hotkey without Ctrl or Alt.
- The hotkey of a submenu with "open all" no longer opens the url of the submenu as well.
- Adding an engine with CTRL+ALT+click also works in search fields of the type `search`, in multi-line
  fields and in fields that are added after the page has loaded. The dialog keeps its design when the
  popup menu is disabled.
- Options page: engines without a name or url are marked instead of being dropped when saving, and
  reordering engines is always noticed as a change. The export contains the block list.
- "Open all" is shown in the context menu without a selection when engines can be used without one.
- Removed what was left of the circular menu and the mycroft search. `npm test` works again.

*0.10.0*
- New options page: grouped tabs, a search for settings and a dark mode.
- One setting for text fields ("off", "Ctrl+click" or "show button") replaces three.
- Syncing is turned on and off as a whole, single engines can still be left out.
- Toolbar popup: recent queries, Alt+number and the arrow keys, Ctrl+click or a middle click opens a
  search in the background. Without a query the site of the engine is opened.
- The button for selected text also works in text fields inside of web components.
- Removed: the circular menu, four popup designs, the mycroft search and the switch that turned the
  toolbar popup off.

*0.9.22*
- Fixed: Gemini's new prompt editor got the query several times and it was never sent. The editor
  took the event that followed the typed text as more typed text, and it does not clear its text
  when asked to. The text of the editor is now selected and replaced by pasting the query a moment
  later, which also keeps the line breaks of a query.
- The send and stop buttons and the attached images of the new Gemini page are recognized.

*0.9.21*
- The pages that do POST searches and searches with a special encoding can be opened by any web
  page. They no longer build html from the values in their url, and only open http and https
  addresses.
- The Google start page only asks the extension for a captured image while one is waiting for
  Google Lens, so opening it no longer starts the background script every time.
- Suggestions in the toolbar popup are requested in the language of the browser, and an answer
  that arrives late no longer replaces the suggestions of what was typed since.
- Fixed: the placeholder icon of a search engine was broken when its name starts with `<` or `&`.
- The version stored with the settings is taken from the manifest, and versions are compared by
  their numbers (as text 0.9.9 counted as newer than 0.9.10).
- The tests can be run with `npm test`.

*0.9.20*
- Fixed: a query sent to Gemini automatically was sometimes taken without an answer, only the
  spinner was shown. The query was typed and sent within a few milliseconds of the page starting
  and of switching to the temporary chat. Now nothing is clicked or typed before the page has
  loaded, is drawn and was left alone for a moment, the temporary chat has to be shown by the chat
  itself and not only by its button, and the query is sent a moment after it was typed. The query
  arrives about a second later than before.
- Fixed: when Gemini had restored a draft into the prompt box, the draft was sent instead of the
  query.
- Fixed: the send button of Gemini is no longer clicked while it stops an answer, the button that
  turns the temporary chat off is no longer taken for the stop button, and a query that Gemini puts
  back into the url of a chat is not sent again.

*0.9.19*
- The searches of the context menu are opened by the page with a link when they open in a new
  active tab, like the searches of the popup, so they open in the installed app of the site (PWA).
  The link needs the right click on the page to be recent; if the menu stayed open too long or the
  page can't run scripts, the extension opens the tab instead. "Open all" opens only the first
  search with a link.

*0.9.18*
- A right click cancels the capture like Esc. While an area is dragged or a selection is shown, it
  drops the selection instead and goes back to picking.

*0.9.17*
- A clicked element that is larger than the screen, or partly outside it, is captured as a whole
  instead of only its visible part. The page is scrolled and the pieces are joined, fixed elements
  such as headers are hidden meanwhile, and the page returns to where it was afterwards. The
  highlight shows the size of the whole element.
- New option "Capture elements larger than the screen at once". It requests the optional
  `debugger` permission and captures the element in one screenshot without scrolling. If the
  debugger can't be attached, the page is scrolled instead.

*0.9.16*
- The image and area searches of Gemini and Claude are opened by the page with a link when they open
  in a new active tab, like the searches of the popup, so they open in the installed app of the site
  (PWA). If the link can't be opened in time, the extension opens the tab instead.

*0.9.15*
- The image and area searches (Google Lens, Gemini and Claude) follow the "Open search in new tab",
  "Open search in background tab" and "Open new tabs in last position" options like the other
  searches, instead of always opening a new tab. By default they now open in the current tab.
- Fixed: the option of a search engine to negate "Open search in new tab" had no effect in the
  context menu, the toolbar popup and the engine hotkeys, and opened the search in the current tab
  from the popup when background tabs were enabled.

*0.9.14*
- The image is no longer copied to the clipboard on every capture. The capture bar has a "Copy"
  button instead (or Ctrl+C), which copies the selected area or image to the clipboard without
  searching it. The option of 0.9.13 is removed.

*0.9.13*
- The image of the area capture is copied to the clipboard as well, in full size, so it can be pasted
  anywhere. It can be turned off in the general options.

*0.9.12*
- "Search this image" in the context menu of images. It opens the capture with the image already
  selected, so only the question and the target are left to choose. The original image is sent when
  it can be loaded (same origin images, data urls and images that allow CORS), otherwise the part of
  it that is visible on the screen. Images in frames are shown in the bar of the capture. It can be
  turned off in the general options.
- The capture can select elements of the page: move the mouse over the page and click the highlighted
  element. The mouse wheel moves the highlight to the surrounding element and back. Dragging still
  selects a free area. A clicked image is sent as the original image too.

*0.9.11*
- Search by capturing an area of the page. Choose "Search by capturing an area" in the context
  menu (right click on the page, an image or a link) or use the button below the search engines in
  the toolbar popup, drag an area and choose Google Lens, Gemini or Claude. Gemini and Claude get
  the image together with an optional question. The question is only sent automatically if there
  is one and "Type and send queries automatically" is on, otherwise the image is only attached.
  The temporary chat / incognito options apply to the image too. If the image can't be attached
  automatically it is copied to the clipboard, so it can be pasted with Ctrl+V.
  The context menu item, the toolbar button and a default question can be set in the general options.
- Adds the `activeTab` and `scripting` permissions, which the capture needs to show the selection and
  to take the screenshot only when the menu item or the toolbar button is used. The minimum Chrome
  version is now 112.
- The temporary chat and incognito options are no longer disabled when the automatic sending of
  queries is turned off, because they also apply to captured images.

*0.9.10*
- Automatically type and send queries passed in the url (`q`, `prompt` or `custom_query`) on Gemini
  (`https://gemini.google.com/app?q=%s`) and Claude (`https://claude.ai/new?q=%s`). By default the
  query is sent in Gemini's temporary chat / Claude's incognito mode and is not sent if that mode
  can't be confirmed. Can be configured in the general options.
- Korean localization and a redesigned options page.
- Refreshed popup design and a larger editor for search urls.

*0.9.9*
- Add optional "Allow engines without selection" feature. When enabled, the popup can be activated
  without text selection, allowing the extension to be used as a link collection tool for quick
  navigation to frequently used URLs. The feature is disabled by default to maintain backward
  compatibility. Context menu also appears on page context (right-click anywhere) when enabled.

*0.9.8*
- Remove search engine icon source that no longer works (faviconkit). This could in some cases cause
  a blank icon to get loaded.

*0.9.7*
- Improve support for IME input in toolbar popup (See issue #173)
- Change to use a html class to shown/hidden the popup menu to make it easier to override
  the display property of the popup with custom CSS.

*0.9.6*
- Fix issue where icons in some cases could fail to load because the fallback icon loading did
  not work. This may improve the icon loading for some users.

*0.9.5*
- Add option to trigger "open all" feature on submenues with middle click only.
- Make back button in toolbar button go back only one level at the time
- Fix issue where "open all" on submenues could crash if the submenu contained separators
- Change default search engines on new installs to use https

*0.9.4*
- Add ability to customize the toolbar popup with css
- Include separators in the toolbar popup. Hidden by default, but can be made visible with custom css.

*0.9.3*
- Fix issue where some icons failing to load could trigger a loop in the image loading, which could
  cause high CPU usage and pages failing to load.
  *This was caused by a use_dynamic_url feature in chrome which seems to not be fully implemented
  causing some internal icons to not be accessible by the extension.
  use_dynamic_url has been disabled until this is fixed in Chrome.*

*0.9.2*
- Improvements to icon loading. The icons are now loaded in the background worker, similar to
  how it was done in the 0.8.* versions of the extensions. This should make the icons load faster
  and with less chance of icons failing to load.

  **Note**: The icons are cached in the sessions store provided by the browser.
  This storage has limited capacity.
  If you have a lot of search engines or have many large custom icons, you can hit the limit.
  This will cause some icons to fail to load. If this happens try to use smaller icons if you
  have custom icons. If that does not help report the issue as it may be possible to make the
  usage of the storage more efficient if necessary.

  You can also hit the limit if you make a lot of changes to your search engines in one go,
  but this should be fixable by just restarting the browser as this will cleanup old entries
  in the storage.

*0.9.1*

- Fix issue with context menu items requiring two clicks to work
- Fix issue where the context menu items was not added properly
- Fix issue where hitting enter in the toolbar search box would not open the first search engine
- Changed icon loading to use the icon urls directly, instead of loading the
  icons in the background, as the background loading does not work properly
  with manifest v3. This will probably also fix some issues where custom
  svg images would not load.

*0.9.0*

- Rewrite of internals to migrate the extension to manifest V3, as required by Chrome.
- No new features or bug fixes in this realease.

*0.8.64*

- Added search-url variable PAGE_QS_VAR_NO_ENCODING to add query string variables without encoding (
  e.g., session keys)

*0.8.63*

- Added new buttons to allow adding new search engines/separators/submenus at specific positions in the search engine list


*0.8.62*

- Added search-url variable %PAGE_ORIGIN_NO_ENCODING, same as %PAGE_ORIGIN, but without URL encoding

*0.8.61*

- Added option to enable the search engine popup blacklist/whitelist to also affect the search
  engine hotkeys.
  The options is located under Popup menu -> Advanced -> Blacklist/whitelist.

*0.8.60*

- Don't try to load settings from sync storage if sync is disabled in settings, this could fail in
  some special cases.

*0.8.59*

- Add option to open seaches in a small popup window

*0.8.58*

- Fix issue where the popup could be partially positioned outside the top of the browser window and
  become unreachable. Mostly an issue for very large popup menus with many search engines.

*0.8.57*

- Fix mycroft integration.
- Add an additional source for serach engine icons that is used if the default source does not have
  an icon.

*0.8.56*

- Added special search engine marker for sites requiring encodings other than UTF-8. Simply append
  {SPECIALENCODING} to the end
  of the search engine url. This enables the feature and the browser should be able to auto detect
  the correct encoding.

*0.8.55*

- Possible fix for freezing tabs for searches opened in new foreground tab

*0.8.54*

- Revert escape feature (\}) added in previous release. This broke some search placeholders.

*0.8.53*

- Added option to open search in new window
- Make it possible to add search url to the submenu root item. If a search url is added it will open
  when clicking the submenu root item,
  unless the openall on click option is checked.
- Improved replacement of bracket placeholders ({%s}). If "}" must be used inside the placeholder it can now be escaped using "\}".
- Improved regexp placeholder replace converter. The old "re:" converter still works for backwards compatibility. The new improved
  converter is called "replace:", and is documented under "More Variables" at the top of the options page.

*0.8.52*
- Upgraded to latest jquery version to get latest security fixes

*0.8.51*
- Fix issue with saving changed settings on options page

*0.8.50*
- Reverted change in last release to disable double click activator in input elements. Added this as an option instead.
- Added option to hide popup on document scroll event

*0.8.49*
- Fix icons failing to loading in Chrome 76
- Copy raw selection (preserves whitespace) when using the special COPY search engine
- Disable double click activator in input elements

*0.8.48*
- Moved data storage from localStorage to chrome.storage.local to prevent data from getting lost when clearing browser cache (Reported on firefox).
  It should not change the behaviour of the extension for the user, it should continue to work as before.

*0.8.47*
- Added regular expression selection converter. See under "More Variables" on options page.
- Added option to turn in-site popup blacklist into a whitelist.
- Improved toolbar popup support for older chrome versions.

*0.8.46*
- Replace newlines in selection with spaces

*0.8.45*
- Added option to allow the popup to open when there are newlines in the selection. Only affects the inline popup and toolbar popup.

*0.8.44*
- Fix bug that prevented sub menus from being dragged/moved on the options page

*0.8.43*
- Enable the search engine hotkeys even when the inline popup menu is disabled

*0.8.42*
- Fixed bug where the popup could not be opened with the click activator when the "open on double click" option was active
- Fixed options page reloading when checking the circular menu option

*0.8.41*
- Fix potential bug on options page when opening the options page with an empty database

*0.8.40*
- No new features, only internal changes and tweaks for better compatibility with other browsers
- Updated to use newer notifications api for better compatibility with other browsers
- Updated JQuery version
- A firefox version of the extension is now available

*0.8.39*
- Added optional search suggestions to the toolbar popup
- Fixed some issues with the special COPY and Domain(%s) search engines in the toolbar popup

*0.8.38*
- Fixed mycroftproject integration. The integration failed to work after mycroftproject switched to use https.

*0.8.37*
- Added toolbar popup when clicking the selection search icon next to the address bar in the upper right corner or chorme. The popup can be enabled/disabled on the options page.

*0.8.36*
- Disable search hotkeys in inputs/textareas if "Show in inputs and textareas" option is unchecked

*0.8.35*
- Added raw search engine placeholder which does not encode the selected text before inserting it into the search url

*0.8.34*
- Fixed bug in context menu where the open all option for a sub menu did not work together with the don't show menu option

*0.8.33*
- Added help text about encoding when using POST searches.

*0.8.32*
- Added support for search engine placeholders with converters. E.g. {%s|upper} and {%s|lower} will tranform the selection to all upper case or all lower case respectively.
- Updated the service url where the search engine icons are loaded from.

*0.8.31*
- Fixed bug on options page where the content in the some search engine fields (name, search url, icon url) would disappear
  if the double quote character appeared in any of those fields.

*0.8.30*
- Made the special "open selected url" search engine (when using only '%s' as search engine to open non-hyperlinked urls in a webpage)
  use the same settings as other search engines with respect to opening the result in new tab or not.

*0.8.29*
- Added option to enable auto activator in inputs and textareas

*0.8.28*
- Some improvements to the save button on the options page
- Auto close search engine options popup on options page when clicking outside page
- Bugfix: Don't follow the link when clicking on a submenu without the "open all" option enabled

*0.8.27*
- Added configurable delay for opening the popup when using the auto popup activator

*0.8.26*
- Make the popup work in older versions of Chrome that don't support Shadow DOM

*0.8.25*
- Change to use closed shadow dom for the popup to prevent the websites from beeing able to seeing the search engines a user has installed.
- Added option to allow single search engines to negate the global "open in new tab" option.

*0.8.24*
- Changed the default popup activation button to left mouse button. This was done because
google is threatening to remove the extension from the web store because they claim it "does not work".

*0.8.23*
- Added keyboard hotkeys to activate search engines

*0.8.22*
- Added experimental support for cyrillic encoding of the search placeholder. This can be used by using the following placeholder in the url: {%(CP1251)s}

*0.8.21*
- Added optional auto hiding of the popup if it has not been used after a configurable delay

*0.8.20*
- Fixed bug in Keyboard+Mouse activator where the popup would trigger without holding the keyboard key when returning to the page
after the page lost focus because of certain keyboard shortcuts. (thanks to @bijancamp)
- Improved icon quality for users with high density display. (thanks to @bijancamp)

*0.8.19*
- Added option to open searches in incognito mode

*0.8.18*
- Fixed bug where an erroneous colon (:) was added to the end of the HOST_NAME variable when using the context menu search

*0.8.17*
- Added a blacklist to be able to disable the popup on specific sites

*0.8.16*
- Fixed POST searches in new versions of chrome. A change in Chrome version 56 and newer broke the POST search.

*0.8.15*
- Fixed bug introduced in the last release that caused the icons to disappear

*0.8.14*
- Added option to set a limit on the length of the selection that will activate the popup

*0.8.13*
- Fix visual bug in search engine list on options page
- Fix bug in context menu when used the "openall" option
- Fix separator alignment in icon only styles
- Added option to sort search engines by usage count

*0.8.12*
- Fix POST searches which are no linger double urlencoded
- Remove the the {%-s} added in the previouse release which is no longer needed

*0.8.11*
- Added new placeholder that don't encode spaces {%-s}

*0.8.10*
- Added option to show the popup directly without the button when using the auto activator. (thanks to @bijancamp)
- Added option to configure how the popup is repositioned when it hits the edge of the window. This can be configured using CSS config options. (thanks to @bijancamp)
- Some changes to the circular menu

*0.8.9*
- Add experimental circular menu

*0.8.8*
- Treat content editable elements the same as textareas and input elements (thanks to @bijancamp)
- Add option to show tooltips when hovering the search engines in the popup
- Fix for sub menus not showing first item when using the "No selection" style

*0.8.7*
- Add option to position the auto popup button relative to the mouse
- Fix preview of the auto popup button on options page

*0.8.6*
- Try to reload icons if they don't load the first time

*0.8.5*
- Revert the old way where the popup would not open when there was a newline in the selection.
- Prevent the menu from wrapping when the menu hits the edge of the page. (Does not update custom styles)
- Set default text direction to left to right.


*0.8.4*
- Fix loading of sub menu icons.
- Fix styling of sub menus. The css has also changed a little bit
  so custom styling may need to be updated.

*0.8.3*
- Fix icon scaling.

*0.8.2*
- Fix bug in the icon loading introduced in the previous version.

*0.8.1*
- Big rewrite of a lot of the code. It now uses a shadow DOM to prevent interference to/from the page
  where the popup is inserted. The code should also be cleaner.
- Fix for extension breaking search in the pdfviewer.
- The way the icons are loaded have changed so there should no longer be warings about unsafe content on https pages. So the option to remove icons from https pages was removed.
- Prevent links from opening when selection is on a link.

*0.7.26:*
- Fix popup preview on options page
- Fix icon alignment

*0.7.25:*
- Allow to run on file:// urls.
- Make copy work in sub menus when open all is clicked.

*0.7.24:*
- Added option to use multiple activators.

*0.7.23:*
- Added possibility to specify if a new tab should be opened in the background or foreground for individual search engines.

*0.7.21/22:*
- Added additional placeholder "{%+s}" that replaces spaces with +
- Changed the way the search engines are stored to increase the number of search engines that can be synced.

*0.7.20:*
- Add option to disable javascript effects. (Fade in/out of popup menu)

*0.7.19:*
- Add better error message.

*0.7.18:*
- Fixed POST searches.

*0.7.17:*
- Removed unneeded permissions. The tabs and clipboard was not  actually needed.

*0.7.16:*
- Added option to modified the position of tabs when opening a new tab.

*0.7.15:*
- Added a COPY option to copy selection to the clipboard. (See under "More variables" on the options page)
- Added an option to open the popup on double click. (Under "Advanced settings")

*0.7.14:*
- Added CURRENT_DOMAIN as a variable to the icon url. The favicon from the current domain will be used.

*0.7.13:*
- Added synchronization of search engines and settings

*0.7.12:*
- Fix mycroft search
- Update to manifest version 2

*0.7.11:*
- Updated jquery

*0.7.10:*
- Added option to disable the CTRL+ALT+click shortcut for adding search engines. It can sometimes be buggy so if you don't use it you can now disable it.

*0.7.9:*
- Make the search engines in the popup menu open in background tabs if "Open search in background tab" is checked.
- Added %PAGE_QUERY_STRING and %PAGE_QS_VAR(name) variables. (Only useful for advanced usage)

*0.7.8:*
- Added option to close popup after click on a search engine. You find it under "Popup Menu" at the bottom of "Advanced Settings".

*0.7.6, 0.7.7:*
- Changed the way icons are loaded to prevent it from affecting the page load time.

*0.7.4, 0.7.5:*
- Fixed bug in newer versions of chrome.

*0.7.3:*
- Fixed mycroft.mozdev.org bug.

*0.7.2:*
- Added option to open all search engines in a submenu.

*0.7.1:*
- Added submenus
- Added separators
- ** If the submenus or separators don't look correct, you should try to reload
  you menu style. You can reload the style by reselecting the style you are using and save.**

*0.6.0:*
- Separated the context menu and the popup. They can now be used simultaneously.

*0.5.9:*
- Fixed bug with "Show in inputs and textareas" option, introduced by chrome 11.

*0.5.8:*
- Added more search-url variables: %PAGE_HOST, %PAGE_URL, %PAGE_ORIGIN

*0.5.7:*
- Fix to prevent breaking evernote.com

*0.5.6:*
- Fix error with export of settings when settings contains special characters.

*0.5.5:*
- Added export and import of settings and search engines

*0.5.4:*
- POST engines should now work a little better and they now also work with the context-menu option.

*0.5.3:*
- Fix for problem with POST engines with Chrome 9.

*0.5.2:*
- Added a new menu activation method. You can now configure a keyboard shortcut + a mouse button to activate the menu. For example Ctrl+left click, Ctrl+Shift+right click etc.

*0.5.1:*
- Fixed failing acid3 test
- Fixed "Insert Image" lab feature in Gmail.
- Changed options styling

*0.5.0:*
- Added option to show the search engines in the context menu (right click menu). It can be changed in the options under "Menu Activation".

*0.4.5:*
- Its now possible to select text in inputs and textareas and do a search. You have to CTRL+click inside the input or textarea to show the popup.

*0.4.4:*
- Small change to allow opening of urls with the special search engine: "%s"

*0.4.3:*
- It should now work better with sites that use different encodings, but it's not 100% perfect.

*0.4.2:*
- Added option to remove icons from popup to prevent insecure content warnings.
- It now works better on pages that use frames.

*0.4.1:*
- Search engines that are using the POST method is now supported.
- New search engines can be added by holding ctrl+alt and clicking on the search input in a form
- The selected text can now be edited in the popup.

*0.3.2:*
- Added reordering of the search engines

*0.3.1:*
- It's now possible to add search engines from http://mycroft.mozdev.org

*0.2.2:*
- Some small changes

*0.2.1:*
- Added option to automatically open menu when text is selected.
- Some other changes and it should work much better now.

*0.1.6:*
- doubleclick selection with left button should work now

*0.1.5:*
- fixed error in version 0.1.4

*0.1.4:*
- Added option to open search in new tab

*0.1.3:*
- Now it works better when text is selected with double click (but only when middle click is used to activate menu)
- Added some predefined styles in the options page

*0.1.2:*
- Changed how the custom css is added

