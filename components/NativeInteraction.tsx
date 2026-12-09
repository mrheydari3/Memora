/**
 * NativeInteraction — the web's small print, turned off.
 *
 * A page in a browser behaves like a document: text drags into a selection on a
 * stray touch, a long press on an image opens a callout, and a right click
 * offers the browser's own menu over the app's surface. A phone app does none
 * of those, and on a PWA the difference is the first thing a person feels.
 *
 * This mounts once, on web only, and adds:
 *
 *   - no text selection anywhere in the shell,
 *   - no iOS touch callout and no image or element drag,
 *   - no native context menu on the app's own content.
 *
 * What it deliberately leaves alone:
 *
 *   - `input`, `textarea`, `select` and editable nodes keep selection, the
 *     caret, the paste menu and every editor shortcut. Blocking those would
 *     break typing, which is the one place a browser menu belongs.
 *   - Scrolling, keyboard navigation and focus order are untouched: this file
 *     adds no key handler and no tab stop.
 *   - A component that already handled the right click (the app's own context
 *     menu) is respected: a prevented event is left as it is.
 *
 * The rules live in one injected stylesheet rather than a style prop on each
 * screen, because the exceptions (an editable field, an image) are selectors,
 * not React state, and because a native `user-select` inheritance would reach
 * the caret in a text field.
 */
import { useEffect } from 'react';
import { Platform } from 'react-native';

const STYLESHEET_ID = 'memora-native-interaction';

/**
 * `-webkit-touch-callout` is the iOS long-press callout; `-webkit-user-drag`
 * stops an element being dragged out of the page. Both prefixes are written
 * before the standard property so an engine that understands both uses the
 * standard one.
 */
const RULES = `
html {
  -webkit-touch-callout: none;
}

body {
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}

input,
textarea,
select,
[contenteditable]:not([contenteditable='false']) {
  -webkit-user-select: text;
  user-select: text;
  -webkit-touch-callout: default;
}

img,
svg,
canvas {
  -webkit-user-drag: none;
}
`;

/** The nearest editable node, or null when the target is ordinary content. */
function editableHost(node: EventTarget | null): Element | null {
  const element = node as Element | null;
  if (!element || typeof element.closest !== 'function') return null;
  return element.closest(
    "input, textarea, select, [contenteditable]:not([contenteditable='false'])"
  );
}

export function NativeInteraction() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;

    if (!document.getElementById(STYLESHEET_ID)) {
      const sheet = document.createElement('style');
      sheet.id = STYLESHEET_ID;
      sheet.textContent = RULES;
      document.head.appendChild(sheet);
    }

    const onContextMenu = (event: Event) => {
      // The app's own menu already claimed this right click.
      if (event.defaultPrevented) return;
      // A field's paste menu is the browser feature people actually use.
      if (editableHost(event.target)) return;
      event.preventDefault();
    };

    const onDragStart = (event: Event) => {
      if (event.defaultPrevented) return;
      if (editableHost(event.target)) return;
      event.preventDefault();
    };

    // Safari can still start a selection from a non-text node even when the
    // canvas says it may not; the event is the last word.
    const onSelectStart = (event: Event) => {
      if (event.defaultPrevented) return;
      if (editableHost(event.target)) return;
      event.preventDefault();
    };

    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('dragstart', onDragStart);
    document.addEventListener('selectstart', onSelectStart);

    return () => {
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('dragstart', onDragStart);
      document.removeEventListener('selectstart', onSelectStart);
      document.getElementById(STYLESHEET_ID)?.remove();
    };
  }, []);

  return null;
}
