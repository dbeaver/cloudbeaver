/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { s, Translate, useS } from '@cloudbeaver/core-blocks';

import styles from './TabUnsavedMark.module.css';

export interface ITabUnsavedMarkProps {
  saved?: boolean;
  readOnly?: boolean;
}

export const TabUnsavedMark: React.FC<ITabUnsavedMarkProps> = function TabUnsavedMark({ saved, readOnly }) {
  const style = useS(styles);

  if (saved !== false || readOnly) {
    return null;
  }

  return (
    <span className={s(style, { unsavedMark: true })}>
      <span className="tw:sr-only">
        <Translate token="ui_save_reminder" />
      </span>
    </span>
  );
};
