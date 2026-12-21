/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { createElement } from 'react';

import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { SideBarPanelService, LeftBarPanelService, OptionsPanelService } from '@cloudbeaver/core-ui';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { ScreenService } from '@cloudbeaver/core-routing';

import { AppScreenService } from './AppScreenService.js';
import { SkipNavService } from './SkipNavService.js';

@injectable(() => [ScreenService, SkipNavService, AppScreenService, SideBarPanelService, LeftBarPanelService, OptionsPanelService])
export class AppScreenBootstrap extends Bootstrap {
  readonly activation: IExecutor;

  constructor(
    private readonly screenService: ScreenService,
    private readonly skipNavService: SkipNavService,
    private readonly appScreenService: AppScreenService,
    private readonly sideBarPanelService: SideBarPanelService,
    private readonly leftBarPanelService: LeftBarPanelService,
    private readonly optionsPanelService: OptionsPanelService,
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
    const [{ Main }, { RightArea }, { ShellTheme }] = await Promise.all([import('./Main.js'), import('./RightArea.js'), import('./ShellTheme.js')]);

    const bindSideBars = () => ({
      rightTabs: this.sideBarPanelService.tabsContainer,
      leftTabs: this.leftBarPanelService.tabsContainer,
    });

    const bindOptionsPanel = () => this.optionsPanelService;
    const renderRightArea = () =>
      createElement(ShellTheme, {
        render: theme => createElement(RightArea, { theme, topContainer, bottomContainer, bindOptionsPanel }),
      });

    return () =>
      createElement(ShellTheme, {
        render: theme => createElement(Main, { theme, bindSideBars, rightAreaSlot: renderRightArea() }),
      });
  }
}
