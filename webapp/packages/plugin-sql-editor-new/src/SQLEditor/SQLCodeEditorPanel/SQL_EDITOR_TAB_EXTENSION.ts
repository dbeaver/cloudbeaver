/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { indentMore } from '@codemirror/commands';

import { keymap } from '@cloudbeaver/plugin-codemirror6';

export const SQL_EDITOR_TAB_EXTENSION = keymap.of([
  {
    key: 'Tab',
    run(view) {
      const { state } = view;

      if (state.readOnly) {
        return false;
      }

      // Like Desktop, indent only if the selection covers a whole line or crosses a line break.
      const indentLines = state.selection.ranges.some(range => {
        if (range.empty) {
          return false;
        }

        const line = state.doc.lineAt(range.from);

        return range.to > line.to || (range.from === line.from && range.to === line.to);
      });

      if (indentLines) {
        return indentMore(view);
      }

      view.dispatch(state.replaceSelection('\t'), { scrollIntoView: true, userEvent: 'input' });

      return true;
    },
  },
]);
