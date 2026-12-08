/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

import { s } from '../../s.js';
import { useS } from '../../useS.js';
import style from './SnackbarBody.module.css';

interface Props {
  title: string;
  className?: string;
}

export const SnackbarBody: React.FC<React.PropsWithChildren<Props>> = function SnackbarBody({ title, className, children }) {
  const styles = useS(style);
  return createElement(
    'div',
    { className: s(styles, { notificationBody: true }, className) },
    createElement(
      'div',
      { className: styles['bodyTextBlock'] },
      createElement('h2', { title, className: styles['textBlockTitle'] }, title),
      createElement('div', { className: styles['message'] }, children),
    ),
  );
};
