/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement, useSyncExternalStore, type ReactElement } from 'react';

import type { CommonDialogService } from '@cloudbeaver/core-dialogs';

import { Loader } from '../Loader/Loader.js';
import { s } from '../s.js';
import { useObjectRef } from '../useObjectRef.js';
import { useSWithTheme } from '../useS.js';
import style from './DialogsPortal.module.css';
import { NestedDialog } from './NestedDialog.js';

export interface IBoundDialogsPortalProps {
  readonly theme: Parameters<typeof useSWithTheme>[0];
  readonly dialogs: Pick<CommonDialogService, 'getSnapshot' | 'subscribe' | 'rejectDialog' | 'resolveDialog'>;
}

export function BoundDialogsPortal({ theme, dialogs }: IBoundDialogsPortalProps): ReactElement | null {
  const styles = useSWithTheme(theme, style);
  const stack = useSyncExternalStore(dialogs.subscribe, dialogs.getSnapshot);
  const activeDialog = stack.at(-1);
  const state = useObjectRef(
    () => ({
      reject(result?: any) {
        if (this.dialog) {
          this.dialogs.rejectDialog(this.dialog.promise, result);
        }
      },
      resolve(result: any) {
        if (this.dialog) {
          this.dialogs.resolveDialog(this.dialog.promise, result);
        }
      },
    }),
    { dialog: activeDialog, dialogs },
    ['reject', 'resolve'],
  );

  if (!activeDialog) {
    return null;
  }

  return createElement(
    'div',
    { className: s(styles, { backdrop: true }) },
    createElement(
      Loader,
      { className: s(styles, { loader: true }), suspense: true },
      createElement(
        'div',
        { className: s(styles, { innerBox: true }) },
        stack.map((dialog, i, arr) =>
          createElement(NestedDialog, {
            key: dialog.id,
            theme,
            visible: i === arr.length - 1,
            dialog,
            resolveDialog: state.resolve,
            rejectDialog: state.reject,
          }),
        ),
      ),
    ),
  );
}
