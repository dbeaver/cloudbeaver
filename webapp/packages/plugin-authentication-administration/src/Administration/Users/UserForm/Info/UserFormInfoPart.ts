/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { makeObservable, observable, runInAction, toJS } from 'mobx';

import type { AdminUserMetadataAccess, AuthRolesResource, UsersResource } from '@cloudbeaver/core-authentication';
import { ExecutorInterrupter, type IExecutionContextProvider } from '@cloudbeaver/core-executor';
import type { ServerConfigResource } from '@cloudbeaver/core-root';
import { FormMode, FormPart, formSubmitContext, formValidationContext, type IFormState } from '@cloudbeaver/core-ui';
import { isArraysEqual, isObjectsEqual, isValuesEqual } from '@cloudbeaver/core-utils';
import { isDefined } from '@dbeaver/js-helpers';

import type { IUserFormState } from '../AdministrationUserFormService.js';
import type { AdministrationUserFormState } from '../AdministrationUserFormState.js';
import { USER_FORM_INFO_PART_SCHEMA, type IUserFormInfoState } from './IUserFormInfoState.js';

const DEFAULT_ENABLED = true;

type MetadataSession = ReturnType<AdminUserMetadataAccess['capture']>;

interface FormBinding {
  readonly mode: FormMode;
  readonly address: IUserFormState;
  readonly userId: string | null;
  readonly parts: IFormState<IUserFormState>['parts'];
  readonly metadata: MetadataSession;
  readonly target?: ReturnType<MetadataSession['user']>;
}

export class UserFormInfoPart extends FormPart<IUserFormInfoState, IUserFormState> {
  private binding?: FormBinding;
  private disposed = false;
  private createAttempted = false;
  private pendingCreate = false;

  constructor(
    private readonly authRolesResource: AuthRolesResource,
    private readonly serverConfigResource: ServerConfigResource,
    formState: IFormState<IUserFormState>,
    private readonly usersResource: UsersResource,
    private readonly adminUserMetadata: AdminUserMetadataAccess,
  ) {
    super(
      formState,
      {
        userId: formState.state.userId || '',
        enabled: DEFAULT_ENABLED,
        password: '',
        metaParameters: {},
        teams: [],
        authRole: '',
      },
      USER_FORM_INFO_PART_SCHEMA,
    );

    this.disableUser = this.disableUser.bind(this);
    makeObservable<this, 'pendingCreate'>(this, { pendingCreate: observable });
  }

  override isOutdated(): boolean {
    const userId = this.editUserId();

    return (
      super.isOutdated() ||
      this.serverConfigResource.isOutdated() ||
      this.authRolesResource.isOutdated() ||
      (userId !== undefined && this.adminUserMetadata.isOutdated(userId))
    );
  }

  override isLoaded(): boolean {
    const userId = this.editUserId();

    return (
      super.isLoaded() &&
      (this.isChanged || (this.serverConfigResource.isLoaded() && (userId === undefined || this.adminUserMetadata.isLoaded(userId))))
    );
  }

  async disableUser(userId?: string, assertDispatch?: () => void): Promise<void> {
    const binding = this.requireBinding();
    const target = binding.target;
    const draft = this.state;

    if (!target || (userId !== undefined && target.userId !== userId)) {
      throw new Error('The user is not available for a status change');
    }

    await this.usersResource.enableUser(target.userId, false, true, () => {
      assertDispatch?.();

      if (!this.ownsBinding(binding) || this.state !== draft) {
        throw new Error('The user form is no longer associated with this status change');
      }
    });

    if (this.ownsBinding(binding) && this.state === draft) {
      runInAction(() => {
        this.state.enabled = false;
        this.initialState.enabled = false;
      });
    }
  }

  override get isChanged(): boolean {
    return this.loaded && (this.pendingCreate || this.hasDraftChanges());
  }

  override async save(data: IFormState<IUserFormState>, contexts: IExecutionContextProvider<IFormState<IUserFormState>>): Promise<void> {
    try {
      if (data !== this.formState || this.isDisposed() || this.loading || this.isSaving) {
        throw new Error('The user form is unavailable for saving');
      }

      if (!this.isChanged && !contexts.getContext(formSubmitContext).submitOnNoChanges) {
        return;
      }

      this.isSaving = true;

      try {
        await this.saveChanges(data, contexts);
      } finally {
        this.isSaving = false;
      }
    } catch (exception: any) {
      if (!this.isDisposed()) {
        this.exception = exception;
      }

      throw exception;
    }
  }

