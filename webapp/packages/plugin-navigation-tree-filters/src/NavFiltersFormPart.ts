/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { FormPart, type IFormState } from '@cloudbeaver/core-ui';

import type { INavFiltersFormState } from './NavFiltersFormService.js';
import { getNavFilterMasks, type INavFilterMasksByScope } from './NavNodeFilters.js';
import type { NavNodeFiltersResource } from './NavNodeFiltersResource.js';

export class NavFiltersFormPart extends FormPart<INavFilterMasksByScope, INavFiltersFormState> {
  constructor(
    formState: IFormState<INavFiltersFormState>,
    private readonly navNodeFiltersResource: NavNodeFiltersResource,
  ) {
    super(formState, { user: { include: [], exclude: [] } });
  }

  private get nodePath(): string {
    return this.formState.state.nodePath;
  }

  override isOutdated(): boolean {
    return super.isOutdated() || this.navNodeFiltersResource.isOutdated(this.nodePath);
  }

  override isLoaded(): boolean {
    return super.isLoaded() && this.navNodeFiltersResource.isLoaded(this.nodePath);
  }

  protected override async loader(): Promise<void> {
    const saved = await this.navNodeFiltersResource.load(this.nodePath);
    const masks = getNavFilterMasks(saved, this.navNodeFiltersResource.canEditShared(this.nodePath));

    this.setInitialState(masks);
  }

  protected override async saveChanges(): Promise<void> {
    const { nodePath, scope } = this.formState.state;
    await this.navNodeFiltersResource.applyFilters(nodePath, scope, this.state[scope]!);
  }
}
