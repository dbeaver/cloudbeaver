/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useCallback, useId } from 'react';

import {
  Card,
  CardHeader,
  CardTitle,
  Combobox,
  ConfirmationDialog,
  Container,
  type ITag,
  s,
  Tag,
  Tags,
  useS,
  useTranslate,
} from '@cloudbeaver/core-blocks';
import { compareDrivers, driverCatalogState, useRequiredDriverCatalogListForSession } from '@cloudbeaver/core-connections';
import { type CommonDialogService, DialogueStateResult } from '@cloudbeaver/core-dialogs';

import style from './ServerConfigurationDriversForm.module.css';
import type { ServerConfigurationFormPart } from './ServerConfigurationFormPart.js';

interface Props {
  part: ServerConfigurationFormPart;
  dialogs: Pick<CommonDialogService, 'open'>;
}

export const ServerConfigurationDriversForm = observer<Props>(function ServerConfigurationDriversForm({ part, dialogs }) {
  const styles = useS(style);
  const translate = useTranslate();
  const titleId = useId();
  const { serverConfig } = part.state;
  const { configurationSession, editor } = part;
  const { effectSession } = configurationSession;
  const isCurrent = useCallback(
    () => configurationSession.active && editor.isActive && editor.registry === effectSession.registry,
    [configurationSession, editor, effectSession],
  );

  const drivers = useRequiredDriverCatalogListForSession(effectSession, isCurrent).slice().sort(compareDrivers);
  const { selectDriver, removeDriver } = useDisabledDriverActions(part, dialogs);

  const tags: ITag[] = (serverConfig.disabledDrivers ?? []).flatMap(id => {
    const driver = drivers.find(candidate => candidate.id === id);

    return driver ? [{ id, label: driver.name || id, icon: driver.icon ?? undefined }] : [];
  });

  return (
    <Card aria-labelledby={titleId}>
      <CardHeader>
        <CardTitle id={titleId}>{translate('administration_disabled_drivers_title')}</CardTitle>
      </CardHeader>
      <Container maximum gap parent>
        <Combobox
          keySelector={item => item.id}
          valueSelector={value => value.name || value.id}
          iconSelector={value => value.icon ?? undefined}
          isDisabled={item => serverConfig.disabledDrivers?.includes(item.id) ?? false}
          items={drivers}
          placeholder={translate('administration_disabled_drivers_search_placeholder')}
          onSelect={selectDriver}
        />
        <Tags className={s(styles, { wrapper: true })}>
          {tags.map(tag => (
            <Tag key={tag.id} id={tag.id} label={tag.label} icon={tag.icon} onRemove={removeDriver} />
          ))}
        </Tags>
      </Container>
    </Card>
  );
});

function useDisabledDriverActions(part: ServerConfigurationFormPart, dialogs: Pick<CommonDialogService, 'open'>) {
  const translate = useTranslate();
  const { configurationSession, editor } = part;
  const { registry } = configurationSession.effectSession;

  function canEdit() {
    return configurationSession.active && editor.isActive && !editor.current.saving;
  }

  function selectDriver(id: string) {
    if (canEdit() && !editor.current.draft.serverConfig.disabledDrivers?.includes(id)) {
      editor.toggleServerValue('disabledDrivers', id, true);
    }
  }

  async function removeDriver(id: string) {
    if (!canEdit()) {
      return;
    }

    const { baseline, draft } = editor.current;

    if (!draft.serverConfig.disabledDrivers?.includes(id)) {
      return;
    }

    const catalog = registry.get(driverCatalogState);
    const driver = catalog && registry.get(catalog.driver(id))?.payload;

    if (!catalog || !driver) {
      return;
    }

    const revision = editor.fieldRevision('disabledDrivers');
    const epoch = registry.get(catalog.clearRevision);

    if (driver.embedded && !driver.safeEmbeddedDriver && baseline.serverConfig.disabledDrivers?.includes(id)) {
      const { status } = await dialogs.open(ConfirmationDialog, {
        title: 'ui_security_warning',
        message: translate('administration_disabled_drivers_enable_unsafe_driver_message', undefined, { driverName: driver.name || id }),
        confirmActionText: 'ui_enable',
        icon: '/icons/preload/warning_icon.svg',
        bigIcon: true,
        size: 'medium',
      });

      if (status !== DialogueStateResult.Resolved) {
        return;
      }
    }

    if (
      canEdit() &&
      registry.get(driverCatalogState) === catalog &&
      registry.get(catalog.clearRevision) === epoch &&
      registry.get(catalog.driver(id))?.payload === driver
    ) {
      editor.toggleServerValue('disabledDrivers', id, false, revision);
    }
  }

  return { selectDriver, removeDriver };
}
