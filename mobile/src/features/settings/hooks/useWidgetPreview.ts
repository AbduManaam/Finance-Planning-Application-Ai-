import { useState } from 'react';
import { syncHomeWidget } from '../../../core/widget';
import { formatRupees } from '../../../ui';

export function useWidgetPreview(input: {
  dailyPaise: number;
  spendLeftPaise: number;
  daysLeft: number;
}) {
  const [refreshed, setRefreshed] = useState(false);

  const refresh = (title: string, subtitle: string) => {
    syncHomeWidget(
      false,
      true,
      title,
      formatRupees(input.dailyPaise),
      subtitle,
    );
    setRefreshed(true);
  };

  return { refreshed, refresh };
}
