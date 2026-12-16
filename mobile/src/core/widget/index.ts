import NativeWidget from '../specs/NativePayPlanWidget';

let last: string | null = null;

export const homeWidget = {
  update(title: string, amountText: string, subtitle: string) {
    const key = JSON.stringify([
      new Date().toDateString(),
      title,
      amountText,
      subtitle,
    ]);
    if (key !== last) {
      NativeWidget?.update(title, amountText, subtitle);
      last = key;
    }
  },
  clear() {
    last = null;
    NativeWidget?.clear();
  },
};

/** Only Home can publish a current, unlocked and successfully loaded plan. */
export function syncHomeWidget(
  locked: boolean,
  ready: boolean,
  title: string,
  amount: string,
  subtitle: string,
) {
  if (locked || !ready) {
    homeWidget.clear();
    return;
  }
  homeWidget.update(title, amount, subtitle);
}
