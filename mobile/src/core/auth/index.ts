import { withAccountChooser } from './accounts';
import { devPreviewGateway, unavailableGateway } from './gateway';
import { PREVIEW_BUILD } from './previewBuild';

export * from './gateway';

/** The app's sign-in gateway. */
export const authGateway =
  __DEV__ || PREVIEW_BUILD
    ? withAccountChooser(devPreviewGateway)
    : unavailableGateway;
