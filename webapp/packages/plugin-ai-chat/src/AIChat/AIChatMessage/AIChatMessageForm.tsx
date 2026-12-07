/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { observer } from 'mobx-react-lite';
import { Suspense, useContext, useRef, useState, type PropsWithChildren } from 'react';

import { ActionIconButton, AutoResizeTextarea, Form, Placeholder, s, useExecutor, useS, useStateDelay, useTranslate } from '@cloudbeaver/core-blocks';
import { useService } from '@cloudbeaver/core-di';
import { getOS, OperatingSystem } from '@cloudbeaver/core-utils';
import { NotificationService } from '@cloudbeaver/core-events';
import { Command, Spinner } from '@dbeaver/ui-kit';

import { AIChatConversationsService } from '../AIChatConversation/AIChatConversationsService.js';
import { AIChatContext } from '../AIChatContext.js';
import { AIChatInputService } from '../AIChatInput/AIChatInputService.js';
import { useAIChatInput } from '../AIChatInput/useAIChatInput.js';
import { AIChatAttachmentsButton } from '../../AIChatAttachments/AIChatAttachmentsButton.js';
import classes from './AIChatMessageForm.module.css';

interface Props {
  currentConversationId: string | null;
}

export const AIChatMessageForm = observer<PropsWithChildren<Props>>(function AIChatMessageForm({ currentConversationId, children }) {
  const styles = useS(classes);
  const translate = useTranslate();
  const context = useContext(AIChatContext);
  const notificationService = useService(NotificationService);
  const aiChatConversationsService = useService(AIChatConversationsService);
  const aiChatInputService = useService(AIChatInputService);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [cancelling, setCancelling] = useState(false);
  const { input, dragHandlers, onPaste } = useAIChatInput({
    conversationId: currentConversationId,
    connectionKey: context.connectionKey,
    textareaRef,
  });

  const state = aiChatInputService.getState(input);
  const processing = aiChatConversationsService.processing;
  const sending = state.submitting && !processing;
  const delayedSending = useStateDelay(sending, sending ? 250 : 0);
  const showSending = sending && delayedSending;

  useExecutor({
    executor: aiChatConversationsService.onNewConversation,
    handlers: [
      ({ stage }) => {
        if (stage === 'after') {
          textareaRef.current?.focus();
        }
      },
    ],
  });

  async function sendMessage() {
    try {
      const prompt = state.prompt;
      const message = await aiChatInputService.submit(input, prompt);

      if (message && state.prompt === prompt) {
        state.setPrompt('');
      }
    } catch (exception: any) {
      notificationService.logException(exception, 'plugin_ai_chat_send_message_error');
    }
  }

  async function cancel() {
    if (currentConversationId) {
      setCancelling(true);

      try {
        await aiChatConversationsService.cancelConversation(currentConversationId);
      } catch (exception: any) {
        notificationService.logException(exception, 'plugin_ai_chat_conversation_cancel_failed');
      } finally {
        setCancelling(false);
      }
    }
  }

  function getPlaceholder() {
    const OS = getOS();
    const symbol = OS === OperatingSystem.macOS ? '⌘' : 'Ctrl';

    return translate('plugin_ai_chat_submit_message_placeholder', undefined, { symbol });
  }

  const disabled = context.disabled || !aiChatInputService.canSubmit(input, state.prompt);
  const stopLabel = translate(cancelling ? 'plugin_ai_chat_conversation_cancelling' : 'ui_processing_stop');

  return (
    <div className={s(styles, { container: true })}>
      <Form
        className="tw:flex tw:items-end tw:gap-2"
        disableEnterSubmit={disabled || cancelling}
        contents
        onSubmit={processing ? cancel : sendMessage}
      >
        <div {...dragHandlers} className={s(styles, { textareaContainer: true }, 'tw:relative')}>
          <Suspense fallback={null}>
            <Placeholder container={aiChatInputService.beforeInput} input={input} />
          </Suspense>
          <AutoResizeTextarea
            ref={textareaRef}
            writingsuggestions="false"
            className={s(styles, { textarea: true })}
            placeholder={getPlaceholder()}
            value={state.prompt}
            readOnly={processing}
            autoFocus
            onChange={value => state.setPrompt(value)}
            onPaste={context.disabled ? undefined : onPaste}
          />
          <Suspense fallback={null}>
            <Placeholder container={aiChatInputService.dragPreview} input={input} />
          </Suspense>
          <div className={s(styles, { actions: true })}>
            <AIChatAttachmentsButton input={input} />
            {processing && (
              <Command
                className="tw:cursor-pointer tw:w-10 tw:h-10 tw:bg-[var(--theme-primary)] tw:rounded-md tw:flex tw:items-center tw:justify-center tw:focus:opacity-80 tw:hover:opacity-80 tw:transition-opacity tw:aria-disabled:cursor-default tw:aria-disabled:opacity-50"
                aria-label={stopLabel}
                title={stopLabel}
                disabled={cancelling}
                accessibleWhenDisabled
                onClick={cancel}
              >
                <div className="tw:w-3 tw:h-3 tw:bg-[var(--theme-surface)] tw:rounded-xs" />
              </Command>
            )}
            {showSending && (
              <span className={s(styles, { sendSpinner: true })} aria-hidden="true">
                <Spinner size="small" />
              </span>
            )}
            {!processing && !showSending && (
              <ActionIconButton
                name="/icons/send.svg"
                aria-label={translate('plugin_ai_chat_send_message')}
                disabled={disabled}
                type="button"
                img
                onClick={sendMessage}
              />
            )}
          </div>
        </div>
      </Form>
      <span className="tw:sr-only" role="status">
        {showSending && translate('plugin_ai_chat_sending_message')}
      </span>
      {children}
    </div>
  );
});
