/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observable, toJS } from 'mobx';

import {
  type AdminUser,
  type AuthProvider,
  type AuthProvidersResource,
  type AuthRolesResource,
  AUTH_PROVIDER_LOCAL_ID,
  isLocalAuthProvider,
  type UserMetaParameter,
  type UsersMetaParametersResource,
  type UsersResource,
} from '@cloudbeaver/core-authentication';
import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import { CachedMapAllKey } from '@cloudbeaver/core-resource';
import type { ServerConfigResource } from '@cloudbeaver/core-root';
import { FormMode, FormPart, formValidationContext, type IFormState } from '@cloudbeaver/core-ui';
import { isArraysEqual, isObjectsEqual, isValuesEqual } from '@cloudbeaver/core-utils';
import { isDefined } from '@dbeaver/js-helpers';

import type { IUserFormState } from '../AdministrationUserFormService.js';
import { USER_FORM_INFO_PART_SCHEMA, type IUserFormInfoState } from './IUserFormInfoState.js';

const DEFAULT_ENABLED = true;

export class UserFormInfoPart extends FormPart<IUserFormInfoState, IUserFormState> {
  constructor(
    private readonly authRolesResource: AuthRolesResource,
    private readonly serverConfigResource: ServerConfigResource,
    formState: IFormState<IUserFormState>,
    private readonly usersResource: UsersResource,
    private readonly usersMetaParametersResource: UsersMetaParametersResource,
    private readonly authProvidersResource: AuthProvidersResource,
  ) {
    super(
      formState,
      {
        userId: formState.state.userId || '',
        enabled: DEFAULT_ENABLED,
        password: '',
        passwordProviderId: '',
        metaParameters: {},
        teams: [],
        authRole: '',
      },
      USER_FORM_INFO_PART_SCHEMA,
    );

    this.disableUser = this.disableUser.bind(this);
  }

  override isOutdated(): boolean {
    const userId = this.initialState.userId;
    return (
      super.isOutdated() ||
      this.serverConfigResource.isOutdated() ||
      this.authRolesResource.isOutdated() ||
      this.authProvidersResource.isOutdated(CachedMapAllKey) ||
      (this.formState.mode === FormMode.Edit &&
        !!userId &&
        (this.usersResource.isOutdated(userId) || this.usersMetaParametersResource.isOutdated(userId)))
    );
  }

  override isLoaded(): boolean {
    const userId = this.initialState.userId;
    return (
      super.isLoaded() &&
      this.serverConfigResource.isLoaded() &&
      this.authRolesResource.isLoaded() &&
      this.authProvidersResource.isLoaded(CachedMapAllKey) &&
      (this.formState.mode !== FormMode.Edit || !userId || (this.usersResource.isLoaded(userId) && this.usersMetaParametersResource.isLoaded(userId)))
    );
  }

  get passwordProviderSelection(): { providers: AuthProvider[]; selected: AuthProvider | undefined } {
    const providers = this.authProvidersResource.getEnabledProviders().filter(provider => isLocalAuthProvider(provider.id));
    const selected = providers.length === 1 ? providers[0] : providers.find(provider => provider.id === this.state.passwordProviderId);

    return { providers, selected };
  }

  async disableUser(): Promise<void> {
    await this.usersResource.enableUser(this.state.userId, false, true);
    this.state.enabled = false;
    this.initialState.enabled = false;
  }

  override get isChanged(): boolean {
    if (!this.loaded) {
      return false;
    }

    return (
      !isValuesEqual(this.state.userId, this.initialState.userId, null) ||
      !isValuesEqual(this.state.enabled, this.initialState.enabled, null) ||
      !isValuesEqual(this.state.password, this.initialState.password, null) ||
      !isObjectsEqual(this.state.metaParameters, this.initialState.metaParameters) ||
      !isArraysEqual(this.state.teams, this.initialState.teams) ||
      this.isAuthRoleChanged()
    );
  }

  protected override async saveChanges(): Promise<void> {
    const creating = this.formState.mode === FormMode.Create;
    const providerId = this.passwordProviderSelection.selected?.id;
    const password = getTransformedPassword(this.state.password, providerId);

    if (password && !providerId) {
      throw new Error('A password provider must be selected before writing credentials');
    }

    if (creating) {
      const user = await this.usersResource.create({
        userId: this.state.userId,
        authRole: getTransformedAuthRole(this.state.authRole),
        enabled: this.state.enabled,
      });

      // userId is modified by backend and may not match value we sent, so we need to update the state
      this.state.userId = user.userId;
      this.initialState.userId = user.userId;
      this.formState.setMode(FormMode.Edit);
    }

    // load actual data of user to prevent conflicts
    await this.usersResource.refresh(this.state.userId);

    if (password && providerId) {
      await this.usersResource.updateCredentials(this.state.userId, { profile: '0', credentials: { password } }, providerId);
    }

    if (creating || !isArraysEqual(this.state.teams, this.initialState.teams)) {
      await this.updateTeams();
    }

    if (creating || this.isAuthRoleChanged()) {
      // Update the role before enabling the user so their current role does not reach its limit.
      await this.updateAuthRole();
    }

    if (creating || this.state.enabled !== this.initialState.enabled) {
      await this.updateStatus();
    }

    if (creating || !isObjectsEqual(this.state.metaParameters, this.initialState.metaParameters)) {
      await this.updateMetaParameters();
    }

    this.usersResource.markOutdated(this.state.userId);
  }

