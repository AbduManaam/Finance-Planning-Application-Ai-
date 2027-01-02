import { PermissionsAndroid } from 'react-native';
import NativeSpeech from '../specs/NativePayPlanSpeech';
import { speech, SpeechError } from './index';

jest.mock('../specs/NativePayPlanSpeech', () => ({
  __esModule: true,
  default: {
    canListen: jest.fn(() => true),
    listen: jest.fn(),
    stopListening: jest.fn(),
    cancelListening: jest.fn(),
    onPartial: jest.fn(() => ({ remove: jest.fn() })),
    getVoiceLanguage: jest.fn(() => 'auto'),
    setVoiceLanguage: jest.fn(),
    speak: jest.fn(),
    stopSpeaking: jest.fn(),
  },
}));

const mockNative = NativeSpeech as jest.Mocked<
  NonNullable<typeof NativeSpeech>
>;

describe('speech', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('requests RECORD_AUDIO and resolves recognised text', async () => {
    const req = jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
    mockNative.listen.mockResolvedValueOnce('Spent 200 on tea');

    await expect(speech.listen('en')).resolves.toBe('Spent 200 on tea');
    expect(req).toHaveBeenCalledWith(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    );
    expect(mockNative.listen).toHaveBeenCalledWith('en');
  });

  it('throws SpeechError(permission_denied) without calling native when mic declined', async () => {
    jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.DENIED);

    await expect(speech.listen('en')).rejects.toEqual(
      new SpeechError('permission_denied'),
    );
    expect(mockNative.listen).not.toHaveBeenCalled();
  });

  it('does not start recognition after the permission request is cancelled', async () => {
    jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
    const heard = speech.listen('ml');
    speech.cancelListening?.();
    await expect(heard).resolves.toBeNull();
    expect(mockNative.listen).not.toHaveBeenCalled();
  });

  it('maps native rejection codes into typed SpeechError', async () => {
    jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);

    for (const code of [
      'permission_denied',
      'language',
      'no_speech',
      'network',
      'unavailable',
    ] as const) {
      mockNative.listen.mockRejectedValueOnce({ code });
      await expect(speech.listen('en')).rejects.toEqual(new SpeechError(code));
    }

    mockNative.listen.mockRejectedValueOnce(new Error('unexpected'));
    await expect(speech.listen('en')).rejects.toEqual(
      new SpeechError('unavailable'),
    );
  });

  it('supports auto, Malayalam, and Hindi language modes and voice preference persistence', async () => {
    jest
      .spyOn(PermissionsAndroid, 'request')
      .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);

    for (const lang of [
      'auto',
      'auto-en',
      'auto-ml',
      'auto-hi',
      'ml',
      'hi',
    ] as const) {
      mockNative.listen.mockResolvedValueOnce(`heard-${lang}`);
      await expect(speech.listen(lang)).resolves.toBe(`heard-${lang}`);
      expect(mockNative.listen).toHaveBeenCalledWith(lang);
    }

    mockNative.getVoiceLanguage.mockReturnValueOnce('hi');
    expect(speech.getVoiceLanguage?.()).toBe('hi');

    mockNative.getVoiceLanguage.mockReturnValueOnce('invalid-code');
    expect(speech.getVoiceLanguage?.()).toBe('auto');

    speech.setVoiceLanguage?.('ml');
    expect(mockNative.setVoiceLanguage).toHaveBeenCalledWith('ml');
  });
});
