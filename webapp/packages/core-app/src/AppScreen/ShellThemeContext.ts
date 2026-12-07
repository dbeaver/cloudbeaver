/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type ContextType, createContext, useContext } from 'react';

import type { IUserDataBinding, useSWithTheme } from '@cloudbeaver/core-blocks';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';
import type { IBoundNotificationsProps } from '@cloudbeaver/core-notifications';
import type { IMenuBinding, MenuReader } from '@cloudbeaver/core-view';

export type ShellThemeReader = Parameters<typeof useSWithTheme>[0];
export type ShellAuthenticationReader = { readonly authenticated: boolean };
export type ShellExceptionReporter = { logException(exception: Error | null | undefined, title?: string): void };

export const ShellThemeContext = createContext<{
  readonly provider: IServiceProvider;
  readonly theme: NonNullable<ShellThemeReader>;
  readonly splitPreferences?: IUserDataBinding;
  readonly authentication?: ShellAuthenticationReader;
  readonly menu?: IMenuBinding;
  readonly notifications?: Partial<ShellExceptionReporter>;
  readonly dialogOpener: IBoundNotificationsProps['dialogs'];
} | null>(null);

export function useMatchingShellThemeBinding(): ContextType<typeof ShellThemeContext> {
  const binding = useContext(ShellThemeContext);
  const provider = useCurrentServiceProvider();

  return binding && binding.provider === provider ? binding : null;
}

export function useBoundShellTheme(): ShellThemeReader {
  return useMatchingShellThemeBinding()?.theme;
}

export function useBoundShellSplitPreferences(): IUserDataBinding | undefined {
  return useMatchingShellThemeBinding()?.splitPreferences;
}

export function useBoundShellAuthentication(): ShellAuthenticationReader | undefined {
  return useMatchingShellThemeBinding()?.authentication;
}

function canReportException(notifications: Partial<ShellExceptionReporter> | undefined): notifications is ShellExceptionReporter {
  return typeof notifications?.logException === 'function';
}

export function useBoundShellExceptionReporter(): ShellExceptionReporter | undefined {
  const notifications = useMatchingShellThemeBinding()?.notifications;

  return canReportException(notifications) ? notifications : undefined;
}

export function useBoundShellDialogOpener(): IBoundNotificationsProps['dialogs'] | undefined {
  return useMatchingShellThemeBinding()?.dialogOpener;
}

export function useBoundShellMenu(): MenuReader | undefined {
  return useBoundShellMenuBinding()?.reader;
}

export function useBoundShellMenuBinding(): IMenuBinding | undefined {
  return useMatchingShellThemeBinding()?.menu;
}
