import google from '../specs/NativePayPlanGoogleSignIn';
import { devPreviewGateway, unavailableGateway } from './gateway';
import { withGoogleSignIn } from './google';
import { PREVIEW_BUILD } from './previewBuild';

export * from './gateway';
export * from './google';
export * from './config';
export * from './types';
export * from './sessionStorage';
export * from './client';

// The native variant gates Google. Only debug and explicitly flagged CI
// previews can use the demo phone flow. Local previews keep phone OTP off.
const preview = google?.isPreview?.() === true;
const demoPhone = __DEV__ || (preview && PREVIEW_BUILD);
export const authGateway =
  __DEV__ || preview
    ? withGoogleSignIn(demoPhone ? devPreviewGateway : unavailableGateway)
    : unavailableGateway;
