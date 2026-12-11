/**
 * What each plan includes (FR-88, FR-92). The plan itself comes from
 * core/entitlement; this file only says which features it opens.
 */
import type { PlanTier } from '../core/entitlement';

export type { PlanTier } from '../core/entitlement';

/** Paid features that Free shows as an upgrade prompt instead (FR-92). */
export type PlusFeature = 'scan_pay';

export function includes(tier: PlanTier, feature: PlusFeature): boolean {
  switch (feature) {
    // Plus and the trial; the trial lacks only cloud AI (FR-88), a v2 feature.
    case 'scan_pay':
      return tier !== 'free';
  }
}