  override dispose(): void {
    this.disposed = true;
    this.binding = undefined;
  }

  private hasDraftChanges(): boolean {
    return (
      !isValuesEqual(this.state.userId, this.initialState.userId, null) ||
      !isValuesEqual(this.state.enabled, this.initialState.enabled, null) ||
      !isValuesEqual(this.state.password, this.initialState.password, null) ||
      !isObjectsEqual(this.state.metaParameters, this.initialState.metaParameters) ||
      !isArraysEqual(this.state.teams, this.initialState.teams) ||
      !isValuesEqual(this.state.authRole, this.initialState.authRole, '')
    );
  }

  protected override async saveChanges(
    _data: IFormState<IUserFormState>,
    contexts: IExecutionContextProvider<IFormState<IUserFormState>>,
  ): Promise<void> {
    let binding = this.requireBinding();
    const draft = this.state;
    const values = structuredClone(toJS(draft));
    let expectedId = values.userId;
    let creationDetached = false;
    const ownsDraft = () =>
      !creationDetached && this.ownsBinding(binding) && this.state === draft && isObjectsEqual(draft, { ...values, userId: expectedId });

    const assertDraft = () => {
      if (!ownsDraft()) {
        throw new Error('The user form draft was superseded');
      }
    };

    const [roles] = await Promise.all([this.authRolesResource.load(), this.serverConfigResource.load()]);
    assertDraft();

    const authRole = getTransformedAuthRole(values.authRole);
    const updateRole = roles.length > 0;

    if (updateRole && !roles.includes(authRole)) {
      throw new Error('The selected user role is no longer available');
    }

    if (binding.mode === FormMode.Create) {
      if (this.createAttempted) {
        throw new Error('The previous user creation was not confirmed. Check the users list before opening a new form.');
      }

      this.createAttempted = true;
      await this.usersResource.create(
        { userId: values.userId, authRole, enabled: values.enabled },
        user => {
          if (!this.ownsBinding(binding)) {
            return;
          }

          creationDetached = !ownsDraft();
          const userId = user.userId;
          const target = binding.metadata.user(userId);

          runInAction(() => {
            this.formState.setState({ userId });
            this.state.userId = userId;
            this.initialState.userId = userId;
            this.formState.setMode(FormMode.Edit);
            binding = this.newBinding(binding.metadata, target);
            this.binding = binding;
            this.pendingCreate = true;
            expectedId = userId;
          });
        },
        assertDraft,
      );
    }

    assertDraft();
    const target = binding.target;

    if (!target || expectedId !== target.userId) {
      throw new Error('The user is not available for saving');
    }

    const userId = target.userId;
    const user = await this.usersResource.refresh(userId);
    assertDraft();

    if (user?.userId !== userId) {
      throw new Error('The user is not available for saving');
    }

    if (values.password) {
      try {
        await this.usersResource.updateCredentials(userId, { profile: '0', credentials: { password: values.password } }, assertDraft);

        if (this.ownsBinding(binding) && this.state === draft && draft.password === values.password) {
          runInAction(() => {
            this.state.password = '';
            this.initialState.password = '';
            values.password = '';
          });
        }
      } finally {
        target.invalidate();
      }

      assertDraft();
    }

    const grantedTeams = user.grantedTeams;
    const revokeTeams = grantedTeams.filter(teamId => !values.teams.includes(teamId));
    const grantTeams = values.teams.filter(teamId => !grantedTeams.includes(teamId));

    for (const teamId of revokeTeams) {
      await this.usersResource.revokeTeam(userId, teamId, true, assertDraft);
      assertDraft();
    }

    for (const teamId of grantTeams) {
      await this.usersResource.grantTeam(userId, teamId, true, assertDraft);
      assertDraft();
    }

    if (updateRole && !isValuesEqual(authRole, user.authRole, '')) {
      await this.usersResource.setAuthRole(userId, authRole, true, assertDraft);
      assertDraft();
    }

    if (values.enabled !== user.enabled) {
      await this.usersResource.enableUser(userId, values.enabled, true, assertDraft);
      assertDraft();
    }

    await target.save(values.metaParameters, ownsDraft);
    assertDraft();

    this.usersResource.markOutdated(userId);

    if (!ExecutorInterrupter.isInterrupted(contexts)) {
      assertDraft();
      runInAction(() => {
        const initialState = { ...values, userId, password: '' };
        this.pendingCreate = false;
        this.initialState = initialState;
        this.setState(structuredClone(initialState));
        this.loaded = false;
        this.exception = null;
      });
    }
  }

