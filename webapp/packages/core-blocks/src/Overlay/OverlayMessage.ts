/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement } from 'react';

import { s } from '../s.js';
import { useS } from '../useS.js';
import style from './OverlayMessage.module.css';

interface Props {
  className?: string;
}

export const OverlayMessage = observer<React.PropsWithChildren<Props>>(function OverlayMessage({ className, children }) {
  const styles = useS(style);

  return createElement(
    'div',
    { className: s(styles, { message: true }, className) },
    createElement('div', { className: s(styles, { messageBox: true }) }, children),
  );
});
