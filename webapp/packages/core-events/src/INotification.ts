/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

export interface IProcessNotificationSnapshot {
  readonly error: Error | null;
  readonly title: string;
  readonly status: ENotificationType;
  readonly message: string | null;
}

export interface IProcessNotificationState extends IProcessNotificationSnapshot {
  readonly subscribe?: (listener: () => void) => () => void;
  readonly getSnapshot?: () => IProcessNotificationSnapshot;
  init: (title: string, message?: string) => void;
  resolve: (title: string, message?: string) => void;
  reject: (error: Error, title?: string, message?: string) => void;
  setMessage: (message: string | null) => void;
}

export enum ENotificationType {
  Info = 'Info',
  Error = 'Error',
  Success = 'Success',
  Loading = 'Loading',
  Custom = ' Custom',
}

export interface INotificationExtraProps<T = never> {
  source?: T;
}

export interface INotificationProcessExtraProps<T = never> extends INotificationExtraProps<T> {
  state?: IProcessNotificationState;
}

export interface IProcessNotificationContainer<TProps extends INotificationExtraProps<any>> {
  controller: IProcessNotificationState;
  notification: INotification<TProps>;
}

export type NotificationComponentProps<TProps extends INotificationExtraProps<any> = INotificationExtraProps> = TProps & {
  notification: INotification<TProps>;
};

export type NotificationComponent<TProps extends INotificationExtraProps<any> = INotificationExtraProps> = React.FunctionComponent<
  NotificationComponentProps<TProps>
>;

export interface INotification<TProps extends INotificationExtraProps<any> = INotificationExtraProps> {
  readonly id: number;
  readonly uuid?: string;
  type: ENotificationType;
  title: string;
  message?: string;
  timestamp: number;
  details?: string | Error | null;
  autoClose?: boolean;
  persistent?: boolean;
  state: { deleteDelay: number };
  isSilent: boolean;
  extraProps: TProps;
  customComponent?: () => NotificationComponent<TProps>;
  close: (delayDeleting?: boolean) => void;
  showDetails: () => void;
}

export interface INotificationOptions<TProps extends INotificationExtraProps<any> = INotificationExtraProps> {
  title: string;
  uuid?: string;
  message?: string;
  details?: string | Error | null;
  isSilent?: boolean;
  autoClose?: boolean;
  persistent?: boolean;
  extraProps?: TProps;
  timestamp?: number;
  onClose?: (delayDeleting?: boolean) => void;
  customComponent?: () => NotificationComponent<TProps>;
}
