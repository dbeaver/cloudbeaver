/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useTranslate } from '@cloudbeaver/core-blocks';
import { Button } from '@dbeaver/ui-kit';
import { useAtomValue } from '@effect/atom-react';
import type { ServerConfigurationFormState } from './ServerConfigurationFormState.js';
import { useConfigurationEditor } from './useConfigurationEditor.js';

export function ServerConfigurationStatus({ form, onRetry }: { form: ServerConfigurationFormState; onRetry: () => void }): React.JSX.Element | null {
  const { editor, configuration } = form;
  const editing = useConfigurationEditor(editor);
  const query = useAtomValue(configuration.query);
  const write = useAtomValue(configuration.write);
  const translate = useTranslate();

  function refresh() {
    if (form.current) {
      configuration.effectSession.registry.refresh(configuration.query);
    }
  }

  if (editing.saving) {
    return <div role="status">{translate('administration_configuration_saving')}</div>;
  }

  if (editing.pending && editing.progress) {
    const progress = [editing.progress.navigator, editing.progress.configuration];

    if (progress.some(step => step?._tag === 'Uncertain')) {
      return <div role="alert">{translate('administration_configuration_write_uncertain')}</div>;
    }

    if (progress.some(step => step?._tag === 'RefreshFailed')) {
      return (
        <div role="alert" className="tw:flex tw:items-center tw:gap-2">
          <span>{translate('administration_configuration_partial_refresh_failed')}</span>
          <Button type="button" variant="secondary" onClick={onRetry}>
            {translate('ui_processing_retry')}
          </Button>
        </div>
      );
    }

    if (editing.exception) {
      return <div role="alert">{translate('administration_configuration_wizard_configuration_save_error')}</div>;
    }
  }

  if (write.waiting) {
    return <div role="status">{translate('administration_configuration_saving')}</div>;
  }

  if (query.waiting) {
    return (
      <div role="status">
        {translate(query._tag === 'Initial' ? 'administration_configuration_loading' : 'administration_configuration_refreshing')}
      </div>
    );
  }

  if (write._tag === 'Failure') {
    return <div role="alert">{translate('administration_configuration_wizard_configuration_save_error')}</div>;
  }

  if (query._tag !== 'Failure') {
    return null;
  }

  const saved = write._tag === 'Success' && write.value._tag === 'RefreshFailed';

  return (
    <div role="alert" className="tw:flex tw:items-center tw:gap-2">
      <span>{translate(saved ? 'administration_configuration_saved_refresh_failed' : 'administration_configuration_load_failed')}</span>
      <Button type="button" variant="secondary" onClick={refresh}>
        {translate('ui_processing_retry')}
      </Button>
    </div>
  );
}
