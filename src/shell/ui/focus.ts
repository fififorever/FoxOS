type TabEvent = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'preventDefault'>

/** Wrap Tab at either end of a dialog or navigation panel. */
export function trapFocus(event: TabEvent, panel: HTMLElement | null): void {
  if (event.key !== 'Tab' || !panel) return
  const elements = Array.from(
    panel.querySelectorAll<HTMLElement>(
      'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]',
    ),
  ).filter((element) => element.offsetParent !== null)
  const first = elements[0]
  const last = elements.at(-1)
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last?.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first?.focus()
  }
}