  protected override validate(data: IFormState<IUserFormState>, contexts: IExecutionContextProvider<IFormState<IUserFormState>>): void {
    if (!this.loaded) {
      return;
    }

    const validation = contexts.getContext(formValidationContext);
    const { providers, selected } = this.passwordProviderSelection;
    const password = getTransformedPassword(this.state.password, selected?.id);

    if (data.mode === FormMode.Create) {
      if (!this.state.userId) {
        validation.error('authentication_user_login_not_set');
      }

      if (providers.length > 0 && !password) {
        validation.error('authentication_user_password_not_set');
      }
    }

    if (this.state.password && !selected) {
      validation.error('authentication_administration_password_provider_required');
    }

    if (this.authRolesResource.data.length > 0 && (data.mode === FormMode.Create || this.isAuthRoleChanged())) {
      const authRole = getTransformedAuthRole(this.state.authRole);

      if (!authRole || !this.authRolesResource.data.includes(authRole)) {
        validation.error('authentication_user_role_not_set');
      }
    }
  }

  private isAuthRoleChanged(): boolean {
    return !isValuesEqual(this.state.authRole, this.initialState.authRole, '');
  }

  private async updateAuthRole() {
    if (this.state.userId && this.authRolesResource.data.length > 0) {
      const authRole = getTransformedAuthRole(this.state.authRole);
      const user = this.usersResource.get(this.state.userId);

      if (!isValuesEqual(authRole, user?.authRole, '')) {
        await this.usersResource.setAuthRole(this.state.userId, authRole, true);
      }
    }
  }

  private async updateTeams() {
    let grantedTeams: string[] = [];

    if (this.state.userId) {
      grantedTeams = toJS(this.usersResource.get(this.state.userId)?.grantedTeams ?? []);
    }

    if (isArraysEqual(this.state.teams, grantedTeams)) {
      return;
    }

    const revokeTeams = grantedTeams.filter(teamId => !this.state.teams.includes(teamId)) ?? [];
    const grantTeams = this.state.teams.filter(teamId => !grantedTeams.includes(teamId));

    for (const teamId of revokeTeams) {
      await this.usersResource.revokeTeam(this.state.userId, teamId, true);
    }

    for (const teamId of grantTeams) {
      await this.usersResource.grantTeam(this.state.userId, teamId, true);
    }
  }

  private async updateStatus() {
    let enabled = false;

    if (this.state.userId) {
      enabled = this.usersResource.get(this.state.userId)?.enabled ?? false;
    }

    if (this.state.enabled !== enabled) {
      await this.usersResource.enableUser(this.state.userId, this.state.enabled, true);
    }
  }

  private async updateMetaParameters() {
    const metaParameters = toJS(this.state.metaParameters);

    if (this.state.userId) {
      const userMetaParameters = this.usersMetaParametersResource.get(this.state.userId);

      if (userMetaParameters && isObjectsEqual(userMetaParameters, metaParameters)) {
        return;
      }
    }

    await this.usersMetaParametersResource.setMetaParameters(this.state.userId, metaParameters);
  }

  protected override async loader(): Promise<void> {
    let user: AdminUser | null = null;
    let metaParameters: UserMetaParameter | object = {};
    const [serverConfig] = await Promise.all([
      this.serverConfigResource.load(),
      this.authRolesResource.load(),
      this.authProvidersResource.load(CachedMapAllKey),
    ]);

    if (this.formState.mode === FormMode.Edit && this.initialState.userId) {
      [user, metaParameters] = await Promise.all([
        this.usersResource.load(this.initialState.userId),
        this.usersMetaParametersResource.load(this.initialState.userId),
      ]);
    }

    this.setInitialState({
      userId: user?.userId || this.formState.state.userId || '',
      enabled: user?.enabled ?? DEFAULT_ENABLED,
      metaParameters: observable(metaParameters),
      teams: observable(user?.grantedTeams || [serverConfig?.defaultUserTeam].filter(isDefined)),
      password: '',
      passwordProviderId: '',

      authRole: user?.authRole ?? serverConfig?.defaultAuthRole ?? '',
    });
  }
}

function getTransformedAuthRole(authRole: string): string {
  return authRole.trim();
}

function getTransformedPassword(password: string, providerId?: string): string {
  return providerId === AUTH_PROVIDER_LOCAL_ID ? password.trim() : password;
}
