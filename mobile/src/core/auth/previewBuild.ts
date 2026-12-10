/**
 * True only in the CI "preview" APK, a demo build for showing the app: CI
 * flips this line before bundling (.github/workflows/ci.yml). Release builds
 * keep it false, so they never accept the demo sign-in.
 */
export const PREVIEW_BUILD = false;
