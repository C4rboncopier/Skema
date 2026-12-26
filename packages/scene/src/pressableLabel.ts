const SHIELD_KEYS: Readonly<Record<string, string>> = {
  SELECT: 'Select',
  LEFT: 'Left',
  UP: 'Up',
  DOWN: 'Down',
  RIGHT: 'Right',
  RST: 'Reset (restarts the board)',
}

/** What the label says while the pointer is on a button: the key's name, or the part's own name. */
export function pressableLabel(
  controlPartId: string,
  partName: string,
  key: string | null,
): string {
  if (key === null) return `Press ${partName}. Shift+click holds it down`
  if (controlPartId === 'shield_lcd_keypad') return SHIELD_KEYS[key] ?? key
  return `Key ${key}`
}
