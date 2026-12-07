/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { ReactElement } from 'react';

import type { IUserDataBinding } from '@cloudbeaver/core-blocks';

import { LegacyShellTheme, type IShellThemeProps } from './LegacyShellTheme.js';
import { type ShellThemeReader, useMatchingShellThemeBinding } from './ShellThemeContext.js';

interface IShellBindingProps extends IShellThemeProps {
  renderWithSplitPreferences: (theme: ShellThemeReader, preferences: IUserDataBinding) => ReactElement;
}

export function ShellTheme({ render, renderWithSplitPreferences }: IShellBindingProps): ReactElement {
  const binding = useMatchingShellThemeBinding();

  if (binding) {
    return binding.splitPreferences ? renderWithSplitPreferences(binding.theme, binding.splitPreferences) : render(binding.theme);
  }

  return <LegacyShellTheme render={render} />;
}
