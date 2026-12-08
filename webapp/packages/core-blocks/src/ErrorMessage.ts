/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement } from 'react';

import { Button } from './Button.js';
import styles from './ErrorMessage.module.css';
import { IconOrImage } from './IconOrImage.js';
import { useTranslate } from './localization/useTranslate.js';
import { s } from './s.js';
import { useS } from './useS.js';

interface Props {
  hasDetails?: boolean;
  text: string;
  className?: string;
  onShowDetails?: () => Promise<void> | void;
}

export const ErrorMessage = observer<Props>(function ErrorMessage({ text, className, hasDetails, onShowDetails }) {
  const translate = useTranslate();
  const style = useS(styles);

  return createElement(
    'div',
    { role: 'status', tabIndex: 0, 'aria-label': text, className: s(style, { message: true }, className) },
    createElement(IconOrImage, { className: s(style, { errorIcon: true }), icon: '/icons/preload/error_icon_sm.svg' }),
    createElement('div', { className: s(style, { messageBody: true }), title: text }, text),
    createElement(
      'div',
      { className: s(style, { messageActions: true }) },
      hasDetails && createElement(Button, { type: 'button', variant: 'secondary', onClick: onShowDetails }, translate('ui_errors_details')),
    ),
  );
});
