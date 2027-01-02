import bridge from './specs/NativePayPlanUpdates';

type Notice = { key: string; text: string };
type Updates = { calendar: boolean; streak: boolean; notices: Notice[] };
export const defaults: Updates = { calendar: true, streak: true, notices: [] };

export async function readUpdates(
  language: string,
  refresh: boolean,
): Promise<Updates> {
  if (!bridge) return defaults;
  try {
    const data = JSON.parse(await bridge.snapshot(language, refresh));
    if (
      typeof data.calendar === 'boolean' &&
      typeof data.streak === 'boolean' &&
      Array.isArray(data.notices) &&
      data.notices.every(
        (n: Notice) =>
          typeof n.key === 'string' &&
          typeof n.text === 'string' &&
          n.text.length > 0 &&
          n.text.length <= 1200,
      )
    )
      return data;
  } catch {
    // Older builds and unavailable native storage keep the original Home.
  }
  return defaults;
}

export async function dismissNotice(key: string) {
  try {
    await bridge?.dismiss(key);
  } catch {
    // The current Home still hides the notice until remount.
  }
}
