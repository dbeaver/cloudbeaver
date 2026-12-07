/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { makeObservable, observable, runInAction } from 'mobx';

import { ConnectionInfoResource } from '@cloudbeaver/core-connections';
import { injectable } from '@cloudbeaver/core-di';
import { EffectCompatibilityBootstrap } from '@cloudbeaver/core-root/Effect/compatibility/EffectCompatibilityBootstrap.js';
import { ResultDataFormat, type SqlResultAssociation } from '@cloudbeaver/core-sdk';

import { isResultSetDataSource } from '../../../ResultSet/ResultSetDataSource.js';
import { IDatabaseDataSource } from '../../IDatabaseDataSource.js';
import type { IDatabaseResultSet } from '../../IDatabaseResultSet.js';
import { IDatabaseDataResult } from '../../IDatabaseDataResult.js';
import { DatabaseDataAction } from '../../DatabaseDataAction.js';
import type { IDatabaseReferencesAction } from '../IDatabaseReferencesAction.js';
import { readResultSetAssociations } from './readResultSetAssociations.js';

export interface ISqlResultAssociation extends SqlResultAssociation {
  id: string;
}

@injectable(() => [IDatabaseDataSource, IDatabaseDataResult, EffectCompatibilityBootstrap, ConnectionInfoResource])
export class ResultSetReferencesAction extends DatabaseDataAction<any, IDatabaseResultSet> implements IDatabaseReferencesAction<IDatabaseResultSet> {
  static dataFormat = [ResultDataFormat.Resultset];

  associations: ISqlResultAssociation[];
  private associationAdmission: (() => boolean) | undefined;
  private revision = 0;
  private retired = false;

  constructor(
    source: IDatabaseDataSource,
    result: IDatabaseDataResult,
    private readonly effects: EffectCompatibilityBootstrap,
    private readonly connectionInfoResource: ConnectionInfoResource,
  ) {
    super(source as unknown as IDatabaseDataSource<unknown, IDatabaseResultSet>, result as IDatabaseResultSet);
    this.associations = [];

    makeObservable<this, 'associationAdmission'>(this, {
      associations: observable.ref,
      associationAdmission: observable.ref,
    });

    this.refreshAssociations();
  }

  override updateResult(result: IDatabaseResultSet, index: number): void {
    super.updateResult(result, index);
    this.refreshAssociations();
  }

  isAssociationCurrent(association: ISqlResultAssociation): boolean {
    return this.associationAdmission?.() === true && this.associations.includes(association);
  }

  override dispose(): void {
    this.retired = true;
    this.revision++;
    super.dispose();
  }

  private refreshAssociations(): void {
    void this.loadAssociations().catch(console.error);
  }

  async loadAssociations(): Promise<ISqlResultAssociation[]> {
    const revision = ++this.revision;
    const { result, source } = this;
    const resultId = result.id;
    const session = this.effects.applicationIfInitialized?.current;
    const fence = session && this.connectionInfoResource.captureReadContinuity(session);
    const isCurrent = () => !this.retired && this.revision === revision && this.result === result && result.id === resultId;

    await Promise.resolve();

    if (!isCurrent() || !session || !fence?.current() || !source.results.includes(result)) {
      return this.associations;
    }

    if (!resultId) {
      throw new Error("Result's id must be provided");
    }

    const read = isResultSetDataSource(source) ? source.captureResultRead(result) : undefined;

    if (!read) {
      return this.associations;
    }

    const key = { projectId: read.variables.projectId, connectionId: read.variables.connectionId };
    const isReadCurrent = () => isCurrent() && fence.current() && read.isCurrent() && !this.connectionInfoResource.isReadAwaitingConsent(key);
    const isAssociationCurrent = () =>
      !this.retired &&
      read.isCurrent() &&
      this.connectionInfoResource.captureReadContinuity(session).current() &&
      !this.connectionInfoResource.isReadAwaitingConsent(key);

    if (!isReadCurrent()) {
      return this.associations;
    }

    try {
      const { associations } = await readResultSetAssociations(session, read.variables, isReadCurrent);

      runInAction(() => {
        if (isReadCurrent()) {
          this.associations = associations.map(association => ({
            ...association,
            targetEntityName: association.targetEntityName ?? undefined,
            targetNodePath: association.targetNodePath ?? undefined,
            columnMapping: [...association.columnMapping],
            id: `${association.associationName}_${association.reference}`,
          }));

          this.associationAdmission = isAssociationCurrent;
        }
      });
    } catch (error) {
      if (isReadCurrent()) {
        throw error;
      }
    }

    return this.associations;
  }
}
