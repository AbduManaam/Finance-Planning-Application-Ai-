import { useState } from 'react';
import { syncHomeWidget } from '../../../core/widget';
import { formatRupees } from '../../../ui';

export function useWidgetPreview(input: {
  dailyPaise: number;
  spendLeftPaise: number;
  daysLeft: number;
  locked?: boolean;
  ready?: boolean;
}) {
  const [refreshed, setRefreshed] = useState(false);
  const locked = input.locked === true;
  const ready = input.ready !== false;

  const refresh = (title: string, subtitle: string) => {
    syncHomeWidget(
      locked,
      ready,
      title,
      formatRupees(input.dailyPaise),
      subtitle,
    );
    setRefreshed(!locked && ready);
  };

  return { refreshed, refresh, locked, ready };
}
