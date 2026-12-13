import { Linking, PermissionsAndroid } from 'react-native';
import NativeScanPay from '../specs/NativePayPlanScanPay';
import {
  CameraPermissionDenied,
  NoQrInImage,
  scanPayDevice,
  ScannerUnavailable,
} from './index';

jest.mock('../specs/NativePayPlanScanPay', () => ({
  __esModule: true,
  default: {
    scanQr: jest.fn(),
    scanQrFromGallery: jest.fn(),
    hasUpiApp: jest.fn(),
    payWithUpiApp: jest.fn(),
  },
}));

const mockNative = NativeScanPay as jest.Mocked<
  NonNullable<typeof NativeScanPay>
>;

describe('scanPayDevice', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('requests CAMERA permission before launching the native scanner', async () => {
    const req = jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
    mockNative.scanQr.mockResolvedValue('upi://pay?pa=shop@ybl');

    await expect(scanPayDevice.scanQr()).resolves.toBe('upi://pay?pa=shop@ybl');
    expect(req).toHaveBeenCalledWith(PermissionsAndroid.PERMISSIONS.CAMERA);
    expect(mockNative.scanQr).toHaveBeenCalledTimes(1);
  });

  it('throws CameraPermissionDenied when permission is declined without opening native UI', async () => {
    jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.DENIED);

    await expect(scanPayDevice.scanQr()).rejects.toBeInstanceOf(
      CameraPermissionDenied,
    );
    expect(mockNative.scanQr).not.toHaveBeenCalled();
  });

  it('maps native permission_denied and unavailable errors cleanly', async () => {
    jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);

    mockNative.scanQr.mockRejectedValueOnce({ code: 'permission_denied' });
    await expect(scanPayDevice.scanQr()).rejects.toBeInstanceOf(
      CameraPermissionDenied,
    );

    mockNative.scanQr.mockRejectedValueOnce({ code: 'unavailable' });
    await expect(scanPayDevice.scanQr()).rejects.toBeInstanceOf(
      ScannerUnavailable,
    );
  });

  it('reads QR from gallery without CAMERA permission and maps no_qr cleanly', async () => {
    const req = jest.spyOn(PermissionsAndroid, 'request');
    mockNative.scanQrFromGallery.mockResolvedValueOnce('upi://pay?pa=shop@ybl');

    await expect(scanPayDevice.scanQrFromGallery()).resolves.toBe(
      'upi://pay?pa=shop@ybl',
    );
    expect(req).not.toHaveBeenCalled();

    mockNative.scanQrFromGallery.mockRejectedValueOnce({ code: 'no_qr' });
    await expect(scanPayDevice.scanQrFromGallery()).rejects.toBeInstanceOf(
      NoQrInImage,
    );

    mockNative.scanQrFromGallery.mockRejectedValueOnce({ code: 'unavailable' });
    await expect(scanPayDevice.scanQrFromGallery()).rejects.toBeInstanceOf(
      ScannerUnavailable,
    );
  });

  it('opens phone app settings when requested', async () => {
    const spy = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await scanPayDevice.openSettings();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
