/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { makeObservable, observable } from 'mobx';

import type { ConnectionExecutionContextService } from '@cloudbeaver/core-connections';
import type { IServiceProvider } from '@cloudbeaver/core-di';
import { AsyncTaskInfoService } from '@cloudbeaver/core-root';
import { GraphQLService } from '@cloudbeaver/core-sdk';
import {
  ContainerDataSource,
  type CreateDatabaseDataActions,
  DatabaseDataFeature,
  type IDatabaseResultSet,
  type IDataContainerOptions,
} from '@cloudbeaver/plugin-data-viewer';

export class DataViewerReferencesDataSource extends ContainerDataSource<IDataContainerOptions> {
  private referenceIsCurrent: (() => boolean) | null = null;
  private referenceReadAdmitted: (() => boolean) | null = null;
  private retired = false;

  constructor(
    serviceProvider: IServiceProvider | undefined,
    connectionExecutionContextService: ConnectionExecutionContextService,
    graphQLService: GraphQLService,
    asyncTaskInfoService: AsyncTaskInfoService,
    createActions?: CreateDatabaseDataActions<IDataContainerOptions, IDatabaseResultSet>,
  ) {
    super(serviceProvider, graphQLService, asyncTaskInfoService, connectionExecutionContextService, createActions);
    this.setFeature(DatabaseDataFeature.References);

    makeObservable<this, 'referenceIsCurrent'>(this, {
      referenceIsCurrent: observable.ref,
    });
  }

  hasCurrentReference(): boolean {
    return !!this.executionContext?.context && this.referenceIsCurrent?.() === true;
  }

  admitReference(isCurrent: () => boolean, readAdmitted: () => boolean): boolean {
    if (this.retired) {
      return false;
    }

    this.referenceIsCurrent = isCurrent;
    this.referenceReadAdmitted = readAdmitted;

    return true;
  }

  clearReference(): void {
    if (!this.retired && this.referenceIsCurrent) {
      this.referenceIsCurrent = null;
      this.referenceReadAdmitted = null;
      this.setExecutionContext(null).setSupportedDataFormats([]).resetData();
    }
  }

  retireReference(): void {
    this.retired = true;
    this.referenceIsCurrent = null;
    this.referenceReadAdmitted = null;
    this.invalidateSelection();
  }

  override request(
    previousResults: IDatabaseResultSet[],
    admitPublication?: (isCurrent: () => boolean, apply?: () => void) => void,
  ): Promise<IDatabaseResultSet[]> {
    if (!this.canReadReference()) {
      admitPublication?.(() => false);
      return Promise.resolve(previousResults);
    }

    return super.request(previousResults, admitPublication);
  }

  protected override captureModelGeneration(): () => boolean {
    const isCurrentModel = super.captureModelGeneration();
    const isCurrentReference = this.referenceIsCurrent;
    const readAdmitted = this.referenceReadAdmitted;

    return () =>
      isCurrentModel() &&
      !!this.executionContext?.context &&
      this.referenceIsCurrent === isCurrentReference &&
      isCurrentReference?.() === true &&
      readAdmitted?.() === true;
  }

  protected override canAutoLoad(): boolean {
    return this.canReadReference();
  }

  private canReadReference(): boolean {
    return this.hasCurrentReference() && this.referenceReadAdmitted?.() === true;
  }
}
