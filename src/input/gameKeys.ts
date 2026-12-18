// The only way to listen for game keys. While someone types in a text field, the keys are theirs.

/** Whether an event goes to something that takes text. */
function isTextField(target: EventTarget | null): boolean {
  const { tagName, isContentEditable } = (target ?? {}) as Partial<HTMLElement>;
  return tagName === 'INPUT' || tagName === 'TEXTAREA' || isContentEditable === true;
}

/** Calls back for keys that go down, except in text fields and with Ctrl or Cmd. */
export function onGameKey(act: (e: KeyboardEvent) => void): void {
  window.addEventListener('keydown', (e) => {
    if (!e.ctrlKey && !e.metaKey && !isTextField(e.target)) act(e);
  });
}
