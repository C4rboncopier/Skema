import type { editor } from 'monaco-editor'

/** Code colours: the signal text colours of DESIGN.md on the panel background. */
function theme(
  base: 'vs' | 'vs-dark',
  c: Record<
    'panel' | 'raised' | 'text' | 'mute' | 'keyword' | 'type' | 'number' | 'string' | 'selection',
    string
  >,
): editor.IStandaloneThemeData {
  const rule = (hex: string) => hex.slice(1)
  return {
    base,
    inherit: true,
    rules: [
      { token: 'comment', foreground: rule(c.mute) },
      { token: 'keyword', foreground: rule(c.keyword) },
      { token: 'type', foreground: rule(c.type) },
      { token: 'number', foreground: rule(c.number) },
      { token: 'string', foreground: rule(c.string) },
    ],
    colors: {
      'editor.background': c.panel,
      'editor.foreground': c.text,
      'editor.lineHighlightBackground': c.raised,
      'editorLineNumber.foreground': c.mute,
      'editorLineNumber.activeForeground': c.text,
      'editorCursor.foreground': c.text,
      'editor.selectionBackground': c.selection,
      'editorGutter.background': c.panel,
    },
  }
}

export const CODE_THEMES = {
  'skema-light': theme('vs', {
    panel: '#ffffff',
    raised: '#eceef4',
    text: '#171a26',
    mute: '#5a6075',
    keyword: '#6d2fd6',
    type: '#1259c7',
    number: '#8f4a00',
    string: '#007272',
    selection: '#cfe0fb',
  }),
  'skema-dark': theme('vs-dark', {
    panel: '#1c1f2b',
    raised: '#292d3c',
    text: '#f1f2f7',
    mute: '#a4aabd',
    keyword: '#b7a1ff',
    type: '#8dbdff',
    number: '#ffb02e',
    string: '#22c7bd',
    selection: '#2c4a78',
  }),
}
