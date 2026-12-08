/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { importLazyComponent } from '@cloudbeaver/core-blocks';
import { Bootstrap, injectable, type IServiceProvider } from '@cloudbeaver/core-di';
import { VersionUpdateService } from '@cloudbeaver/core-version-update';
import { ProductInfoService } from '@cloudbeaver/plugin-product-information-administration';

import { versionUpdateTab } from './versionUpdateTabLayer.js';

const DockerUpdateInstructions = importLazyComponent(() => import('./DockerUpdateInstructions.js').then(m => m.DockerUpdateInstructions));
const VersionUpdate = importLazyComponent(() => import('./VersionUpdate.js').then(m => m.VersionUpdate));

export function prepareVersionUpdatePanels(
  provider: IServiceProvider,
  versionUpdate: VersionUpdateService,
): { panel: () => typeof VersionUpdate; generalInstructions: () => typeof DockerUpdateInstructions } {
  const Panel = importLazyComponent(() => import('./bindVersionUpdate.js').then(m => m.bindVersionUpdate(provider, versionUpdate)));
  const GeneralInstructions = importLazyComponent(() =>
    import('./bindDockerUpdateInstructions.js').then(m => m.bindDockerUpdateInstructions(provider)),
  );

  return { panel: () => Panel, generalInstructions: () => GeneralInstructions };
}

@injectable(() => [VersionUpdateService, ProductInfoService])
export class PluginBootstrap extends Bootstrap {
  constructor(
    private readonly versionUpdateService: VersionUpdateService,
    private readonly productInfoService: ProductInfoService,
  ) {
    super();
  }

  override register(): void {
    this.registerWithPanel(
      () => VersionUpdate,
      () => DockerUpdateInstructions,
    );
  }

  registerWithProvider(provider: IServiceProvider): void {
    const { panel, generalInstructions } = prepareVersionUpdatePanels(provider, this.versionUpdateService);

    this.registerWithPanel(panel, generalInstructions);
  }

  private registerWithPanel(panel: () => typeof VersionUpdate, generalInstructions: () => typeof DockerUpdateInstructions): void {
    this.productInfoService.addSubItem({ ...versionUpdateTab, panel });
    this.versionUpdateService.registerGeneralInstruction(generalInstructions);
  }
}
