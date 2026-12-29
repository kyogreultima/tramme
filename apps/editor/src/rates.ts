// The frame rates offered in the editor's lists (plan N3), the composition's own first when it is not a usual one.

import { FRAME_RATES, rateLabel } from '@tramme/core';
import { t } from './i18n/index.ts';

export function rateOptions(current: number): [string, string][] {
  const known = FRAME_RATES.some((r) => Math.abs(r.fps - current) < 1e-6);
  return [...(known ? [] : [[String(current), t('common.nFps', { n: rateLabel(current) })] as [string, string]]), ...FRAME_RATES.map((r) => [String(r.fps), t('common.nFps', { n: r.label })] as [string, string])];
}
