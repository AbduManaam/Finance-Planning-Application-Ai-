import native from '../specs/NativePayPlanShare';

/** A picture card with no rupee amounts (FR-53). */
export interface ShareCard {
  title: string;
  /** The headline, e.g. "92%". */
  big: string;
  line: string;
  rows: string[];
  footer: string;
}

/** A report page: titled sections of label → value rows. */
export interface ShareReport {
  title: string;
  subtitle: string;
  sections: { heading: string; rows: [string, string][] }[];
  footer: string;
}

export interface Sharer {
  /** False where sharing files is not built in, or it failed. */
  card(card: ShareCard, chooserTitle: string): Promise<boolean>;
  pdf(
    report: ShareReport,
    fileName: string,
    chooserTitle: string,
  ): Promise<boolean>;
  workbook(
    workbookJson: string,
    fileName: string,
    chooserTitle: string,
  ): Promise<boolean>;
  csv(
    csvText: string,
    fileName: string,
    chooserTitle: string,
  ): Promise<boolean>;
}

/** The phone's share sheet. */
export const phoneSharer: Sharer = {
  card: (card, chooserTitle) =>
    native == null
      ? Promise.resolve(false)
      : native.shareCard(JSON.stringify(card), chooserTitle).catch(() => false),
  pdf: (report, fileName, chooserTitle) =>
    native == null
      ? Promise.resolve(false)
      : native
          .sharePdf(JSON.stringify(report), fileName, chooserTitle)
          .catch(() => false),
  workbook: (json, file, title) =>
    native == null
      ? Promise.resolve(false)
      : native.shareWorkbook(json, file, title).catch(() => false),
  csv: (csvText, fileName, chooserTitle) =>
    native == null
      ? Promise.resolve(false)
      : native.shareCsv(csvText, fileName, chooserTitle).catch(() => false),
};
