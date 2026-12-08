/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement } from 'react';

import { DialogBody } from '@dbeaver/ui-kit';
import { s } from '../../s.js';
import { useS } from '../../useS.js';
import styles from './CommonDialogBody.module.css';

interface Props {
  noBodyPadding?: boolean;
  noOverflow?: boolean;
  className?: string;
  children?: React.ReactNode;
}

export const CommonDialogBody = observer<Props>(function CommonDialogBody({ noBodyPadding, noOverflow, className, children }) {
  const computedStyles = useS(styles);

  return createElement(
    DialogBody,
    { className: s(computedStyles, { body: true, noBodyPadding, noOverflow }, className) },
    createElement(
      'div',
      { className: s(computedStyles, { dialogBodyOverflowBox: true }) },
      createElement('div', { className: s(computedStyles, { dialogBodyContent: true }) }, children),
      !noOverflow && createElement('div', { className: s(computedStyles, { dialogBodyOverflow: true }) }),
    ),
  );
});
