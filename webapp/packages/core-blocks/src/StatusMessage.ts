/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement, Fragment } from 'react';

import { ENotificationType } from '@cloudbeaver/core-events';

import { IconOrImage } from './IconOrImage.js';
import { Link } from './Link.js';
import { useTranslate } from './localization/useTranslate.js';
import { s } from './s.js';
import style from './StatusMessage.module.css';
import { useErrorDetails } from './useErrorDetails.js';
import { useS } from './useS.js';

interface Props {
  message?: string | string[] | null;
  type?: ENotificationType | null;
  exception?: Error | null;
  className?: string;
  multipleRows?: boolean;
  onShowDetails?: () => Promise<void> | void;
}

export const StatusMessage = observer<Props>(function StatusMessage({
  type,
  multipleRows = false,
  message,
  exception = null,
  className,
  onShowDetails,
}) {
  const styles = useS(style);
  const translate = useTranslate();
  const errorDetails = useErrorDetails(exception);
  const isError = type === ENotificationType.Error || exception !== null;

  function translateMessage(message: string | string[] | null | undefined) {
    if (Array.isArray(message)) {
      message = message.map(m => translate(m)).join(', ');
    } else if (message !== null) {
      message = translate(message);
    }

    return message;
  }

  message = translateMessage(message) || translateMessage(errorDetails.message);

  let icon = '/icons/preload/info_icon.svg';

  if (isError) {
    icon = '/icons/preload/error_icon.svg';
  } else if (type === ENotificationType.Success) {
    icon = '/icons/preload/success_icon.svg';
  }

  if (errorDetails.hasDetails && !onShowDetails) {
    onShowDetails = errorDetails.open;
  }

  return createElement(
    'div',
    { className: s(styles, { statusMessage: true, statusMessageExtended: !multipleRows }, className) },
    message &&
      createElement(
        Fragment,
        null,
        createElement(IconOrImage, { className: s(styles, { iconOrImage: true }), icon }),
        createElement(
          'div',
          { className: s(styles, { message: !multipleRows }), title: message },
          onShowDetails ? createElement(Link, { className: s(styles, { link: !multipleRows }), onClick: onShowDetails }, message) : message,
        ),
      ),
  );
});
