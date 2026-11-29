import { PHYSICS_CONFIG } from '../config/gameConfig';

export const FAN_STEP_DEG = 3.5;
export const FAN_MAX_DEG = 14;

/**
 * Launch angle for the k-th follow-up blade of a volley (k >= 1): blades fan out alternately
 * right/left of the aim line in FAN_STEP_DEG steps, capped at FAN_MAX_DEG and clamped to the
 * legal aim range. k <= 0 (the first blade) keeps the aim angle.
 */
export function volleyFanAngle(baseAngleRad: number, k: number): number {
  if (k <= 0) return baseAngleRad;
  const sign = k % 2 === 1 ? 1 : -1;
  const offsetDeg = Math.min(FAN_MAX_DEG, Math.ceil(k / 2) * FAN_STEP_DEG);
  const minRad = (PHYSICS_CONFIG.MIN_AIM_DEG * Math.PI) / 180;
  const maxRad = (PHYSICS_CONFIG.MAX_AIM_DEG * Math.PI) / 180;
  return Math.max(minRad, Math.min(maxRad, baseAngleRad + (sign * offsetDeg * Math.PI) / 180));
}
