/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

import { injectable } from '@cloudbeaver/core-di';
import { Executor, type IExecutor } from '@cloudbeaver/core-executor';
import { DetailsError, GQLError } from '@cloudbeaver/core-sdk';
import { errorOf, OrderedMap } from '@cloudbeaver/core-utils';

import { EventsSettingsService } from './EventsSettingsService.js';
import {
  ENotificationType,
  type INotification,
  type INotificationExtraProps,
  type INotificationOptions,
  type INotificationProcessExtraProps,
  type IProcessNotificationContainer,
  type NotificationComponent,
} from './INotification.js';
import { ProcessNotificationController } from './ProcessNotificationController.js';

export const DELAY_DELETING = 1000;
const TIMESTAMP_DIFFERENCE_THRESHOLD = 100;

@injectable(() => [EventsSettingsService])
export class NotificationService {
  readonly notificationList = new OrderedMap<number, INotification<any>>(item => item.id);
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();
  private retired = false;
  readonly subscribe = this.notificationList.subscribe;
  readonly getSnapshot = this.notificationList.getSnapshot;
  readonly closeTask: IExecutor<number>;
  private notificationNextId: number;

  get visibleNotifications(): Array<INotification<any>> {
    return this.notificationList.values.filter(notification => !notification.isSilent);
  }

  constructor(private readonly eventsSettingsService: EventsSettingsService) {
    this.closeTask = new Executor();
    this.notificationNextId = 0;
  }

  notify<TProps extends INotificationExtraProps<any> = INotificationExtraProps>(
    options: INotificationOptions<TProps>,
    type: ENotificationType,
  ): INotification<TProps> {
    const current = this.notificationList.values;

    if (!this.retired && options.persistent) {
      const persistentNotifications = current.filter(value => value.persistent);

      const maxPersistentAllow = this.eventsSettingsService.maxPersistentAllow;

      if (persistentNotifications.length >= maxPersistentAllow) {
        throw new Error(`You cannot create more than ${maxPersistentAllow} persistent notification`);
      }
    }

    if (options.details !== undefined) {
      const currentTime = options.timestamp || Date.now();
      const previousNotification = current.findLast(notification => notification.details === options.details);

      if (previousNotification) {
        if (currentTime - previousNotification.timestamp < TIMESTAMP_DIFFERENCE_THRESHOLD) {
          return previousNotification;
        }
      }
    }

    if (options.uuid !== undefined) {
      const notification = current.find(notification => notification.uuid === options.uuid);

      if (notification) {
        return notification;
      }
    }

    const id = this.notificationNextId++;

    const notification: INotification<TProps> = {
      id,
      uuid: options.uuid,
      title: options.title,
      message: options.message,
      details: options.details,
      isSilent: !!options.isSilent,
      customComponent: options.customComponent,
      extraProps: options.extraProps || ({} as TProps),
      autoClose: options.autoClose,
      persistent: options.persistent,
      state: { deleteDelay: 0 },
      timestamp: options.timestamp || Date.now(),
      type,
      close: delayDeleting => {
        if (this.retired) {
          return;
        }

        this.close(id, delayDeleting);
        options.onClose?.(delayDeleting);
      },
      showDetails: this.showDetails.bind(this, id),
    };

    if (this.retired) {
      return notification;
    }

    const next = [...current, notification];
    const transient = next.filter(item => !item.persistent);
    const oldest = transient[0];

    if (oldest && transient.length > this.eventsSettingsService.notificationsPool) {
      this.cancelTimer(oldest.id);
      next.splice(next.indexOf(oldest), 1);
    }

    this.notificationList.bulkRewrite(next);

    return notification;
  }

  customNotification<TProps extends INotificationExtraProps<any> = INotificationExtraProps>(
    component: () => NotificationComponent<TProps>,
    props?: TProps extends any ? TProps : never, // some magic
    options?: INotificationOptions<TProps> & { type?: ENotificationType },
  ): INotification<TProps> {
    return this.notify(
      {
        title: '',
        ...options,
        customComponent: component,
        extraProps: props || ({} as TProps),
      },
      options?.type ?? ENotificationType.Custom,
    );
  }

  processNotification<TProps extends INotificationProcessExtraProps<any> = INotificationExtraProps>(
    component: () => NotificationComponent<TProps>,
    props?: TProps extends any ? TProps : never, // some magic,
    options?: INotificationOptions<TProps>,
  ): IProcessNotificationContainer<TProps> {
    const processController = props?.state || new ProcessNotificationController();

    const notification = this.notify(
      {
        title: '',
        ...options,
        extraProps: { ...props, state: processController } as TProps,
        customComponent: component,
      },
      ENotificationType.Custom,
    );

    processController.init(notification.title, notification.message);

    return { controller: processController, notification };
  }

  logInfo<T extends INotificationExtraProps<any>>(notification: INotificationOptions<T>): INotification<T> {
    return this.notify(notification, ENotificationType.Info);
  }

  logSuccess<T extends INotificationExtraProps<any>>(notification: INotificationOptions<T>): INotification<T> {
    return this.notify(notification, ENotificationType.Success);
  }

  logError<T extends INotificationExtraProps<any>>(notification: INotificationOptions<T>): INotification<T> {
    return this.notify(notification, ENotificationType.Error);
  }

  logException(exception: Error | GQLError | undefined | null, title?: string, message?: string, silent?: boolean): void {
    const errorDetails = errorOf(exception, DetailsError);

    if (!silent) {
      const hasDetails = errorDetails?.hasDetails() ?? false;

      if (hasDetails) {
        if (!title) {
          title = exception?.name;
        }

        if (!message) {
          message = exception?.message;
        }
      }

      this.logError({
        title: title || 'ui_unexpected_error',
        message: message || 'core_blocks_exception_message_error_message',
        details: exception,
        isSilent: silent,
      });
    }
  }

  throwSilently(exception: Error | GQLError | undefined | null): void {
    this.logError({
      title: '',
      details: exception,
      isSilent: true,
    });

    throw exception;
  }

  close(id: number, delayDeleting = true): void {
    if (!this.notificationList.has(id)) {
      return;
    }

    if (delayDeleting) {
      if (this.timers.has(id)) {
        return;
      }

      this.timers.set(
        id,
        setTimeout(() => this.close(id, false), DELAY_DELETING),
      );

      this.notificationList.bulkRewrite(
        this.notificationList.values.map(item => (item.id === id ? { ...item, state: { deleteDelay: DELAY_DELETING } } : item)),
      );

      return;
    }

    this.cancelTimer(id);
    this.notificationList.remove(id);
    void this.closeTask.execute(id);
  }

  updateMessage(id: number, message: string | undefined): void {
    const current = this.notificationList.values;

    if (current.some(item => item.id === id && item.message !== message)) {
      this.notificationList.bulkRewrite(current.map(item => (item.id === id ? { ...item, message } : item)));
    }
  }

  dispose(): void {
    this.retired = true;

    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }

    this.timers.clear();
    this.notificationList.removeAll();
  }

  private cancelTimer(id: number): void {
    const timer = this.timers.get(id);

    if (timer !== undefined) {
      clearTimeout(timer);
    }

    this.timers.delete(id);
  }

  showDetails(id: number): void {
    void id;
  }
}
