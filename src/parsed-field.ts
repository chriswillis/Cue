/**
 * The parsed deck, kept in editor state so it's always in sync with the text.
 * In its own file because both editor.ts (line colors) and complete.ts
 * (suggestions that depend on the slide at the cursor) read it, and editor.ts
 * imports complete.ts.
 */
import { StateField } from '@codemirror/state';
import { parse, type ParsedDoc } from './parser';

export const parsedField = StateField.define<ParsedDoc>({
  create: (state) => parse(state.doc.toString()),
  update: (value, tr) => (tr.docChanged ? parse(tr.state.doc.toString()) : value),
});
