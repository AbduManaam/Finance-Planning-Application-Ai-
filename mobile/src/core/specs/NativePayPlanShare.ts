import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Native binding that turns a month summary into a file and opens Android's
 * share sheet (FR-53 card, M9 monthly report). Implemented in Kotlin by
 * PayPlanShareModule. Files go to the app's cache only and leave the phone
 * only through the app the user picks.
 */
export interface Spec extends TurboModule {
  /** Draws the card (JSON from core/share) as a picture and shares it. */
  shareCard(cardJson: string, chooserTitle: string): Promise<boolean>;
  /** Writes the report (JSON from core/share) as a PDF and shares it. */
  sharePdf(
    reportJson: string,
    fileName: string,
    chooserTitle: string,
  ): Promise<boolean>;
  /** Writes a UTF-8 CSV export (FR-5) to cache and shares it via FileProvider. */
  shareWorkbook(
    workbookJson: string,
    fileName: string,
    chooserTitle: string,
  ): Promise<boolean>;
  shareCsv(
    csvText: string,
    fileName: string,
    chooserTitle: string,
  ): Promise<boolean>;
}

/** Null where the module is not built in (tests, older app builds). */
export default TurboModuleRegistry.get<Spec>('PayPlanShare');
