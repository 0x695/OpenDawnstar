// Keyboard and touch input shared by the two dungeon views. Presses become
// requests for the next tick (see sim/step.js). Keys do not auto-repeat.

// Keys that mean the same in both views.
export function actionKeys({ request, onOptions }) {
  const act = () => request({ act: true });
  const attack = () => request({ attack: true });
  const interact = () => request({ interact: true });
  const cast = () => request({ cast: true });
  const cycle = () => request({ cycle: true });
  const camp = () => request({ camp: true });
  const options = () => onOptions && onOptions();
  return {
    ' ': act, enter: act,
    1: attack, 9: interact,
    3: cast, f: cast,
    5: cycle, r: cycle,
    7: options, o: options, escape: options,
    0: camp, c: camp,
  };
}

// keys: { lower-case key: handler }; buttons: { element id: handler }. Buttons
// that are not on the page are skipped.
// Returns the function that stops listening to the keyboard.
export function bindControls(container, keys, buttons) {
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const handler = keys[String(e.key).toLowerCase()];
    if (!handler) return;
    e.preventDefault();
    if (!e.repeat) handler();
  };
  window.addEventListener('keydown', onKey);
  for (const [id, handler] of Object.entries(buttons)) {
    const el = container.querySelector('#' + id);
    if (el) el.addEventListener('click', handler);
  }
  return () => window.removeEventListener('keydown', onKey);
}
