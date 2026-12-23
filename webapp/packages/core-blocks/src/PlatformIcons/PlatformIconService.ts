/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */
import { type IReactionDisposer, reaction } from 'mobx';

import { Bootstrap, injectable } from '@cloudbeaver/core-di';
import { ThemeService } from '@cloudbeaver/core-theming';
import { GlobalConstants } from '@cloudbeaver/core-utils';

declare const _PLATFORM_ICONS_: Record<string, string> | undefined;

export type IconElement = HTMLImageElement | SVGImageElement;

const icons = typeof _PLATFORM_ICONS_ === 'undefined' ? {} : _PLATFORM_ICONS_;
const iconAttribute = 'data-platform-icon';
const svgIconSelector = `image[${iconAttribute}]`;

function getPlatformIconAsset(url: string): string | undefined {
  const prefix = GlobalConstants.absoluteUrl('platform:/plugin') + '/';

  if (!url.startsWith(prefix)) {
    return undefined;
  }

  const path = url.slice(prefix.length);
  const stem = path.replace(/\.(svg|png)$/, '');

  // An extensionless entry serves both SVG and legacy PNG requests.
  return stem !== path ? (icons[path] ?? icons[stem]) : undefined;
}

@injectable(() => [ThemeService])
export class PlatformIconService extends Bootstrap {
  private readonly supportsLightDark = CSS.supports('fill', 'light-dark(black, white)');
  private readonly serverUrls = new WeakMap<IconElement, string>();
  private disposeReaction?: IReactionDisposer;

  constructor(private readonly themeService: ThemeService) {
    super();
  }

  override register(): void {
    this.disposeReaction = reaction(
      () => this.themeService.currentTheme?.type,
      () => this.applySvgTheme(document.querySelectorAll<SVGImageElement>(svgIconSelector)),
    );
  }

  override dispose(): void {
    this.disposeReaction?.();
  }

  setIcon(image: IconElement, url: string): void {
    if (this.serverUrls.get(image) === url) {
      return;
    }

    const asset = this.supportsLightDark && getPlatformIconAsset(url);

    if (typeof asset !== 'string') {
      this.setServerIcon(image, url);
      return;
    }

    this.serverUrls.set(image, url);
    image.addEventListener('error', this.useServerIcon, { once: true });

    let source = GlobalConstants.absoluteRootUrl(asset);

    if (image instanceof SVGImageElement) {
      image.setAttribute(iconAttribute, '');
      source += '#' + this.scheme;
    }

    this.setSource(image, source);
  }

  async waitForIcons(root: ParentNode): Promise<void> {
    const images = root.querySelectorAll<SVGImageElement>(svgIconSelector);
    const pending = new Map<string, Promise<void>>();

    // HTMLImageElement.decode() also works in browsers without SVGImageElement.decode().
    function decode(url: string): Promise<void> {
      let result = pending.get(url);

      if (!result) {
        const icon = new Image();
        icon.src = url;
        result = icon.decode();
        pending.set(url, result);
      }

      return result;
    }

    await Promise.all(Array.from(images, image => decode(image.href.baseVal).catch(() => this.fallback(image))));

    // Detached export nodes miss theme changes while their icons are loading.
    this.applySvgTheme(images);
  }

  clearIcon(image: IconElement): void {
    this.serverUrls.delete(image);
    image.removeEventListener('error', this.useServerIcon);
    image.removeAttribute(iconAttribute);
  }

  private get scheme() {
    return this.themeService.currentTheme?.type ?? 'light';
  }

  private readonly useServerIcon = (event: Event) => {
    this.fallback(event.currentTarget as IconElement);
  };

  private fallback(image: IconElement): void {
    const url = this.serverUrls.get(image);

    if (url) {
      this.setServerIcon(image, url);
    }
  }

  private setServerIcon(image: IconElement, url: string): void {
    this.clearIcon(image);
    this.setSource(image, url);
  }

  private applySvgTheme(images: Iterable<SVGImageElement>): void {
    const scheme = this.scheme;

    for (const image of images) {
      if (image.hasAttribute(iconAttribute)) {
        const source = image.href.baseVal.split('#')[0] + '#' + scheme;
        this.setSource(image, source);
      }
    }
  }

  private setSource(image: IconElement, url: string): void {
    if (image instanceof HTMLImageElement) {
      image.src = url;
    } else if (image.href.baseVal !== url) {
      image.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url);
    }
  }
}
