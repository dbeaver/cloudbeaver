/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import { useId, useRef, useState } from 'react';

import {
  ActionIconButton,
  ColoredContainer,
  Combobox,
  Container,
  FormFieldDescription,
  Group,
  GroupTitle,
  InputField,
  Radio,
  RadioGroup,
  Select,
  useAutoLoad,
  useExecutor,
  useFormCustomInputValidation,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { FormMode, type TabContainerPanelComponent } from '@cloudbeaver/core-ui';
import { useAIEngines } from '@cloudbeaver/plugin-ai';
import { AIProfileCredentialsService } from '@cloudbeaver/plugin-ai-profiles';

import {
  AIEngineDescriptorAccess,
  CONTEXT_WINDOW_SIZE_PROPERTY_ID,
  MODEL_PROPERTY_ID,
  TEMPERATURE_PROPERTY_ID,
} from '../../AIEngineDescriptorAccess.js';
import type { AIEngineModel } from '../../aiEngineDescriptors.js';
import type { IAIProfileFormProps } from '../IAIProfileFormProps.js';
import { AIProfilePropertiesForm } from './AIProfilePropertiesForm.js';
import { AI_PROFILE_NAME_MAX_LENGTH, AI_PROFILE_NAME_MIN_LENGTH } from './AIProfileSchema.js';
import { getAIProfileFormPart } from './getAIProfileFormPart.js';

interface IModelResult {
  rows: readonly AIEngineModel[];
  engineId: string;
  ownerCurrent: () => boolean;
}

export const AIProfileOptions: TabContainerPanelComponent<IAIProfileFormProps> = observer(function AIProfileOptions({ formState }) {
  const translate = useTranslate();
  const scopeDescriptionId = useId();
  const notificationService = useService(NotificationService);
  const aiProfileCredentialsService = useService(AIProfileCredentialsService);
  const aiEngineDescriptorAccess = useService(AIEngineDescriptorAccess);
  const enginesLoader = useAIEngines();
  const part = getAIProfileFormPart(formState);
  const propertiesInfo = [...(aiEngineDescriptorAccess.properties(part.state.engineId) ?? [])];
  const usesUserCredentials = !part.state.global;
  const configurableProperties = propertiesInfo
    .filter(({ id }) => {
      if (id === 'global' || id === 'authentication') {
        return false;
      }

      if (id === 'token') {
        return !usesUserCredentials;
      }

      return true;
    })
    .map(property => (property.id === 'token' ? { ...property, required: true } : property));

  const isEditMode = formState.mode === FormMode.Edit;
  const [isLoading, setIsLoading] = useState(false);
  const [modelResult, setModelResult] = useState<IModelResult | null>(null);
  const modelRequest = useRef<object | null>(null);
  const models = modelResult?.engineId === part.state.engineId && modelResult.ownerCurrent() ? modelResult.rows : null;

  useAutoLoad(AIProfileOptions, part);

  const { ref: nameRef } = useFormCustomInputValidation<string, HTMLInputElement>(value => {
    if (value.trim().length > AI_PROFILE_NAME_MAX_LENGTH) {
      return translate('plugin_ai_administration_profile_name_max_length', undefined, { length: AI_PROFILE_NAME_MAX_LENGTH });
    }

    if (value.trim().length < AI_PROFILE_NAME_MIN_LENGTH) {
      return translate('plugin_ai_administration_profile_name_min_length', undefined, { length: AI_PROFILE_NAME_MIN_LENGTH });
    }

    return null;
  });

  const modelPropertyIndex = configurableProperties.findIndex(property => property.id === MODEL_PROPERTY_ID);
  const modelProperty = configurableProperties[modelPropertyIndex];
  const chatModels = (models ?? []).filter(model => model.features.map(feature => feature.toLowerCase()).includes('chat'));
  const hasModels = !!modelProperty;
  const userCredentialsSupported = aiProfileCredentialsService.isSupported(propertiesInfo);
  const propertiesBeforeModel = hasModels ? configurableProperties.slice(0, modelPropertyIndex) : configurableProperties;
  const propertiesAfterModel = hasModels ? configurableProperties.slice(modelPropertyIndex + 1) : [];

  function getUserScopeDisabledReason(): string | undefined {
    if (!part.state.engineId) {
      return translate('plugin_ai_administration_profile_select_engine_first');
    }

    if (!userCredentialsSupported) {
      return translate('plugin_ai_administration_profile_user_credentials_unsupported');
    }

    return undefined;
  }

  function getModelDescription(): string {
    if (!usesUserCredentials) {
      return translate('ai_administration_models_refresh_description');
    }

    if (chatModels.length > 0) {
      return translate('ai_administration_models_select_or_manual_description');
    }

    return translate('ai_administration_models_manual_description');
  }

  function applyModelToProfile(modelId: string | null, availableModels = models ?? []): void {
    const model = availableModels.find(model => model.id === modelId);
    part.state.properties[MODEL_PROPERTY_ID] = modelId;

    if (!model) {
      return;
    }

    part.state.properties[CONTEXT_WINDOW_SIZE_PROPERTY_ID] = model.contextWindowSize;
    part.state.properties[TEMPERATURE_PROPERTY_ID] = model.defaultTemperature;
  }

  async function loadModels(notifyOnError: boolean): Promise<(IModelResult & { current: () => boolean }) | null> {
    const engineId = part.state.engineId;

    if (!engineId) {
      return null;
    }

    const intent = (modelRequest.current = {});
    const profileId = formState.mode === FormMode.Edit ? formState.state.profileId : undefined;
    const sameSelection = () =>
      part.state.engineId === engineId && (formState.mode === FormMode.Edit ? formState.state.profileId : undefined) === profileId;

    const selected = () => modelRequest.current === intent && sameSelection();

    let current = selected;

    try {
      setIsLoading(true);
      const request = aiEngineDescriptorAccess.capture();
      current = () => selected() && request.current() && !!aiEngineDescriptorAccess.properties(engineId);
      const loadedModels = (await request.loadModels(engineId, profileId, part.getCurrentEngineSettings())).toSorted((a, b) =>
        a.id.localeCompare(b.id),
      );

      if (!current()) {
        return null;
      }

      const result = { rows: loadedModels, engineId, ownerCurrent: () => request.current() && sameSelection() };
      setModelResult(result);

      return { ...result, current };
    } catch (error: any) {
      if (notifyOnError && current()) {
        notificationService.logException(error, 'ai_administration_models_refresh_fail');
      }

      return null;
    } finally {
      if (modelRequest.current === intent) {
        setIsLoading(false);
      }
    }
  }

  async function refreshModels(): Promise<void> {
    const result = await loadModels(true);

    if (!result?.current()) {
      return;
    }

    const currentModelId = part.state.properties[MODEL_PROPERTY_ID];
    const firstChatModel = result.rows.find(model => model.features.some(feature => feature.toLowerCase() === 'chat'));

    if (firstChatModel && !currentModelId) {
      applyModelToProfile(firstChatModel.id, result.rows);
    }
  }

  useExecutor({
    executor: formState.loadedTask,
    handlers: [
      async () => {
        if (isEditMode && part.state.engineId && models === null && !usesUserCredentials) {
          await loadModels(false);
        }
      },
    ],
  });

  function handleModelChange(value: string | null) {
    applyModelToProfile(value);
  }

  async function handleEngineChange(engineId: string): Promise<void> {
    if (await part.changeEngine(engineId)) {
      modelRequest.current = null;
      setModelResult(null);
      setIsLoading(false);
    }
  }

  function handleScopeChange(value: string): void {
    const global = value === 'global';
    part.state.global = global;
    part.state.properties['global'] = global;

    if (!global) {
      part.state.properties['token'] = null;
    }
  }

  return (
    <ColoredContainer wrap overflow parent gap>
      <Container medium gap>
        <Group gap>
          <Container vertical gap>
            <InputField ref={nameRef} name="name" state={part.state} disabled={formState.isDisabled} autoComplete="off" small required>
              {translate('plugin_ai_administration_profile_form_field_name')}
            </InputField>
            <Select
              items={[...enginesLoader.data]}
              valueSelector={value => value.name}
              keySelector={value => value.id}
              value={part.state.engineId}
              disabled={formState.isDisabled || isEditMode}
              iconSelector={value => value.icon}
              small
              required
              onSelect={value => value && handleEngineChange(value)}
            >
              {translate('plugin_ai_administration_profile_form_field_engine')}
            </Select>
            <div className="tw:flex tw:flex-col tw:gap-1">
              <RadioGroup
                name="profileScope"
                label={translate('plugin_ai_administration_profile_scope')}
                value={part.state.global ? 'global' : 'user'}
                required
                onChange={handleScopeChange}
              >
                <Radio
                  value="global"
                  disabled={formState.isDisabled || isEditMode || !part.state.engineId}
                  title={!part.state.engineId ? translate('plugin_ai_administration_profile_select_engine_first') : undefined}
                  aria-describedby={part.state.global ? scopeDescriptionId : undefined}
                  small
                  keepSize
                >
                  {translate('plugin_ai_administration_profile_scope_global')}
                </Radio>
                <Radio
                  value="user"
                  disabled={formState.isDisabled || isEditMode || !part.state.engineId || !userCredentialsSupported}
                  title={getUserScopeDisabledReason()}
                  aria-describedby={!part.state.global ? scopeDescriptionId : undefined}
                  small
                  keepSize
                >
                  {translate('plugin_ai_administration_profile_scope_user')}
                </Radio>
              </RadioGroup>
              <div id={scopeDescriptionId}>
                <FormFieldDescription>
                  {translate(
                    part.state.global
                      ? 'plugin_ai_administration_profile_scope_global_description'
                      : 'plugin_ai_administration_profile_scope_user_description',
                  )}
                </FormFieldDescription>
              </div>
            </div>
          </Container>
        </Group>
        {!!part.state.engineId && (
          <Group gap medium>
            <GroupTitle>{translate('ai_administration_language_model_settings')}</GroupTitle>
            <Container vertical gap>
              <AIProfilePropertiesForm
                disabled={isLoading || formState.isDisabled}
                state={part.state.properties}
                properties={propertiesBeforeModel}
              />
              {hasModels && (
                <Container className="tw:w-full" small>
                  <Combobox
                    className="tw:w-full"
                    value={part.state.properties[MODEL_PROPERTY_ID]}
                    items={chatModels}
                    keySelector={model => model.id}
                    valueSelector={model => model.id}
                    disabled={formState.isDisabled}
                    loading={isLoading}
                    description={getModelDescription()}
                    allowCustomValue
                    required
                    small
                    onChange={handleModelChange}
                  >
                    {translate('ai_administration_select_language_model_selector_title')}
                  </Combobox>
                  {!usesUserCredentials && (
                    <div className="tw:absolute tw:top-9 tw:-right-9">
                      <ActionIconButton
                        name="refresh"
                        title={translate('ai_administration_models_refresh')}
                        disabled={isLoading || formState.isDisabled}
                        onClick={refreshModels}
                      />
                    </div>
                  )}
                </Container>
              )}
              <AIProfilePropertiesForm disabled={isLoading || formState.isDisabled} state={part.state.properties} properties={propertiesAfterModel} />
            </Container>
          </Group>
        )}
      </Container>
    </ColoredContainer>
  );
});
