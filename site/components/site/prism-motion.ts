import type { PointerEvent } from 'react';

function reset({ currentTarget }: PointerEvent<HTMLAnchorElement>) {
  currentTarget.style.removeProperty('--tilt');
}

export const prismMotion = {
  onPointerMove({ currentTarget, pointerType, clientX, clientY }: PointerEvent<HTMLAnchorElement>) {
    if (pointerType === 'touch' || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return;
    const { left, top, width, height } = currentTarget.getBoundingClientRect();
    const pitch = (0.5 - (clientY - top) / height) * 14;
    const yaw = ((clientX - left) / width - 0.5) * 18;
    currentTarget.style.setProperty('--tilt', `rotateX(${pitch}deg) rotateY(${yaw}deg)`);
  },
  onPointerLeave: reset,
  onPointerCancel: reset,
};
