/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable, IServiceProvider } from '@cloudbeaver/core-di';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { ScreenService } from '@cloudbeaver/core-routing';

import { AppScreenService } from './AppScreenService.js';
import { SkipNavService } from './SkipNavService.js';

@injectable(() => [ScreenService, SkipNavService, AppScreenService, IServiceProvider])
export class AppScreenBootstrap extends Bootstrap {
  readonly activation: IExecutor;

  constructor(
    private readonly screenService: ScreenService,
    private readonly skipNavService: SkipNavService,
    private readonly appScreenService: AppScreenService,
    private readonly serviceProvider?: IServiceProvider,
  ) {
    super();
    this.activation = new Executor();
  }

  override register(): void {
    const { placeholder } = this.appScreenService;

    this.screenService.create({
      name: AppScreenService.screenName,
      routes: [{ name: AppScreenService.screenName, path: '/' }],
      component: importLazyComponent(async () => {
        const [{ AppScreen }, renderMain] = await Promise.all([import('./AppScreen.js'), this.bindMainSlot()]);

        return function AppRootScreen() {
          return createElement(AppScreen, { placeholder, mainSlot: renderMain() });
        };
      }),
      root: true,
      onActivate: async () => {
        await this.activation.execute();
      },
    });

    this.skipNavService.registerLinks();
  }

  private async bindMainSlot() {
    const { rightAreaTop: topContainer, rightAreaBottom: bottomContainer } = this.appScreenService;
    const provider = this.serviceProvider;

    if (!provider) {
      const [{ LegacyMain }, { LegacyRightArea }] = await Promise.all([import('./LegacyMain.js'), import('./LegacyRightArea.js')]);

      return () => createElement(LegacyMain, { rightAreaSlot: createElement(LegacyRightArea, { topContainer, bottomContainer }) });
    }

    const [
      { Main },
      { RightArea },
      { LeftBarPanelService, OptionsPanelService, SideBarPanelService },
      { ShellTheme },
      { BoundMain },
      { BoundRightArea },
    ] = await Promise.all([
      import('./Main.js'),
      import('./RightArea.js'),
      import('@cloudbeaver/core-ui'),
      import('./ShellTheme.js'),
      import('./BoundMain.js'),
      import('./BoundRightArea.js'),
    ]);

    const bindSideBars = () => ({
      rightTabs: provider.getService(SideBarPanelService).tabsContainer,
      leftTabs: provider.getService(LeftBarPanelService).tabsContainer,
    });

    const bindOptionsPanel = () => provider.getService(OptionsPanelService);
    const renderRightArea = () =>
      createElement(ShellTheme, {
        render: theme => createElement(RightArea, { theme, topContainer, bottomContainer, bindOptionsPanel }),
        renderWithSplitPreferences: (theme, splitPreferences) =>
          createElement(BoundRightArea, { theme, splitPreferences, topContainer, bottomContainer, bindOptionsPanel }),
      });

    return () =>
      createElement(ShellTheme, {
        render: theme => createElement(Main, { theme, bindSideBars, rightAreaSlot: renderRightArea() }),
        renderWithSplitPreferences: (theme, splitPreferences) =>
          createElement(BoundMain, { theme, splitPreferences, bindSideBars, rightAreaSlot: renderRightArea() }),
      });
  }
}
