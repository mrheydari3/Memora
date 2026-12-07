/**
 * The native switch layer — the only thing on iOS web that reaches the Taptic
 * Engine.
 *
 * A `<label>` filled with a real `<input type="checkbox" switch>` is laid over a
 * button's own box. A finger that lands anywhere on the button toggles the
 * switch, because the label is bound to it; WebKit animates the system switch
 * and plays its tick. Two of the three device-confirmed methods live here at
 * once: a touch that lands on the switch itself is the direct-touch overlay, and
 * a touch that lands on the label is the trusted-label activation. Both end in
 * the same system control toggling.
 *
 * What this is *not*: it does not click anything, does not synthesise a touch,
 * keeps no hidden global switch, runs no vibration loop, loads no library and
 * plays no audio. The browser's own control does the work; this file only places
 * it, invisibly, over a button that keeps its role, its name, its focus and its
 * animation.
 *
 * The elements are created with `document.createElement` instead of JSX on
 * purpose: React Native Web renders its own host components, and a `<label>` /
 * `<input>` pair is a plain DOM island with an attribute (`switch`) that React
 * does not model. Each island is created once, is never re-rendered, and is
 * removed on unmount.
 *
 * Accessibility: the island is `aria-hidden` and its input is removed from the
 * tab order, so it adds no role, no name and no second tab stop. The button
 * underneath keeps its accessible name, and a screen-reader activation still
 * fires that button's action, because the overlay carries no semantics at all.
 */
import { useEffect, useId, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

/**
 * Deliberately not `0`. A control at 1% opacity is still composited and still
 * hit-tested by WebKit, where a fully transparent native control is the kind of
 * thing a rendering path is free to skip.
 */
const INVISIBLE = '0.01';

function setSwitchAttributes(input: HTMLInputElement) {
  input.type = 'checkbox';
  /*
   * A presentation detail, not a control: `role=none` plus `aria-hidden` plus
   * `tabindex=-1` keeps the decoy out of the accessibility tree and out of the
   * tab order, so assistive tech never meets a checkbox this app never meant to
   * expose. A button that contains a widget is otherwise an axe
   * `nested-interactive` finding on every press target in the app, and a
   * developer out of the DOM as a plain unlabelled checkbox.
   */
  input.setAttribute('role', 'none');
  // The attribute that makes WebKit draw (and tick) a real system switch
  // instead of a checkbox. Unknown to older WebKit, which falls back to a
  // plain checkbox: the action still fires, it is simply silent.
  input.setAttribute('switch', '');
  input.style.margin = '0';
  input.style.padding = '0';
  input.style.border = '0';
  input.style.background = 'transparent';
  input.style.touchAction = 'manipulation';
}

function buildOverlay(id: string): HTMLLabelElement {
  const label = document.createElement('label');
  label.htmlFor = id;
  label.setAttribute('aria-hidden', 'true');
  label.setAttribute('data-memora-haptic', 'label');
  label.style.position = 'absolute';
  label.style.inset = '0';
  label.style.display = 'block';
  label.style.margin = '0';
  label.style.padding = '0';
  label.style.background = 'transparent';
  label.style.cursor = 'inherit';
  label.style.touchAction = 'manipulation';
  label.style.overflow = 'hidden';

  const input = document.createElement('input');
  setSwitchAttributes(input);
  input.id = id;
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  input.setAttribute('data-memora-haptic', 'switch');
  input.style.position = 'absolute';
  input.style.inset = '0';
  input.style.width = '100%';
  input.style.height = '100%';
  input.style.opacity = INVISIBLE;
  input.style.pointerEvents = 'auto';

  label.appendChild(input);
  return label;
}

/**
 * The invisible switch under a button. Renders nothing on native, where the
 * Taptic Engine is reached through `expo-haptics` instead.
 */
export function NativeSwitchOverlay({ testID = 'haptic-switch-overlay' }: { testID?: string }) {
  const host = useRef<React.ComponentRef<typeof View> | null>(null);
  const generated = useId();
  const inputId = `memora-haptic-${generated.replace(/:/g, '')}`;

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const node = host.current as HTMLElement | null;
    if (!node || typeof node.appendChild !== 'function') return;

    const label = buildOverlay(inputId);
    node.appendChild(label);
    return () => label.remove();
  }, [inputId]);

  if (Platform.OS !== 'web') return null;

  return (
    <View
      ref={host}
      testID={testID}
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
      // Decoration for assistive tech: the button owns the name and the role.
      aria-hidden
    />
  );
}

type ProbeProps = {
  testID: string;
  /** A visible native switch plus a separate trusted label, when asked. */
  withLabel?: boolean;
  /** The label's visible text. */
  labelText?: string;
  /** Ink for the label text, from the caller's tokens. */
  labelColour?: string;
};

/**
 * The lab's visible reference: the same system control, in the open.
 *
 * The lab has to show what the technique rests on — the bare switch and the
 * trusted label that drives it — so the phone can be pointed at each of the
 * three device-confirmed methods separately. Nothing here is production UI.
 */
export function VisibleNativeSwitch({
  testID,
  withLabel = false,
  labelText = 'Tap this label',
  labelColour = 'inherit',
}: ProbeProps) {
  const host = useRef<React.ComponentRef<typeof View> | null>(null);
  const generated = useId();
  const inputId = `memora-probe-${generated.replace(/:/g, '')}`;

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const node = host.current as HTMLElement | null;
    if (!node || typeof node.appendChild !== 'function') return;

    const input = document.createElement('input');
    setSwitchAttributes(input);
    input.id = inputId;
    input.setAttribute('data-memora-haptic', 'visible-switch');
    // The one place the switch is a control a person is meant to read: the lab's
    // reference, so it carries a name of its own.
    input.removeAttribute('aria-hidden');
    input.removeAttribute('role');
    input.setAttribute('aria-label', 'Native switch reference');
    input.style.position = 'relative';
    input.style.width = '51px';
    input.style.height = '31px';
    node.appendChild(input);

    let label: HTMLLabelElement | null = null;
    if (withLabel) {
      label = document.createElement('label');
      label.htmlFor = inputId;
      label.setAttribute('data-memora-haptic', 'trusted-label');
      label.textContent = labelText;
      label.style.display = 'block';
      label.style.padding = '10px 14px';
      label.style.borderRadius = '10px';
      label.style.cursor = 'pointer';
      label.style.color = labelColour;
      label.style.touchAction = 'manipulation';
      node.appendChild(label);
    }

    return () => {
      input.remove();
      label?.remove();
    };
  }, [inputId, withLabel, labelText, labelColour]);

  if (Platform.OS !== 'web') return null;

  return <View ref={host} testID={testID} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }} />;
}
