/*
 * CloudBeaver - Cloud Database Manager
 * Copyright (C) 2020-2026 DBeaver Corp and others
 *
 * Licensed under the Apache License, Version 2.0.
 * you may not use this file except in compliance with the License.
 */

const SPRITE_SIZE = 20;
const ROTATIONS = 20;
const MOUSE_RADIUS = 300;
const RADII = [3, 5, 7, 9];

export function createSnowflakeSprites(): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = ROTATIONS * SPRITE_SIZE;
  canvas.height = RADII.length * SPRITE_SIZE;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    return null;
  }

  // Six identical arms repeat every 60 degrees, so only cache one sixth of a turn.
  const sector = Math.PI / 3;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#87caff';

  for (const [row, radius] of RADII.entries()) {
    ctx.lineWidth = 1 + radius / 16;

    for (let frame = 0; frame < ROTATIONS; frame++) {
      ctx.save();
      ctx.translate((frame + 0.5) * SPRITE_SIZE, (row + 0.5) * SPRITE_SIZE);
      ctx.rotate((frame * sector) / ROTATIONS);
      ctx.beginPath();

      for (let arm = 0; arm < 6; arm++) {
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -radius);

        if (radius >= 7) {
          ctx.moveTo(-radius * 0.3, -radius * 0.8);
          ctx.lineTo(0, -radius * 0.5);
          ctx.lineTo(radius * 0.3, -radius * 0.8);
        }

        ctx.rotate(sector);
      }

      ctx.stroke();
      ctx.restore();
    }
  }

  return canvas;
}

export class Snowflake {
  private readonly layer = Math.floor(Math.random() * RADII.length);
  private readonly speed = 24 + this.layer * 12 + Math.random() * 12;
  private readonly opacity = 0.3 + this.layer * 0.12 + Math.random() * 0.15;
  private readonly spin = (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 10);
  private rotation = Math.random() * ROTATIONS;
  private phase = Math.random() * Math.PI * 2;
  private velocityX = 0;
  private velocityY = 0;
  private visibility = 0;

  constructor(
    public x: number,
    public y: number,
  ) {}

  update(seconds: number, width: number, height: number, mouse: MouseEvent | null): void {
    this.phase += seconds * this.speed * 0.02;
    this.rotation = (this.rotation + seconds * this.spin + ROTATIONS) % ROTATIONS;
    this.visibility = Math.min(1, this.visibility + seconds);

    if (mouse) {
      const dx = mouse.clientX - this.x;
      const dy = mouse.clientY - this.y;
      const distanceSquared = dx * dx + dy * dy;

      if (distanceSquared < MOUSE_RADIUS * MOUSE_RADIUS) {
        const pull = (seconds * 36000) / (distanceSquared + 900);
        this.velocityX += dx * pull;
        this.velocityY += dy * pull;
      }
    }

    const damping = Math.exp(-3 * seconds);
    this.velocityX *= damping;
    this.velocityY *= damping;
    this.x += (Math.sin(this.phase) * 16 + this.velocityX) * seconds;
    this.y += (this.speed + this.velocityY) * seconds;

    if (this.y > height + SPRITE_SIZE) {
      this.y = -SPRITE_SIZE;
      this.x = Math.random() * width;
    }

    if (this.x < -SPRITE_SIZE || this.x > width + SPRITE_SIZE) {
      this.x = this.x < 0 ? width + SPRITE_SIZE : -SPRITE_SIZE;
    }
  }

  draw(ctx: CanvasRenderingContext2D, sprites: HTMLCanvasElement, opacity: number): void {
    ctx.globalAlpha = this.opacity * this.visibility * opacity;
    ctx.drawImage(
      sprites,
      Math.floor(this.rotation) * SPRITE_SIZE,
      this.layer * SPRITE_SIZE,
      SPRITE_SIZE,
      SPRITE_SIZE,
      this.x - SPRITE_SIZE / 2,
      this.y - SPRITE_SIZE / 2,
      SPRITE_SIZE,
      SPRITE_SIZE,
    );
  }
}
