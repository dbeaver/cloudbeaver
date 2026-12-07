/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import type { AdminTeamMetaParametersAccess, TeamInfo, TeamsResource } from '@cloudbeaver/core-authentication';
import { ExecutorInterrupter, type IExecutionContextProvider } from '@cloudbeaver/core-executor';
import type { LocalizationService } from '@cloudbeaver/core-localization';
import { FormMode, FormPart, formValidationContext, type IFormState } from '@cloudbeaver/core-ui';
import { getUniqueName, isObjectsEqual } from '@cloudbeaver/core-utils';
import { makeObservable, observable, runInAction, toJS } from 'mobx';

import type { ITeamFormState } from '../TeamsAdministrationFormService.js';
import type { ITeamOptionsState } from './ITeamOptionsState.js';

function getInitialState(): ITeamOptionsState {
  return {
    teamId: '',
    teamName: '',
    description: '',
    teamPermissions: [],
    metaParameters: {},
  };
}

export class TeamOptionsFormPart extends FormPart<ITeamOptionsState, ITeamFormState> {
  private edit: { readonly teamId: string; readonly isCurrent: () => boolean; readonly receipt?: object } | undefined = undefined;
  private disposed = false;

  constructor(
    private readonly teamForm: IFormState<ITeamFormState> & { readonly isDisposed?: boolean },
    private readonly teamsResource: TeamsResource,
    private readonly metadata: AdminTeamMetaParametersAccess,
    private readonly localizationService: LocalizationService,
  ) {
    super(teamForm, getInitialState());
    makeObservable<this, 'edit'>(this, { edit: observable.ref });
  }

  override isLoadable(): boolean {
    return super.isLoadable() && !this.disposed && !this.teamForm.isDisposed;
  }

  override isLoaded(): boolean {
    const teamId = this.editTeamId;
    return super.isLoaded() && (!teamId || this.edit?.teamId === teamId);
  }

  override isOutdated(): boolean {
    const teamId = this.editTeamId;

    if (!teamId) {
      return super.isOutdated();
    }

    const { loaded, freshReceipt } = this.metadata.observe(teamId);

    return super.isOutdated() || !loaded || !freshReceipt || this.edit?.receipt !== freshReceipt;
  }

  override async reload(): Promise<void> {
    await this.load();
  }

  private get editTeamId(): string | null {
    return this.formState.mode === FormMode.Edit ? this.formState.state.teamId : null;
  }

  private ownsAddress(mode: FormMode, teamId: string | null): boolean {
    return !this.disposed && !this.teamForm.isDisposed && this.formState.mode === mode && this.formState.state.teamId === teamId;
  }

  protected override async loader(): Promise<void> {
    const { mode, state } = this.formState;
    const { teamId } = state;

    if (mode === FormMode.Edit && teamId) {
      if (this.isChanged && this.edit && !this.edit.isCurrent()) {
        throw new Error('The edited team is no longer current');
      }

      const operation = this.metadata.capture(teamId, () => this.ownsAddress(mode, teamId));
      const { team, values, receipt } = await operation.read();
      operation.assertCurrent();

      if (this.metadata.observe(teamId).freshReceipt !== receipt) {
        throw new Error('The team metadata read was invalidated');
      }

      const initial: ITeamOptionsState = {
        teamId: team.teamId,
        teamName: team.teamName ?? '',
        description: team.description ?? '',
        teamPermissions: [...team.teamPermissions],
        metaParameters: values,
      };

      runInAction(() => {
        const previous = this.initialState;
        const draft = this.isChanged ? toJS(this.state) : undefined;
        const hadMetadataBaseline = this.edit?.receipt !== undefined;
        this.edit = { teamId, isCurrent: operation.isCurrent, receipt };
        this.setInitialState(initial);

        if (draft) {
          this.setState({
            teamId,
            teamName: draft.teamName === previous.teamName ? initial.teamName : draft.teamName,
            description: draft.description === previous.description ? initial.description : draft.description,
            teamPermissions: isObjectsEqual(draft.teamPermissions, previous.teamPermissions) ? [...initial.teamPermissions] : draft.teamPermissions,
            metaParameters:
              hadMetadataBaseline && isObjectsEqual(draft.metaParameters, previous.metaParameters) ? structuredClone(values) : draft.metaParameters,
          });
        }
      });

      return;
    }

    runInAction(() => {
      this.edit = undefined;
      this.setInitialState(getInitialState());
    });
  }

