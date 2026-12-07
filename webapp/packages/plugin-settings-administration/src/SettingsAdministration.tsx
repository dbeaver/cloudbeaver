/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import {
  AdministrationPageContent,
  AdministrationPageHeader,
  AdministrationPageLayout,
  AdministrationPageNavigation,
  AdministrationPageTitle,
  type AdministrationItemContentProps,
} from '@cloudbeaver/core-administration';
import { Button, Form, Loader, useForm, useTranslate, getComputed, TextPlaceholder } from '@cloudbeaver/core-blocks';
import type { NotificationService } from '@cloudbeaver/core-events';
import { WEBSITE_LINKS } from '@cloudbeaver/core-links';
import { ProductSettingsSource } from '@cloudbeaver/core-root';
import { BoundSettings, type ISettingsCatalogBinding } from '@cloudbeaver/plugin-settings-panel';
import { TabList, TabsState, type ITabData } from '@cloudbeaver/core-ui';
import type { SettingsAdministrationService } from './SettingsAdministrationService.js';
import { useState, useSyncExternalStore } from 'react';
import type { ISettingsResolverSource } from '@cloudbeaver/core-settings';
import { LoadingError } from '@cloudbeaver/core-utils';

interface SettingsAdministrationProps extends AdministrationItemContentProps {
  settingsResolver: ISettingsResolverSource;
  settingsCatalog: ISettingsCatalogBinding;
  settingsAdministrationService: Pick<SettingsAdministrationService, 'subscribe' | 'getSnapshot' | 'tabsContainer' | 'captureRetry'>;
  notificationService: Pick<NotificationService, 'logSuccess' | 'logException'>;
}

export const SettingsAdministration = observer<SettingsAdministrationProps>(function SettingsAdministration({
  configurationWizard,
  settingsResolver,
  settingsCatalog,
  settingsAdministrationService,
  notificationService,
}) {
  const [tabId, setTabId] = useState<string | null>(null);
  const translate = useTranslate();
  const tabInfo = getComputed(() => (tabId ? settingsAdministrationService.tabsContainer.getTabInfo(tabId) : null));
  const { page, failure } = useSyncExternalStore(
    settingsAdministrationService.subscribe,
    settingsAdministrationService.getSnapshot,
    settingsAdministrationService.getSnapshot,
  );

  const selected = tabInfo ? page?.sources.get(tabInfo.key) : undefined;
  const settingsSource = selected?.source;
  const accessor = tabInfo?.options?.accessor;
  const changed = settingsSource?.isEdited() || false;

  function canWriteSettings(): boolean {
    return !(settingsSource instanceof ProductSettingsSource) || !settingsSource.isReadOnly();
  }

  function canSaveSettings(): boolean {
    return !(settingsSource instanceof ProductSettingsSource) || settingsSource.canSave;
  }

  async function handleSave() {
    if (configurationWizard || !changed || !page?.current || page.saving || !canSaveSettings()) {
      return;
    }

    try {
      await settingsSource?.save();

      if (!page.current || selected?.source.isEdited()) {
        return;
      }

      notificationService.logSuccess({ title: translate('plugin_settings_administration_settings_save_success') });
    } catch (error: any) {
      if (!page.current) {
        return;
      }

      notificationService.logException(error, 'plugin_settings_administration_settings_save_fail');
    }
  }

  const form = useForm({
    async onSubmit() {
      await handleSave();
    },
  });

  function handleReset() {
    if (page?.current && !page.saving) {
      if (selected?.discard) {
        selected.discard();
      } else {
        settingsSource?.clear();
      }
    }
  }

  function canRestoreDefaults(): boolean {
    return page?.current === true && !page.saving && canWriteSettings() && settingsSource?.isOverrideDefaults?.() !== false;
  }

  function handleRestoreDefaults() {
    if (canRestoreDefaults()) {
      if (selected?.restoreDefaults) {
        selected.restoreDefaults();
      } else {
        settingsSource?.restoreDefaults?.();
      }
    }
  }

  function handleTabChange(tab: ITabData<void>) {
    setTabId(tab.tabId);
  }

  const hideSingleTab = settingsAdministrationService.tabsContainer.getDisplayed().length === 1;

  if (failure) {
    throw failure;
  }

  if (page && !page.current) {
    throw new LoadingError(settingsAdministrationService.captureRetry(configurationWizard, page), 'Application is unable to load resource');
  }

  if (!page) {
    return <Loader />;
  }

  return (
    <AdministrationPageLayout>
      <TabsState container={settingsAdministrationService.tabsContainer} currentTabId={tabId} onChange={handleTabChange}>
        <Form context={form} contents>
          <AdministrationPageHeader
            actionsSlot={
              <>
                {settingsSource?.restoreDefaults && (
                  <Button type="button" variant="secondary" disabled={!canRestoreDefaults()} onClick={handleRestoreDefaults}>
                    {translate('plugin_user_profile_settings_restore_defaults')}
                  </Button>
                )}
                <Button type="button" variant="secondary" disabled={!changed || !page?.current || page.saving} onClick={handleReset}>
                  {translate('ui_processing_cancel')}
                </Button>
                {!configurationWizard && (
                  <Button
                    type="button"
                    variant="primary"
                    disabled={!changed || !page?.current || page.saving || !canSaveSettings()}
                    onClick={() => form.submit()}
                  >
                    {translate('ui_processing_save')}
                  </Button>
                )}
              </>
            }
          >
            <AdministrationPageTitle docLink={WEBSITE_LINKS.SETTINGS_DOCUMENTATION_PAGE}>
              {translate('plugin_settings_administration_drawer_item_title')}
            </AdministrationPageTitle>
          </AdministrationPageHeader>
          <AdministrationPageNavigation hidden={hideSingleTab}>
            <TabList aria-label={translate('plugin_settings_administration_drawer_item_title')} underline />
          </AdministrationPageNavigation>
          <AdministrationPageContent>
            {settingsSource ? (
              <BoundSettings
                resolver={selected?.resolver ?? settingsResolver}
                source={settingsSource}
                catalog={{ binding: settingsCatalog, accessor }}
              />
            ) : (
              <TextPlaceholder>{translate('plugin_settings_administration_no_settings')}</TextPlaceholder>
            )}
          </AdministrationPageContent>
        </Form>
      </TabsState>
    </AdministrationPageLayout>
  );
});
