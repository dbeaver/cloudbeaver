/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement } from 'react';

import { DialogHeader, IconButton } from '@dbeaver/ui-kit';
import { Icon } from '../../Icon.js';
import { IconOrImage } from '../../IconOrImage.js';
import { useTranslate } from '../../localization/useTranslate.js';
import { s } from '../../s.js';
import { useS } from '../../useS.js';
import styles from './CommonDialogHeader.module.css';

interface Props {
  title?: string;
  subTitle?: string | React.ReactNode;
  tooltip?: string;
  icon?: string;
  viewBox?: string;
  bigIcon?: boolean;
  onReject?: () => void;
  className?: string;
}

export const CommonDialogHeader = observer<Props>(function CommonDialogHeader({
  title,
  subTitle,
  tooltip,
  icon,
  viewBox,
  bigIcon,
  className,
  onReject,
}) {
  const translate = useTranslate();
  const computedStyles = useS(styles);

  return createElement(
    DialogHeader,
    { title: translate(tooltip ?? title), className: s(computedStyles, { header: true }, className) },
    createElement(
      'div',
      { className: s(computedStyles, { iconContainer: true }), 'aria-hidden': 'true' },
      icon && createElement(IconOrImage, { className: s(computedStyles, { icon: true, bigIcon }), icon, viewBox }),
    ),
    createElement(
      'div',
      { className: s(computedStyles, { headerTitleContainer: true }) },
      createElement('h3', { className: s(computedStyles, { headerTitle: true }) }, translate(title)),
      onReject &&
        createElement(
          IconButton,
          { variant: 'secondary', size: 'small', 'aria-label': 'Close', onClick: onReject },
          createElement(Icon, { name: 'cross', width: 16, height: 16 }),
        ),
    ),
    subTitle &&
      createElement('div', { className: s(computedStyles, { subTitle: true }) }, typeof subTitle === 'string' ? translate(subTitle) : subTitle),
  );
});
