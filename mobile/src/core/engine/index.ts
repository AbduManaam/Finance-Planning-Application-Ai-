import NativePayPlanEngine from '../specs/NativePayPlanEngine';
import { PayPlanEngine } from './engine';

export * from './engine';

/** The app-wide engine, backed by the native Go binding. */
export const engine = new PayPlanEngine(NativePayPlanEngine);
