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
import style from './SnackbarFooter.module.css';

interface Props {
  timestamp: number;
  className?: string;
}

export const SnackbarFooter: React.FC<React.PropsWithChildren<Props>> = function SnackbarFooter({ timestamp, className, children }) {
  const styles = useS(style);
  const timeStringFromTimestamp = new Date(timestamp).toLocaleTimeString();

  return createElement(
    'div',
    { className: s(styles, { notificationFooter: true }, className) },
    createElement('span', { className: styles['footerTime'] }, timeStringFromTimestamp),
    createElement('div', { className: styles['actions'] }, children),
  );
};
