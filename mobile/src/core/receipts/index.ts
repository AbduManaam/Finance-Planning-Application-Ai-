import { PermissionsAndroid } from 'react-native';
import NativeReceipt from '../specs/NativePayPlanReceipt';

import type { ReceiptDetails } from '../store';

export interface ScanDraft extends ReceiptDetails {
  status?:
    | 'partial'
    | 'ocrUnavailable'
    | 'labelUnavailable'
    | 'noText'
    | 'unstructured'
    | 'receipt'
    | 'product';
  kind: 'unknown' | 'receipt' | 'product';
  title: string | null;
  merchant: string | null;
  category: string | null;
  totalPaise: number | null;
  mismatch: boolean;
  upiDetected: boolean;
}

const NativePayPlanReceipt = NativeReceipt ?? null;

export interface CapturedReceiptFile {
  draft?: ScanDraft;
  filePath: string;
  fileSizeBytes: number;
  width: number;
  height: number;
}

export interface ReceiptDevice {
  scanDocument?(): Promise<CapturedReceiptFile | null>;
  capturePhoto(): Promise<CapturedReceiptFile | null>;
  pickPhoto(): Promise<CapturedReceiptFile | null>;
  shareReceipt(filePath: string, chooserTitle: string): Promise<boolean>;
  deleteFile(filePath: string): Promise<boolean>;
}

export class ReceiptCameraDenied extends Error {
  constructor() {
    super('camera permission not granted');
    this.name = 'ReceiptCameraDenied';
  }
}

export class ReceiptUnavailable extends Error {
  constructor() {
    super('receipt photo storage is not available');
    this.name = 'ReceiptUnavailable';
  }
}

function parseCaptured(raw: string): CapturedReceiptFile | null {
  if (!raw) {
    return null;
  }
  const parsed = JSON.parse(raw) as Partial<CapturedReceiptFile>;
  if (
    typeof parsed.filePath !== 'string' ||
    !parsed.filePath ||
    typeof parsed.fileSizeBytes !== 'number' ||
    parsed.fileSizeBytes <= 0
  ) {
    throw new ReceiptUnavailable();
  }
  return {
    ...(parsed.draft?.version === 1 &&
    Array.isArray(parsed.draft.items) &&
    Array.isArray(parsed.draft.taxes)
      ? { draft: parsed.draft }
      : {}),
    filePath: parsed.filePath,
    fileSizeBytes: parsed.fileSizeBytes,
    width: typeof parsed.width === 'number' ? parsed.width : 0,
    height: typeof parsed.height === 'number' ? parsed.height : 0,
  };
}

export const receiptDevice: ReceiptDevice = {
  scanDocument: async () => {
    if (!NativePayPlanReceipt) throw new ReceiptUnavailable();
    return parseCaptured(await NativePayPlanReceipt.scanDocument());
  },
  capturePhoto: async () => {
    if (NativePayPlanReceipt === null) {
      throw new ReceiptUnavailable();
    }
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.CAMERA,
    );
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new ReceiptCameraDenied();
    }
    try {
      return parseCaptured(await NativePayPlanReceipt.capturePhoto());
    } catch (e) {
      if ((e as { code?: unknown } | null)?.code === 'permission_denied') {
        throw new ReceiptCameraDenied();
      }
      throw new ReceiptUnavailable();
    }
  },
  pickPhoto: async () => {
    if (NativePayPlanReceipt === null) {
      throw new ReceiptUnavailable();
    }
    try {
      return parseCaptured(await NativePayPlanReceipt.pickPhoto());
    } catch {
      throw new ReceiptUnavailable();
    }
  },
  shareReceipt: async (filePath, chooserTitle) => {
    if (NativePayPlanReceipt === null) {
      return false;
    }
    return NativePayPlanReceipt.shareReceipt(filePath, chooserTitle);
  },
  deleteFile: async filePath => {
    if (NativePayPlanReceipt === null) {
      return false;
    }
    return NativePayPlanReceipt.deleteFile(filePath);
  },
};