  protected override validate(
    data: IFormState<ITeamFormState>,
    contexts: IExecutionContextProvider<IFormState<ITeamFormState>>,
  ): void | Promise<void> {
    const validation = contexts.getContext(formValidationContext);

    if (this.formState.mode === 'create') {
      if (!this.state.teamId?.trim()) {
        validation.error('administration_teams_team_info_id_invalid');
      }

      if (this.state.teamId && this.teamsResource.has(this.state.teamId)) {
        validation.error(
          this.localizationService.translate('administration_teams_team_info_exists', undefined, {
            teamId: this.state.teamId,
          }),
        );
      }
    }
  }

  protected override format(): void {
    this.state.teamId = this.state.teamId.trim();

    if (this.state.teamName) {
      this.state.teamName = this.state.teamName.trim();

      if (this.formState.mode === 'create') {
        const teamNames = this.teamsResource.values.map(team => team.teamName).filter(Boolean) as string[];
        this.state.teamName = getUniqueName(this.state.teamName, teamNames);
      }
    }

    if (this.state.description) {
      this.state.description = this.state.description.trim();
    }

    if (this.formState.mode === FormMode.Create || !isObjectsEqual(this.state.metaParameters, this.initialState.metaParameters)) {
      for (const key of Object.keys(this.state.metaParameters)) {
        if (typeof this.state.metaParameters[key] === 'string') {
          this.state.metaParameters[key] = (this.state.metaParameters[key] as any).trim();
        }
      }
    }
  }

  protected override async saveChanges(
    _data: IFormState<ITeamFormState>,
    contexts: IExecutionContextProvider<IFormState<ITeamFormState>>,
  ): Promise<void> {
    const draft = this.state;
    const { mode, state } = this.formState;
    const address = state.teamId;
    const teamId = mode === FormMode.Create ? draft.teamId : address;

    if (!teamId || draft.teamId !== teamId || (mode === FormMode.Edit && !this.edit?.isCurrent())) {
      throw new Error('The edited team is no longer current');
    }

    const snapshot = toJS(draft);
    const teamInfo: TeamInfo = {
      teamId,
      teamName: snapshot.teamName,
      description: snapshot.description,
      teamPermissions: [...snapshot.teamPermissions],
    };

    let expectedMode = mode;
    let expectedAddress = address;
    const operation = this.metadata.capture(teamId, () => this.ownsAddress(expectedMode, expectedAddress));

    const ownsDraft = () => this.state === draft && isObjectsEqual(toJS(draft), snapshot);
    const stillOwnsCompletion = () => {
      if (operation.isCurrent() && ownsDraft()) {
        return true;
      }

      ExecutorInterrupter.interrupt(contexts);

      return false;
    };

    if (!stillOwnsCompletion()) {
      return;
    }

    if (mode === FormMode.Create) {
      await this.teamsResource.createTeam(teamInfo, team => {
        if (team.teamId !== teamId) {
          throw new Error('The created team did not match the requested team');
        }

        operation.assertCurrent();
        expectedMode = FormMode.Edit;
        expectedAddress = teamId;
        runInAction(() => {
          this.edit = { teamId, isCurrent: operation.isCurrent };
          this.formState.setMode(FormMode.Edit).setState({ teamId });
        });

        if (!ownsDraft()) {
          throw new Error('The team draft was superseded');
        }
      });

      if (stillOwnsCompletion()) {
        await operation.replace(snapshot.metaParameters, ownsDraft);
        stillOwnsCompletion();
      }

      return;
    }

    const initial = this.initialState;

    if (
      snapshot.teamName !== initial.teamName ||
      snapshot.description !== initial.description ||
      !isObjectsEqual(snapshot.teamPermissions, initial.teamPermissions)
    ) {
      await this.teamsResource.updateTeam(teamInfo);

      if (!stillOwnsCompletion()) {
        return;
      }
    }

    if (!isObjectsEqual(snapshot.metaParameters, initial.metaParameters)) {
      await operation.replace(snapshot.metaParameters, ownsDraft);
    }

    stillOwnsCompletion();
  }

  override dispose(): void {
    this.disposed = true;
  }
}
