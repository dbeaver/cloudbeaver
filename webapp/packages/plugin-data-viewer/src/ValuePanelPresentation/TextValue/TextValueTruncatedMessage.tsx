/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';

import { Button, Container, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { isResultSetContentValue } from '@dbeaver/result-set-api';
import { bytesToSize } from '@cloudbeaver/core-utils';
import { isNotNullDefined } from '@dbeaver/js-helpers';

import { isResultSetBlobValue } from '../../DatabaseDataModel/Actions/ResultSet/isResultSetBlobValue.js';
import { ResultSetDataContentAction } from '../../DatabaseDataModel/Actions/ResultSet/ResultSetDataContentAction.js';
import type { IDatabaseDataModel } from '../../DatabaseDataModel/IDatabaseDataModel.js';
import { ResultSetDataSource } from '../../ResultSet/ResultSetDataSource.js';
import { useDatabaseLoading } from '../../TableViewer/useDatabaseLoading.js';
import { QuotaPlaceholder } from '../QuotaPlaceholder.js';
import { MAX_BLOB_PREVIEW_SIZE } from './MAX_BLOB_PREVIEW_SIZE.js';
import { IDatabaseDataFormatAction } from '../../DatabaseDataModel/Actions/IDatabaseDataFormatAction.js';
import type { IGridDataKey } from '../../DatabaseDataModel/Actions/Grid/IGridDataKey.js';

interface Props {
  resultIndex: number;
  model: IDatabaseDataModel<ResultSetDataSource>;
  elementKey: IGridDataKey;
}

export const TextValueTruncatedMessage = observer<Props>(function TextValueTruncatedMessage({ model, resultIndex, elementKey }) {
  const translate = useTranslate();
  const loading = useDatabaseLoading(model);
  const notificationService = useService(NotificationService);
  const contentAction = model.source.getAction(resultIndex, ResultSetDataContentAction);
  const formatAction = model.source.getAction(resultIndex, IDatabaseDataFormatAction);
  const holder = formatAction.get(elementKey);
  let isTruncated = contentAction.isTextTruncated(holder);
  const isCacheLoaded = !!contentAction.retrieveFullTextFromCache(elementKey);
  const limitInfo = contentAction.getLimitInfo(holder);

  if (isResultSetBlobValue(holder.value)) {
    isTruncated ||= holder.value.blob.size > (limitInfo?.limit ?? MAX_BLOB_PREVIEW_SIZE);
  }

  if (!isTruncated || isCacheLoaded) {
    return null;
  }

  const isTextColumn = formatAction.isText(holder);
  const valueSize =
    isResultSetContentValue(holder.value) && isNotNullDefined(holder.value.contentLength) ? bytesToSize(holder.value.contentLength) : undefined;

  async function pasteFullText() {
    try {
      await contentAction.getFileFullText(elementKey);
    } catch (exception) {
      notificationService.logException(exception as any, 'data_viewer_presentation_value_content_paste_error');
    }
  }

  return (
    <QuotaPlaceholder model={model} resultIndex={resultIndex} holder={holder} keepSize>
      {isTextColumn && (
        <Container keepSize>
          <Button variant="secondary" disabled={loading} onClick={pasteFullText}>
            {`${translate('ui_show_more')} (${valueSize})`}
          </Button>
        </Container>
      )}
    </QuotaPlaceholder>
  );
});
