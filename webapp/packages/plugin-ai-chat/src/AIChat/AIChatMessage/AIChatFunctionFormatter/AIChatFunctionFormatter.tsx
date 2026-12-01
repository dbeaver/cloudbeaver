/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';

import { Expandable, Link, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { NotificationService } from '@cloudbeaver/core-events';
import { AiFunctionType } from '@cloudbeaver/core-sdk';

import { UnstyledButton } from '@dbeaver/ui-kit';

import type { IAIFunctionMessage } from '../AIChatMessagesResource.js';
import { AIChatFunctionRegistryService } from '../../../AIChatFunctionRegistryService.js';
import { AIChatFunctionCalls } from './AIChatFunctionCalls.js';

interface Props {
  message: IAIFunctionMessage;
}

export const AIChatFunctionFormatter = observer<Props>(function AIChatFunctionFormatter({ message }) {
  const translate = useTranslate();
  const aiChatFunctionRegistryService = useService(AIChatFunctionRegistryService);
  const notificationService = useService(NotificationService);

  if (message.functionResult.type !== AiFunctionType.Action) {
    const func = aiChatFunctionRegistryService.getFunction(message.functionCall.functionName);
    const name = func?.name || message.functionCall.functionName;
    const value = message.functionResult.value;
    const hasContent = Array.isArray(value?.data?.content) && typeof value?.text === 'string';
    const displayValue = hasContent ? value.text : value;
    const resultValue = typeof displayValue === 'string' ? displayValue : JSON.stringify(displayValue, null, 2);

    return (
      <div className="tw:my-2">
        <Expandable
          className="tw:!p-0"
          label={
            <div className="tw:text-sm tw:flex tw:items-center tw:gap-2 tw:text-(--theme-text-hint-on-light) tw:truncate">
              <span className="tw:text-xs">{hasContent && value.data.isError ? '✗' : '✓'}</span>
              <span className="tw:truncate" title={func?.description}>
                {name}
              </span>
            </div>
          }
        >
          <AIChatFunctionCalls calls={[message.functionCall]}>
            <div className="tw:flex tw:flex-col tw:gap-1 tw:pt-2 tw:text-(--theme-text-hint-on-light)">
              <div className="tw:uppercase tw:text-xs tw:tracking-wider tw:mb-1">{translate('plugin_ai_chat_function_result')}</div>
              <div className="tw:max-h-80 tw:overflow-auto tw:whitespace-pre-wrap tw:break-words tw:text-xs">{resultValue}</div>
            </div>
          </AIChatFunctionCalls>
        </Expandable>
      </div>
    );
  }

  function executeFunction(functionName: string, params: unknown) {
    try {
      aiChatFunctionRegistryService.executeFunction(functionName, params);
    } catch (exception: any) {
      notificationService.logException(exception, 'plugin_ai_chat_function_execution_fail');
    }
  }

  return (
    <div className="tw:overflow-x-auto tw:my-2">
      <UnstyledButton
        className="tw:max-w-max"
        render={<Link />}
        onClick={() => executeFunction(message.functionCall.functionName, message.functionResult.value)}
      >
        {aiChatFunctionRegistryService.getActionLabel(message.functionCall.functionName, message.functionResult.value, translate)}
      </UnstyledButton>
    </div>
  );
});
