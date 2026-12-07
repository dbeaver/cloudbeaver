/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type ReactElement, useMemo } from 'react';

import { BoundDialogsPortal, type IBoundDialogsPortalProps, type IUserDataBinding } from '@cloudbeaver/core-blocks';
import { type IServiceProvider, useCurrentServiceProvider } from '@cloudbeaver/core-di';
import { BoundNotifications, type IBoundNotificationsProps } from '@cloudbeaver/core-notifications';
import { VersionService } from '@cloudbeaver/core-version';
import { type IMenuBinding, MenuService } from '@cloudbeaver/core-view';

import { type ShellAuthenticationReader, type ShellExceptionReporter, ShellThemeContext } from './AppScreen/ShellThemeContext.js';
import { Body, createBody, type IBodyBindings } from './Body.js';

type BodyBindings = IBodyBindings & {
  readonly dialogs: IBoundDialogsPortalProps['dialogs'] & IBoundNotificationsProps['dialogs'];
  readonly notifications: IBoundNotificationsProps['notifications'] & Partial<ShellExceptionReporter>;
  readonly authentication?: ShellAuthenticationReader;
  readonly menuExpiry?: IMenuBinding['loaderExpiry'];
};

const VersionBoundBody = createBody((bindings: IBodyBindings & { readonly version: Pick<VersionService, 'getProductVersion'> }) =>
  bindings.version.getProductVersion(),
);

export interface IBoundBodyProps {
  readonly bind: () => BodyBindings | null;
  readonly themeProvider?: IServiceProvider;
  readonly splitPreferences?: IUserDataBinding;
}

export function BoundBody({ bind, themeProvider, splitPreferences }: IBoundBodyProps): ReactElement | null {
  const bindings = bind();
  const currentProvider = useCurrentServiceProvider();
  const shellProvider = bindings && themeProvider === currentProvider ? themeProvider : undefined;
  const version = useMemo(() => shellProvider?.getService(VersionService), [shellProvider]);
  const menuProvider = bindings?.authentication ? shellProvider : undefined;
  const menuExpiry = bindings?.menuExpiry;
  const menu = useMemo<IMenuBinding | undefined>(
    () => menuProvider && { provider: menuProvider, reader: menuProvider.getService(MenuService), loaderExpiry: menuExpiry },
    [menuProvider, menuExpiry],
  );

  if (!bindings) {
    return null;
  }

  const { dialogs, notifications, authentication, ...body } = bindings;

  const dialogsSlot = <BoundDialogsPortal dialogs={dialogs} theme={body.theme} />;
  const notificationsSlot = <BoundNotifications notifications={notifications} theme={body.theme} dialogs={dialogs} />;
  const content = version ? (
    <VersionBoundBody bindings={{ ...body, version }} dialogsSlot={dialogsSlot} notificationsSlot={notificationsSlot} />
  ) : (
    <Body bindings={body} dialogsSlot={dialogsSlot} notificationsSlot={notificationsSlot} />
  );

  return themeProvider ? (
    <ShellThemeContext
      value={{ provider: themeProvider, theme: body.theme, splitPreferences, authentication, menu, notifications, dialogOpener: dialogs }}
    >
      {content}
    </ShellThemeContext>
  ) : (
    content
  );
}
