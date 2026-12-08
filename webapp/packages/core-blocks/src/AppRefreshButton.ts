/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement, use } from 'react';

import { AppContext } from '@cloudbeaver/core-di';
import { clsx } from '@dbeaver/ui-kit';

import style from './AppRefreshButton.module.css';

interface IProps {
  className?: string;
}

export const AppRefreshButton: React.FC<IProps> = function AppRefreshButton({ className }) {
  const app = use(AppContext);

  if (!app) {
    return null;
  }

  function refresh() {
    app?.restart();
  }

  return createElement('button', { className: clsx(style['button'], className), onClick: refresh }, 'Refresh');
};
