import { devPreviewGateway, unavailableGateway } from './gateway';

export * from './gateway';

/** The app's sign-in gateway. */
export const authGateway = __DEV__ ? devPreviewGateway : unavailableGateway;
