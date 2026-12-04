/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { useLayoutEffect } from 'react';

function onTransitionEnd(this: HTMLElement) {
  this.classList.add('app-loading-screen--hidden');
}

export function useAppLoadingScreen(skipWait = false) {
  useLayoutEffect(() => {
    const appLoadingScreen = document.getElementById('app-loading-screen');

    if (!appLoadingScreen) {
      return;
    }

    const { loadingTarget, loadingRoute } = appLoadingScreen.dataset;

    if (loadingTarget) {
      const root = document.getElementById('root');
      const loadingScreen = appLoadingScreen;

      function hideWhenReady() {
        const ready = Array.from(root?.querySelectorAll(`${loadingTarget}, [data-app-loading-error]`) ?? []).some(
          element => element.getClientRects().length > 0 || (element.firstElementChild?.getClientRects().length ?? 0) > 0,
        );
        const awaitingRoute = window.location.hash.split(/[/?]/)[1] === loadingRoute;

        if (!skipWait && awaitingRoute && !ready) {
          return;
        }

        loadingScreen.classList.add('app-loading-screen--hidden');
        observer.disconnect();
        window.removeEventListener('hashchange', hideWhenReady);
      }

      const observer = new MutationObserver(hideWhenReady);

      if (root) {
        observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-app-loading-ready', 'style'] });
      }
      window.addEventListener('hashchange', hideWhenReady);
      hideWhenReady();

      return () => {
        observer.disconnect();
        window.removeEventListener('hashchange', hideWhenReady);
        appLoadingScreen.classList.remove('app-loading-screen--hidden');
      };
    }

    if (appLoadingScreen.classList.contains('app-loading-screen--fade-out')) {
      appLoadingScreen.classList.remove('app-loading-screen--fade-out');
      console.warn('#app-loading-screen already has "app-loading-screen--fade-out" class');
    }

    if (appLoadingScreen.classList.contains('app-loading-screen--hidden')) {
      appLoadingScreen.classList.remove('app-loading-screen--hidden');
      console.warn('#app-loading-screen already has "app-loading-screen--hidden" class');
    }

    appLoadingScreen.addEventListener('transitionend', onTransitionEnd);
    appLoadingScreen.classList.add('app-loading-screen--fade-out');

    return () => {
      appLoadingScreen.removeEventListener('transitionend', onTransitionEnd);
      appLoadingScreen.classList.remove('app-loading-screen--fade-out', 'app-loading-screen--hidden');
    };
  }, [skipWait]);
}
