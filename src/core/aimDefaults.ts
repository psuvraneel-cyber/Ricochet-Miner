export type AimMode = 'slingshot' | 'direct';

/**
 * v1.1: touch-to-aim (tap or drag toward the target, release to fire) on every device.
 * Slingshot remains an opt-in setting; its drag-down cancel made tap / drag-toward-target do
 * nothing on phones while the tutorial showed exactly that gesture.
 */
export function getDefaultAimMode(): AimMode {
  return 'direct';
}
