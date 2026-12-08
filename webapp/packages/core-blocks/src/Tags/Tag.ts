/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement } from 'react';

import { IconOrImage } from '../IconOrImage.js';
import { s } from '../s.js';
import { useS } from '../useS.js';
import style from './Tags.module.css';

export interface ITag<T extends string | number = string> {
  id: T;
  label: string;
  icon?: string;
}

interface Props<T extends string | number> extends ITag<T> {
  onRemove?: (id: T) => void;
  className?: string;
}

export const Tag = observer(function Tag<T extends string | number>({ id, label, icon, onRemove, className }: Props<T>): React.JSX.Element {
  const styles = useS(style);

  return createElement(
    'li',
    { title: label, className: s(styles, { tagContainer: true }, className) },
    icon &&
      createElement(
        'div',
        { className: s(styles, { tagIcon: true }) },
        createElement(IconOrImage, { icon, className: s(styles, { iconOrImage: true }) }),
      ),
    createElement('div', { className: s(styles, { tagContent: true }) }, label),
    onRemove &&
      createElement(
        'div',
        { className: s(styles, { tagActions: true }) },
        createElement(
          'div',
          { className: s(styles, { tagAction: true }), onClick: () => onRemove(id) },
          createElement(IconOrImage, { className: s(styles, { iconOrImage: true }), icon: 'cross' }),
        ),
      ),
  );
});
