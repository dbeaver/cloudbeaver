/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import { useMemo, useSyncExternalStore } from 'react';

import { ActionIconButton, Button, Container, Fill, Loader, s, useS, useSuspense, useTranslate } from '@cloudbeaver/core-blocks';
import { type TabContainerPanelComponent, useTabLocalState } from '@cloudbeaver/core-ui';
import { blobToBase64, bytesToSize, throttle } from '@cloudbeaver/core-utils';
import { isResultSetContentValue } from '@dbeaver/result-set-api';

import { PresentationValue } from '../../DatabaseDataModel/PresentationValue.js';
import { isResultSetDataModel } from '../../ResultSet/isResultSetDataModel.js';
import { useDatabaseLoading } from '../../TableViewer/useDatabaseLoading.js';
import type { IDataValuePanelProps } from '../../TableViewer/ValuePanel/DataValuePanelService.js';
import { QuotaPlaceholder } from '../QuotaPlaceholder.js';
import styles from './ImageValuePresentation.module.css';
import { useValuePanelImageValue } from './useValuePanelImageValue.js';
import type { IResultSetValue } from '../../DatabaseDataModel/Actions/ResultSet/ResultSetFormatAction.js';
import type { IGridDataKey } from '../../DatabaseDataModel/Actions/Grid/IGridDataKey.js';
import type { IDatabaseValueHolder } from '../../DatabaseDataModel/Actions/IDatabaseValueHolder.js';
import { ImageRenderer } from './ImageRenderer.js';

export const ImageValuePresentation: TabContainerPanelComponent<IDataValuePanelProps> = observer(function ImageValuePresentation({
  model: unknownModel,
  resultIndex,
}) {
  const model = unknownModel as any;

  if (!isResultSetDataModel(model)) {
    throw new Error('ImageValuePresentation can be used only with ResultSetDataSource');
  }

  const translate = useTranslate();
  const suspense = useSuspense();
  const style = useS(styles);
  const stretchPreference = useTabLocalState(() => new PresentationValue<boolean>(false));
  const stretch = useSyncExternalStore(stretchPreference.subscribe, stretchPreference.getSnapshot, stretchPreference.getSnapshot);

  const data = useValuePanelImageValue({ model, resultIndex });
  const loading = useDatabaseLoading(model);
  const valueSize = bytesToSize(isResultSetContentValue(data.cellValue) ? (data.cellValue.contentLength ?? 0) : 0);
  const isTruncatedMessageDisplay = !!data.truncated && !data.src;
  const isDownloadable =
    isTruncatedMessageDisplay &&
    !!data.selectedCell &&
    data.contentAction.isDownloadable(data.cellHolder as IDatabaseValueHolder<IGridDataKey, IResultSetValue>);

  const isCacheDownloading = isDownloadable && data.contentAction.isLoading(data.selectedCell);
  const debouncedDownload = useMemo(() => throttle(() => data.download(), 1000, false), []);
  const srcGetter = suspense.observedValue(
    'src',
    () => data.src,
    async src => {
      if (src instanceof Blob) {
        return await blobToBase64(src);
      }

      return src;
    },
  );

  function imageContextMenuHandler(event: React.MouseEvent<HTMLImageElement>) {
    if (!data.canSave) {
      event.preventDefault();
    }
  }

  return (
    <Container vertical>
      <Container fill overflow center>
        <Loader suspense>
          {data.src && <ImageRenderer srcGetter={srcGetter} className={s(style, { img: true, stretch })} onContextMenu={imageContextMenuHandler} />}
          {isTruncatedMessageDisplay && (
            <QuotaPlaceholder model={data.model} resultIndex={data.resultIndex} holder={data.cellHolder}>
              {isDownloadable && (
                <Button variant="secondary" disabled={loading} loading={isCacheDownloading} loader onClick={data.loadFullImage}>
                  {`${translate('ui_view')} (${valueSize})`}
                </Button>
              )}
            </QuotaPlaceholder>
          )}
        </Loader>
      </Container>
      <Container gap dense keepSize>
        <Container keepSize flexStart noWrap>
          {data.canSave && (
            <ActionIconButton title={translate('ui_download')} name="/icons/export.svg" disabled={loading} img onClick={debouncedDownload} />
          )}
          {data.canUpload && (
            <ActionIconButton title={translate('ui_upload')} name="/icons/import.svg" disabled={loading} img onClick={data.upload} />
          )}
        </Container>
        <Fill />
        <Container keepSize flexEnd>
          <ActionIconButton
            title={translate(stretch ? 'data_viewer_presentation_value_image_original_size' : 'data_viewer_presentation_value_image_fit')}
            name={stretch ? 'img-original-size' : 'img-fit-size'}
            onClick={() => stretchPreference.set(!stretchPreference.getSnapshot())}
          />
        </Container>
      </Container>
    </Container>
  );
});
