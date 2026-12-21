/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type ReactElement, useMemo } from 'react';

import { BoundDialogsPortal, type IBoundDialogsPortalProps } from '@cloudbeaver/core-blocks';
import { useEffectApplicationSessionOwner } from '@cloudbeaver/core-root/Effect/react/useEffectSession.js';
import { BoundNotifications, type IBoundNotificationsProps } from '@cloudbeaver/core-notifications';
import type { VersionService } from '@cloudbeaver/core-version';
import { MenuBindingContext, type IMenuBinding } from '@cloudbeaver/core-view';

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
  readonly application?: NonNullable<ReturnType<typeof useEffectApplicationSessionOwner>>;
  readonly version?: Pick<VersionService, 'getProductVersion'>;
  readonly menuReader?: IMenuBinding['reader'];
}

export function BoundBody({ bind, application, version, menuReader }: IBoundBodyProps): ReactElement | null {
  const bindings = bind();
  const currentApplication = useEffectApplicationSessionOwner();
  const shellOwner = bindings && application === currentApplication ? application : undefined;
  const menuOwner = application ? shellOwner : currentApplication;
  const menuExpiry = bindings?.menuExpiry;
  const menu = useMemo<IMenuBinding | null>(
    () => (menuOwner && menuReader ? { application: menuOwner, reader: menuReader, loaderExpiry: menuExpiry } : null),
    [menuOwner, menuReader, menuExpiry],
  );

  if (!bindings || !menu) {
    return null;
  }

  const { dialogs, notifications, authentication, ...body } = bindings;

  const dialogsSlot = <BoundDialogsPortal dialogs={dialogs} theme={body.theme} />;
  const notificationsSlot = <BoundNotifications notifications={notifications} theme={body.theme} dialogs={dialogs} />;
  const content =
    shellOwner && version ? (
      <VersionBoundBody bindings={{ ...body, version }} dialogsSlot={dialogsSlot} notificationsSlot={notificationsSlot} />
    ) : (
      <Body bindings={body} dialogsSlot={dialogsSlot} notificationsSlot={notificationsSlot} />
    );

  return (
    <MenuBindingContext value={menu}>
      {application ? (
        <ShellThemeContext value={{ application, theme: body.theme, authentication, notifications, dialogOpener: dialogs }}>
          {content}
        </ShellThemeContext>
      ) : (
        content
      )}
    </MenuBindingContext>
  );
}
