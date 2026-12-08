/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { createElement, type ReactNode } from 'react';

import { IconOrImage } from '../IconOrImage.js';
import { DisclosureProvider, type DisclosureProviderProps, Disclosure, DisclosureContent, clsx } from '@dbeaver/ui-kit';
import './Expandable.css';

interface Props {
  label: string | ReactNode;
  children: ReactNode;
  defaultExpanded?: boolean;
  disabled?: boolean;
  className?: string;
}

export const Expandable = observer(function Expandable({ label, defaultExpanded, disabled, children, className }: Props) {
  return createElement(
    'div',
    null,
    createElement<DisclosureProviderProps>(
      DisclosureProvider,
      { defaultOpen: defaultExpanded },
      createElement(
        Disclosure,
        { disabled },
        createElement(IconOrImage, { className: 'disclosure-icon', icon: 'arrow' }),
        typeof label === 'string' ? createElement('h2', { className: 'theme-typography--body2 disclosure-label' }, label) : label,
      ),
      createElement(DisclosureContent, null, createElement('div', { className: clsx('disclosure-content-inner', className) }, children)),
    ),
  );
});
