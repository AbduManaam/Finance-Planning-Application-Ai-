import { devPreviewGateway, unavailableGateway } from './gateway';
import { withGoogleSignIn } from './google';
import { PREVIEW_BUILD } from './previewBuild';

export * from './gateway';

/**
 * The app's sign-in gateway. Debug and preview builds use real Google sign-in
 * and the demo phone code. Release builds stay unavailable until the backend
 * verifies the Google token and sends real OTPs (M10, FR-97): a session the
 * server has not checked must not unlock backup or paid plans.
 */
export const authGateway =
  __DEV__ || PREVIEW_BUILD
    ? withGoogleSignIn(devPreviewGateway)
    : unavailableGateway;
