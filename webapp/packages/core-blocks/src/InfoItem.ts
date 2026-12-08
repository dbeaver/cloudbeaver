/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement } from 'react';

import type { TLocalizationToken } from '@cloudbeaver/core-localization';

import { IconOrImage } from './IconOrImage.js';
import style from './InfoItem.module.css';
import { useTranslate } from './localization/useTranslate.js';
import { s } from './s.js';
import { useS } from './useS.js';

export interface IInfoItem {
  info: TLocalizationToken;
  icon?: string;
  compact?: boolean;
}

interface Props extends IInfoItem {
  className?: string;
}

export const InfoItem = observer<Props>(function InfoItem({ info, compact, icon = '/icons/preload/info_icon.svg', className }) {
  const styles = useS(style);

  const translate = useTranslate();

  return createElement(
    'div',
    { className: s(styles, { infoItem: true }, className) },
    createElement(IconOrImage, { className: s(styles, { iconOrImage: true, compact }), icon }),
    translate(info),
  );
});
