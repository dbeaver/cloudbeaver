/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

import { s } from '../s.js';
import { useS } from '../useS.js';
import style from './OverlayHeaderTitle.module.css';

interface Props {
  className?: string;
}

export const OverlayHeaderTitle: React.FC<React.PropsWithChildren<Props>> = function OverlayHeaderTitle({ className, children }) {
  const styles = useS(style);

  return createElement(
    'div',
    { className: s(styles, { headerTitle: true }, className) },
    createElement('h3', { className: s(styles, { headerTitleContent: true }) }, children),
  );
};
