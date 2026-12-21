/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { type ReactNode, useLayoutEffect, useRef, useSyncExternalStore } from 'react';

import { Loader, s, useSessionPermissionPreload, useSWithTheme } from '@cloudbeaver/core-blocks';
import type { ClientActivityService } from '@cloudbeaver/core-client-activity';
import { useProjectDirectory } from '@cloudbeaver/core-projects';
import type { ScreenService } from '@cloudbeaver/core-routing';
import type { ThemeService } from '@cloudbeaver/core-theming';
import { DNDProvider } from '@cloudbeaver/core-ui';
import { type IProductVersion, useAppVersion } from '@cloudbeaver/core-version';

import style from './Body.module.css';
import { useAppHeight } from './useAppHeight.js';
import { useClientActivity } from './useClientActivity.js';
import icons from '@dbeaver/ui-kit/assets/icons/preload/icons.svg?raw';

export interface IBodyBindings {
  readonly theme: Pick<ThemeService, 'getThemeSnapshot' | 'subscribeTheme' | 'mapStyles'>;
  readonly screens: Pick<ScreenService, 'routerService' | 'getScreenByRoute'>;
  readonly clientActivity: Pick<ClientActivityService, 'updateActivity'>;
}

interface IBodyProps<T extends IBodyBindings> {
  readonly bindings: T;
  readonly dialogsSlot: ReactNode;
  readonly notificationsSlot: ReactNode;
}

export function createBody<T extends IBodyBindings>(useVersion: (bindings: T) => IProductVersion): React.FC<IBodyProps<T>> {
  return observer(function Body({ bindings, dialogsSlot, notificationsSlot }: IBodyProps<T>) {
    const { theme, screens, clientActivity } = bindings;
    const styles = useSWithTheme(theme, style);
    const appearance = useSyncExternalStore(theme.subscribeTheme, theme.getThemeSnapshot, theme.getThemeSnapshot);
    const ref = useRef<HTMLDivElement>(null);
    useSessionPermissionPreload();
    const { routerService } = screens;
    const route = useSyncExternalStore(routerService.subscribeRoute, routerService.getRouteSnapshot);
    const Screen = route && screens.getScreenByRoute(route.name)?.component;
    const { backendVersion } = useVersion(bindings);

    // TODO: must be loaded in place where it is used
    useProjectDirectory({ silent: true });

    // sync classes from theme with body for popup components and etc
    useLayoutEffect(() => {
      if (ref.current) {
        document.body.className = ref.current.className;
      }

      document.documentElement.dataset['backendVersion'] = backendVersion;
    });

    useAppHeight();
    useClientActivity(clientActivity);

    return (
      <DNDProvider>
        <Loader className={s(styles, { loader: true })} suspense>
          <div
            ref={ref}
            className={s(
              styles,
              { bodyContent: true },
              `theme-${appearance?.class || ''}`,
              'theme-typography--body2',
              'theme-background-surface',
              'theme-text-on-surface',
            )}
          >
            <Loader className={s(styles, { loader: true })} suspense>
              {Screen && <Screen {...route.params} />}
            </Loader>
            <Loader suspense overlay>
              {dialogsSlot}
            </Loader>
            <Loader suspense overlay>
              {notificationsSlot}
            </Loader>
            <div style={{ display: 'none' }} dangerouslySetInnerHTML={{ __html: icons }} />
          </div>
        </Loader>
      </DNDProvider>
    );
  });
}

export const Body = createBody(() => useAppVersion());
