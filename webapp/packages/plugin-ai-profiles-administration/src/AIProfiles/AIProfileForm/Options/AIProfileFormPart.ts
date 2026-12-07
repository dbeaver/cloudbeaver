/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { runInAction } from 'mobx';

import { FormMode, FormPart, formValidationContext, type IFormState } from '@cloudbeaver/core-ui';
import type { IExecutionContextProvider } from '@cloudbeaver/core-executor';
import type { AiConfigurationProfileInput, AiEngineConfig } from '@cloudbeaver/core-sdk';
import { getUniqueName } from '@cloudbeaver/core-utils';

import type { AIEngineDescriptorAccess } from '../../AIEngineDescriptorAccess.js';
import { getObjectPropertiesValues } from '../../utils/getObjectPropertiesValues.js';
import { prepareProperties } from '../../utils/prepareProperties.js';
import type { IAIProfileFormState } from '../IAIProfileFormState.js';
import type { IAIProfileOptionsState } from './AIProfileSchema.js';
import type { AIProfileCredentialsService, AIProfilesResource } from '@cloudbeaver/plugin-ai-profiles';

const GLOBAL_PROPERTY_ID = 'global';

const getDefaultState = (): IAIProfileOptionsState => ({
  name: '',
  engineId: '',
  global: true,
  properties: {},
});

export class AIProfileFormPart extends FormPart<IAIProfileOptionsState, IAIProfileFormState> {
  private engineChange?: object;

  constructor(
    formState: IFormState<IAIProfileFormState>,
    private readonly aiProfilesResource: AIProfilesResource,
    private readonly aiProfileCredentialsService: AIProfileCredentialsService,
    private readonly aiEngineDescriptorAccess: AIEngineDescriptorAccess,
  ) {
    super(formState, getDefaultState());
  }

  override isOutdated(): boolean {
    if (this.formState.mode !== FormMode.Edit) {
      return false;
    }

    if (this.aiProfilesResource.isOutdated(this.formState.state.profileId)) {
      return true;
    }

    const profile = this.aiProfilesResource.get(this.formState.state.profileId);

    if (!profile) {
      return false;
    }

    return !this.aiEngineDescriptorAccess.properties(profile.engineId);
  }

  override isLoaded(): boolean {
    if (this.formState.mode !== FormMode.Edit) {
      return this.loaded;
    }

    if (!this.loaded || !this.aiProfilesResource.isLoaded(this.formState.state.profileId)) {
      return false;
    }

    const profile = this.aiProfilesResource.get(this.formState.state.profileId);

    if (!profile) {
      return true;
    }

    return !!this.aiEngineDescriptorAccess.properties(profile.engineId);
  }

  async changeEngine(engineId: string): Promise<boolean> {
    if (this.formState.mode !== FormMode.Create) {
      return false;
    }

    const change = (this.engineChange = {});
    const request = this.aiEngineDescriptorAccess.capture();
    const propertiesInfo = await request.load(engineId);

    if (
      this.engineChange !== change ||
      !request.current() ||
      !this.aiEngineDescriptorAccess.properties(engineId) ||
      this.formState.mode !== FormMode.Create
    ) {
      return false;
    }

    runInAction(() => {
      this.state.engineId = engineId;
      this.state.properties = getObjectPropertiesValues([...propertiesInfo]);
      this.state.global = this.state.properties[GLOBAL_PROPERTY_ID] !== false;
      this.state.properties[GLOBAL_PROPERTY_ID] = this.state.global;

      if (!this.aiProfileCredentialsService.isSupported([...propertiesInfo])) {
        this.state.global = true;
      }
    });

    return true;
  }

  protected override format(): void {
    this.state.name = this.state.name.trim();

    if (this.formState.mode === FormMode.Create) {
      const profileNames = this.aiProfilesResource.values.map(profile => profile.name);
      this.state.name = getUniqueName(this.state.name, profileNames);
    }

    for (const key of Object.keys(this.state.properties)) {
      const value = this.state.properties[key];

      if (typeof value === 'string') {
        this.state.properties[key] = value.trim();
      }
    }
  }

  protected override validate(_: IFormState<IAIProfileFormState>, contexts: IExecutionContextProvider<IFormState<IAIProfileFormState>>): void {
    const properties = [...(this.aiEngineDescriptorAccess.properties(this.state.engineId) ?? [])];

    if (!this.state.global && !this.aiProfileCredentialsService.isSupported(properties)) {
      contexts.getContext(formValidationContext).error('plugin_ai_administration_profile_user_credentials_unsupported');
    }
  }

  private getConfig(): AiConfigurationProfileInput {
    return {
      profileId: this.formState.state.profileId,
      profileName: this.state.name,
      engineId: this.state.engineId,
      configuration: this.getCurrentEngineSettings(),
    };
  }

  protected override async saveChanges(): Promise<void> {
    const config = this.getConfig();
    const creating = this.formState.mode === FormMode.Create;
    const profile = creating ? await this.aiProfilesResource.createProfile(config) : await this.aiProfilesResource.updateProfile(config);

    if (creating) {
      this.formState.setMode(FormMode.Edit);
    }

    this.formState.state.name = profile.name;

    this.setInitialState({
      name: profile.name,
      engineId: profile.engineId,
      global: profile.global,
      properties: { ...getObjectPropertiesValues(profile.configuration), [GLOBAL_PROPERTY_ID]: profile.global },
    });
  }

  protected override async loader(): Promise<void> {
    if (this.formState.mode !== FormMode.Edit) {
      this.setInitialState(getDefaultState());
      return;
    }

    const profileId = this.formState.state.profileId;
    const request = this.aiEngineDescriptorAccess.capture();
    const profile = await this.aiProfilesResource.load(profileId);

    const current = () => request.current() && this.formState.mode === FormMode.Edit && this.formState.state.profileId === profileId;

    if (!current()) {
      return;
    }

    if (!profile) {
      this.setInitialState(getDefaultState());
      return;
    }

    await request.load(profile.engineId);
    const propertiesInfo = await request.loadProperties(profile.engineId, profileId);

    if (!current() || !this.aiEngineDescriptorAccess.properties(profile.engineId)) {
      return;
    }

    this.setInitialState({
      name: profile.name,
      engineId: profile.engineId,
      global: profile.global,
      properties: { ...getObjectPropertiesValues([...propertiesInfo]), [GLOBAL_PROPERTY_ID]: profile.global },
    });
  }

  getCurrentEngineSettings(): AiEngineConfig {
    this.state.properties[GLOBAL_PROPERTY_ID] = this.state.global;
    return {
      properties: prepareProperties({
        engineProperties: this.state.properties,
        initialEngineProperties: this.initialState.properties,
        infoProperties: [...(this.aiEngineDescriptorAccess.properties(this.state.engineId) ?? [])],
      }),
    };
  }
}
