/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { FormPart, formSubmitContext, type IFormState } from '@cloudbeaver/core-ui';
import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import {
  captureConnectionAdmission,
  isConnectionInfoParamEqual,
  readConnectionEvidence,
  readConnectionGrants,
  saveConnectionGrants,
} from '@cloudbeaver/core-connections';
import { action, makeObservable, runInAction } from 'mobx';
import { Effect } from 'effect';
import { type IConnectionFormState, type ConnectionFormState, type ConnectionFormOptionsPart } from '@cloudbeaver/plugin-connections';
import { getSubjectDifferences } from '@cloudbeaver/core-utils';

function getDefaultState(): string[] {
  return [];
}

export class ConnectionFormAccessPart extends FormPart<string[], IConnectionFormState> {
  private current?: () => boolean;
  private ownsConnection?: () => boolean;

  constructor(
    private readonly draft: ConnectionFormState,
    private readonly optionsPart: ConnectionFormOptionsPart,
  ) {
    super(draft, getDefaultState());

    makeObservable(this, {
      revoke: action.bound,
      grant: action.bound,
    });
  }

  override isOutdated(): boolean {
    return super.isOutdated() || (!!this.optionsPart.connectionKey && !this.current?.());
  }

  override isLoaded(): boolean {
    return super.isLoaded() && (this.isChanged || !this.optionsPart.connectionKey || !!this.current?.());
  }

  override isLoadable(): boolean {
    return super.isLoadable() && this.draft.current;
  }

  protected override async loader(): Promise<void> {
    const key = this.optionsPart.connectionKey;

    if (this.isChanged && this.ownsConnection && !this.ownsConnection()) {
      throw new Error('The original connection access draft was superseded');
    }

    if (!key) {
      this.current = undefined;
      this.ownsConnection = undefined;
      this.setInitialState(getDefaultState());

      return;
    }

    const { session } = this.draft.access;
    const { signal } = this.draft;
    const admission = captureConnectionAdmission(session, key);
    const ownsConnection = () => {
      const current = this.optionsPart.connectionKey;
      return this.draft.current && admission.current() && !!current && isConnectionInfoParamEqual(key, current);
    };

    const evidence = await Effect.runPromise(readConnectionEvidence(session, key), { signal });
    const attached = () => ownsConnection() && evidence.isCurrent();

    const result = await Effect.runPromise(readConnectionGrants(session, { kind: 'connection', key }, [], attached), { signal });

    if (!result.isCurrent()) {
      throw new Error('The connection access read was superseded');
    }

    this.current = result.isCurrent;
    this.ownsConnection = ownsConnection;
    const { subjectsToRevoke, subjectsToGrant } = getSubjectDifferences(this.initialState, this.state);
    const subjects = result.rows.map(subject => subject.subjectId);
    runInAction(() => {
      this.initialState = subjects;
      this.state = [...new Set([...subjects.filter(id => !subjectsToRevoke.includes(id)), ...subjectsToGrant])];
    });
  }

  protected override async saveChanges(
    data: IFormState<IConnectionFormState>,
    contexts: IExecutionContextProvider<IFormState<IConnectionFormState>>,
  ): Promise<void> {
    const submitInfo = contexts.getContext(formSubmitContext);

    if (submitInfo.type === 'test' || !this.optionsPart.connectionKey) {
      return;
    }

    const { subjectsToRevoke, subjectsToGrant } = getSubjectDifferences(this.initialState, this.state);

    const key = this.optionsPart.connectionKey;
    const draft = this.state;
    await Effect.runPromise(
      saveConnectionGrants(
        this.draft.access.session,
        { kind: 'connection', key },
        {
          revoke: subjectsToRevoke,
          grant: subjectsToGrant,
          isCurrent: () => {
            const current = this.optionsPart.connectionKey;
            return !!this.ownsConnection?.() && this.state === draft && !!current && isConnectionInfoParamEqual(key, current);
          },
          acknowledge: ({ change, ids }) =>
            runInAction(() => {
              this.initialState =
                change === 'revoke' ? this.initialState.filter(id => !ids.includes(id)) : [...new Set([...this.initialState, ...ids])];
            }),
        },
      ),
    );
  }

  revoke(subjectIds: string[]): void {
    this.state = this.state.filter(subject => !subjectIds.includes(subject));
  }

  grant(subjectIds: string[]): void {
    this.state.push(...subjectIds);
  }
}