  protected override validate(data: IFormState<IUserFormState>, contexts: IExecutionContextProvider<IFormState<IUserFormState>>): void {
    if (!this.loaded) {
      return;
    }

    const validation = contexts.getContext(formValidationContext);

    if (data.mode === FormMode.Create) {
      if (!this.state.userId) {
        validation.error('authentication_user_login_not_set');
      }

      if (!this.state.password) {
        validation.error('authentication_user_password_not_set');
      }
    }

    if (this.authRolesResource.data.length > 0) {
      const authRole = getTransformedAuthRole(this.state.authRole);

      if (!authRole || !this.authRolesResource.data.includes(authRole)) {
        validation.error('authentication_user_role_not_set');
      }
    }
  }

  private isDisposed(): boolean {
    return this.disposed || (this.formState as IFormState<IUserFormState> & Pick<AdministrationUserFormState, 'disposed'>).disposed === true;
  }

  private newBinding(metadata: MetadataSession, target?: FormBinding['target']): FormBinding {
    return {
      metadata,
      target,
      mode: this.formState.mode,
      address: this.formState.state,
      userId: this.formState.state.userId,
      parts: this.formState.parts,
    };
  }

  private ownsAddress(binding: FormBinding): boolean {
    return (
      !this.isDisposed() &&
      binding.address === this.formState.state &&
      binding.userId === this.formState.state.userId &&
      binding.mode === this.formState.mode &&
      binding.parts === this.formState.parts &&
      binding.metadata.isCurrent() &&
      (binding.target?.isCurrent() ?? true)
    );
  }

  private ownsBinding(binding: FormBinding): boolean {
    return this.binding === binding && this.ownsAddress(binding);
  }

  private requireBinding(): FormBinding {
    if (!this.binding || !this.ownsBinding(this.binding)) {
      throw new Error('The user form draft is no longer associated with this user or session');
    }

    return this.binding;
  }

  private editUserId(): string | undefined {
    return this.formState.mode === FormMode.Edit ? this.formState.state.userId || undefined : undefined;
  }

  protected override async loader(): Promise<void> {
    const preserveDraft = this.pendingCreate || this.hasDraftChanges();
    const draft = this.state;
    const userId = this.editUserId();
    const binding = preserveDraft ? this.requireBinding() : this.captureBinding(userId);
    const ownsLoad = () => this.state === draft && this.ownsAddress(binding) && (preserveDraft || !this.hasDraftChanges());
    const assertLoad = () => {
      if (!ownsLoad()) {
        throw new Error('The user metadata form was superseded');
      }
    };

    assertLoad();
    const [serverConfig] = await Promise.all([this.serverConfigResource.load(), this.authRolesResource.load()]);
    assertLoad();
    const metaParameters = await binding.target?.load(false, ownsLoad);
    assertLoad();

    const user = userId === undefined ? undefined : this.adminUserMetadata.getUser(userId);

    if (userId !== undefined && user?.userId !== userId) {
      throw new Error('The user is not available for the metadata form');
    }

    if (preserveDraft) {
      return;
    }

    this.binding = binding;
    this.setInitialState({
      userId: user?.userId || this.formState.state.userId || '',
      enabled: user?.enabled ?? DEFAULT_ENABLED,
      metaParameters: observable(metaParameters ?? {}),
      teams: observable(user?.grantedTeams || [serverConfig?.defaultUserTeam].filter(isDefined)),
      password: '',

      authRole: user?.authRole ?? serverConfig?.defaultAuthRole ?? '',
    });
  }

  private captureBinding(userId: string | undefined): FormBinding {
    const metadata = this.adminUserMetadata.capture();

    return this.newBinding(metadata, userId === undefined ? undefined : metadata.user(userId));
  }
}

function getTransformedAuthRole(authRole: string): string {
  return authRole.trim();
}
