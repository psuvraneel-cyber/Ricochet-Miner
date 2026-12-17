import { describe, expect, it } from 'vitest';
import { FTUE_FOCUS_RUNS, RETENTION_STRIP_MIN_RUNS, firstUpgradeGuide } from '../src/config/gameConfig';
import { TRANSLATIONS } from '../src/i18n/translations';
import { createDefaultSave } from '../src/sdk/SaveManager';

describe('v1.3 first minute', () => {
  it('keeps the HUD focused for runs 1-2 and enables the retention strip from run 2', () => {
    expect(FTUE_FOCUS_RUNS).toBe(2);
    expect(RETENTION_STRIP_MIN_RUNS).toBe(2);
  });

  it('points a brand-new player at Drill Damage on the first summary only', () => {
    const save = createDefaultSave(1);
    expect(firstUpgradeGuide(1, save.upgrades, true)).toBe('damage');
    expect(firstUpgradeGuide(0, save.upgrades, true)).toBeNull(); // mid run 1
    expect(firstUpgradeGuide(2, save.upgrades, true)).toBeNull(); // later summaries
    expect(firstUpgradeGuide(1, save.upgrades, false)).toBeNull(); // can't afford it
    expect(firstUpgradeGuide(1, { ...save.upgrades, bounces: 2 }, true)).toBeNull(); // already upgraded
  });

  it('translates the guide hint in every locale', () => {
    for (const [locale, strings] of Object.entries(TRANSLATIONS)) {
      expect(strings.guide_first_upgrade, locale).toBeTruthy();
    }
  });
});
