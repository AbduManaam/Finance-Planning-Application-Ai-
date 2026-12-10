/**
 * Which plan the user is on (FR-86 to FR-98).
 *
 * A stub until billing (M12): every install is treated as being in its
 * 30-day Plus trial (FR-87), which includes Scan & Pay (FR-88). M12 replaces
 * this with the entitlement the backend verified against the Google Play
 * Developer API (FR-97), kept valid offline for 14 days (FR-98). Nothing may
 * read a plan from anywhere else, so that swap happens in this one file.
 */
export type PlanTier = 'free' | 'trial' | 'plus';

export interface EntitlementSource {
  tier(): Promise<PlanTier>;
}

export const entitlement: EntitlementSource = {
  tier: async () => 'trial',
};
