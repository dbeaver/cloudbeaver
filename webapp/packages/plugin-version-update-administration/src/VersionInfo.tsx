/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { observer } from 'mobx-react-lite';
import ReactMarkdown from 'react-markdown';

import { Container, ExceptionMessage, Group, GroupItem, GroupTitle, Loader, s, useS, useTranslate } from '@cloudbeaver/core-blocks';
import { useReleaseCatalog } from '@cloudbeaver/core-version';

import styles from './VersionInfo.module.css';

interface Props {
  item: string;
}

export function createVersionInfo(
  useTranslation: typeof useTranslate = useTranslate,
  useStyles: (styleSource: typeof styles) => typeof styles = useS,
): React.FC<Props> {
  return observer<Props>(function VersionInfo({ item }) {
    const translate = useTranslation();
    const style = useStyles(styles);
    const { catalog, loading, error, retry } = useReleaseCatalog();
    const version = catalog?.get(item);

    if (error) {
      return <ExceptionMessage exception={error} inline onRetry={retry} />;
    }

    if (loading) {
      return <Loader inline />;
    }

    return (
      <Container wrap gap overflow large>
        <Group className={s(style, { group: true })} gap overflow>
          <GroupTitle>{version ? `Release notes ${version.number} - ${version.date}` : translate('version_update_version_no_info')}</GroupTitle>
          {version && (
            <GroupItem>
              <ReactMarkdown
                components={{
                  p: ({ node, ...props }) => <p className="tw:mb-4" {...props} />,
                  ul: ({ node, ...props }) => <ul className="tw:[&_ul_li]:ml-7 tw:list-disc tw:[&_ul]:list-[circle]" {...props} />,
                  ol: ({ node, ...props }) => <ol className="tw:[&_ol_li]:ml-7 tw:list-decimal" {...props} />,
                  li: ({ node, ...props }) => <li className="tw:ml-4 tw:[&+&]:mt-1" {...props} />,
                }}
              >
                {version.releaseNotes}
              </ReactMarkdown>
            </GroupItem>
          )}
        </Group>
      </Container>
    );
  });
}

export const VersionInfo = createVersionInfo();
