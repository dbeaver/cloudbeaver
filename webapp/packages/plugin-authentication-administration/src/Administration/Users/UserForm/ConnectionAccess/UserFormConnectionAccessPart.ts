/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { globalGrantProject, readConnectionGrants, saveConnectionGrants } from '@cloudbeaver/core-connections';
import { Effect } from 'effect';
import type { AdministrationUserFormState } from '../AdministrationUserFormState.js';
import { type AdminConnectionGrantInfo, AdminSubjectType } from '@cloudbeaver/core-sdk';
import { FormMode, FormPart } from '@cloudbeaver/core-ui';
import { isArraysEqual } from '@cloudbeaver/core-utils';
import { runInAction, toJS } from 'mobx';

import type { IUserFormState } from '../AdministrationUserFormService.js';
import type { UserFormInfoPart } from '../Info/UserFormInfoPart.js';

export class UserFormConnectionAccessPart extends FormPart<AdminConnectionGrantInfo[], IUserFormState> {
  constructor(
    private readonly draft: AdministrationUserFormState,
    private readonly userFormInfoPart: UserFormInfoPart,
  ) {
    super(draft, []);
  }

  override get isChanged(): boolean {
    if (!this.loaded) {
      return false;
    }

    return !isArraysEqual(this.getGrantedConnections(this.state), this.getGrantedConnections(this.initialState));
  }

  has(connectionId: string): boolean {
    return this.state.some(connection => connection.dataSourceId === connectionId);
  }

  add(connectionId: string): void {
    if (this.has(connectionId)) {
      return;
    }

    this.state.push({
      subjectId: '',
      subjectType: AdminSubjectType.User,
      dataSourceId: connectionId,
      connectionId,
    });
  }

  delete(connectionId: string): void {
    const index = this.state.findIndex(connection => connection.dataSourceId === connectionId);

    if (index === -1) {
      return;
    }

    this.state.splice(index, 1);
  }

  protected override async saveChanges(): Promise<void> {
    const draft = this.state;
    const { session } = this.draft;
    const subjectId = this.userFormInfoPart.state.userId;
    const loadedSubjectId = this.userFormInfoPart.initialState.userId;

    if (this.formState.mode === FormMode.Edit && loadedSubjectId !== subjectId) {
      throw new Error('The original connection grant subject is no longer current');
    }

    const { connectionsToRevoke, connectionsToGrant } = this.getConnectionsDifferences(
      this.getGrantedConnections(this.initialState),
      this.getGrantedConnections(this.state),
    );

    const projectId = globalGrantProject(session);

    if (!projectId || !subjectId) {
      throw new Error('The global project does not exist');
    }

    const isCurrent = () =>
      !this.draft.disposed &&
      session.active &&
      this.state === draft &&
      this.userFormInfoPart.state.userId === subjectId &&
      globalGrantProject(session) === projectId;

    const additions = toJS(draft).filter(row => connectionsToGrant.includes(row.dataSourceId) && row.subjectType !== AdminSubjectType.Team);

    await Effect.runPromise(
      saveConnectionGrants(
        session,
        { kind: 'user', subjectId, projectId },
        {
          revoke: connectionsToRevoke,
          grant: connectionsToGrant,
          isCurrent,
          acknowledge: ({ change, ids }) =>
            runInAction(() => {
              this.initialState =
                change === 'revoke'
                  ? this.initialState.filter(row => row.subjectType === AdminSubjectType.Team || !ids.includes(row.dataSourceId))
                  : [...this.initialState, ...additions.filter(row => ids.includes(row.dataSourceId)).map(row => ({ ...row, subjectId }))];
            }),
        },
      ),
    );
  }

  private getGrantedConnections(state: AdminConnectionGrantInfo[]): string[] {
    return state.filter(connection => connection.subjectType !== AdminSubjectType.Team).map(connection => connection.dataSourceId);
  }

  private getConnectionsDifferences(current: string[], next: string[]): { connectionsToRevoke: string[]; connectionsToGrant: string[] } {
    const connectionsToRevoke = current.filter(subjectId => !next.includes(subjectId));
    const connectionsToGrant = next.filter(subjectId => !current.includes(subjectId));

    return { connectionsToRevoke, connectionsToGrant };
  }

  protected override async loader(): Promise<void> {
    let grantedConnections: AdminConnectionGrantInfo[] = [];

    if (this.formState.mode === FormMode.Edit) {
      const { session } = this.draft;
      const userId = this.userFormInfoPart.initialState.userId;
      const projectId = globalGrantProject(session);
      const { connectionsToRevoke, connectionsToGrant } = this.getConnectionsDifferences(
        this.getGrantedConnections(this.initialState),
        this.getGrantedConnections(this.state),
      );

      const touched = [...connectionsToRevoke, ...connectionsToGrant];
      const isCurrent = () =>
        !this.draft.disposed &&
        session.active &&
        this.formState.mode === FormMode.Edit &&
        this.userFormInfoPart.initialState.userId === userId &&
        globalGrantProject(session) === projectId;

      if (!projectId || !userId) {
        throw new Error('The original connection grant subject is no longer current');
      }

      const result = await Effect.runPromise(readConnectionGrants(session, { kind: 'user', subjectId: userId, projectId }, touched, isCurrent));
      grantedConnections = result.rows;

      if (!result.isCurrent()) {
        throw new Error('The original connection grant subject is no longer current');
      }

      if (touched.length) {
        const revoked = new Set(connectionsToRevoke);
        const granted = new Set(connectionsToGrant);
        const confirmed = new Set(this.getGrantedConnections(grantedConnections));
        const pending = toJS(this.state).filter(
          row => granted.has(row.dataSourceId) && !confirmed.has(row.dataSourceId) && row.subjectType !== AdminSubjectType.Team,
        );

        const pendingIds = new Set(pending.map(row => row.dataSourceId));

        runInAction(() => {
          this.initialState = grantedConnections;
          this.state = [
            ...toJS(grantedConnections).filter(
              row => !pendingIds.has(row.dataSourceId) && (row.subjectType === AdminSubjectType.Team || !revoked.has(row.dataSourceId)),
            ),
            ...pending,
          ];
        });

        return;
      }
    }

    this.setInitialState(grantedConnections);
  }
}
