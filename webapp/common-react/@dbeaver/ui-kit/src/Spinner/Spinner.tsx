import clsx from 'clsx';
import { createContext, useContext } from 'react';
import './Spinner.css';
import type { ControlSize } from '../types/controls.js';

export interface SpinnerProps {
  active?: boolean;
  className?: string;
  size?: ControlSize;
}

export const SpinnerSkeletonContext = createContext(false);

export function Spinner({ className, size, active = true }: SpinnerProps) {
  const skeleton = useContext(SpinnerSkeletonContext);

  if (!active) {
    return null;
  }

  return (
    <span className={clsx('dbv-kit-spinner', size && `dbv-kit-spinner--${size}`, className)}>
      {skeleton ? (
        <span aria-hidden="true" className="dbv-kit-spinner__skeleton" />
      ) : (
        <svg className="dbv-kit-spinner__svg" viewBox="11 11 22 22">
          <circle className="dbv-kit-spinner__circle" cx="22" cy="22" r="9" fill="none"></circle>
        </svg>
      )}
    </span>
  );
}
