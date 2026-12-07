/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { Combobox, Container, FieldCheckbox, Link, useTranslate } from '@cloudbeaver/core-blocks';
import type { DataTransferImportSettings } from '@cloudbeaver/core-sdk';

import type { DriverConfiguration } from '@cloudbeaver/core-sdk/effect/connections';

interface Props {
  settings: Readonly<DataTransferImportSettings>;
  driverConfiguration: DriverConfiguration;
  onChange: (settings: DataTransferImportSettings) => void;
}

export function ImportSettingsForm({ settings, driverConfiguration, onChange }: Props): React.JSX.Element {
  const translate = useTranslate();
  const { supportedInsertReplaceMethods, supportsBulkLoad, supportsTransactions } = driverConfiguration;

  return (
    <Container gap parent>
      {supportedInsertReplaceMethods.length > 0 && (
        <div>
          <Combobox
            name="onDuplicateKeyMethod"
            value={settings.onDuplicateKeyMethod}
            items={[...supportedInsertReplaceMethods]}
            keySelector={method => method.id}
            valueSelector={method => method.name}
            titleSelector={method => method.description ?? undefined}
            disabled={settings.useBulkLoad}
            title={translate('plugin_data_import_settings_on_duplicate_key_title')}
            placeholder={translate('plugin_data_import_settings_on_duplicate_key_placeholder')}
            allowClear
            onSelect={onDuplicateKeyMethod => onChange({ onDuplicateKeyMethod })}
          >
            {translate('plugin_data_import_settings_on_duplicate_key')}
          </Combobox>
          <Link className="tw:text-xs" href="https://dbeaver.com/docs/cloudbeaver/Data-Import-and-Replace/" target="_blank">
            {translate('plugin_data_import_settings_on_duplicate_key_help')}
          </Link>
        </div>
      )}

      <Container vertical>
        {supportsBulkLoad && (
          <FieldCheckbox
            title={translate('plugin_data_import_settings_use_bulk_load_title')}
            name="useBulkLoad"
            checked={!!settings.useBulkLoad}
            onChange={useBulkLoad => onChange({ useBulkLoad })}
          >
            {translate('plugin_data_import_settings_use_bulk_load')}
          </FieldCheckbox>
        )}
        {supportsTransactions && (
          <FieldCheckbox
            title={translate('plugin_data_import_settings_use_transactions_title')}
            name="useTransactions"
            checked={!!settings.useTransactions}
            onChange={useTransactions => onChange({ useTransactions })}
          >
            {translate('plugin_data_import_settings_use_transactions')}
          </FieldCheckbox>
        )}
        <FieldCheckbox
          title={translate('plugin_data_import_settings_open_new_connection_title')}
          name="openNewConnection"
          checked={!!settings.openNewConnection}
          onChange={openNewConnection => onChange({ openNewConnection })}
        >
          {translate('plugin_data_import_settings_open_new_connection')}
        </FieldCheckbox>
      </Container>
    </Container>
  );
}
