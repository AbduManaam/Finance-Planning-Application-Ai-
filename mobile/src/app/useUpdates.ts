import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { defaults, dismissNotice, readUpdates } from '../core/updates';
import { useLanguage } from '../i18n';

export function useUpdates() {
  const language = useLanguage();
  const [data, setData] = useState(defaults);
  const [closed, setClosed] = useState(() => new Set<string>());

  useEffect(() => {
    let active = true;
    let pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      const cached = await readUpdates(language, false);
      if (!active) return;
      setData(cached);
      const next = await readUpdates(language, true);
      if (active) setData(next);
      pending = false;
    }
    load();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') load();
    });
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') load();
    }, 3600000);
    return () => {
      active = false;
      listener.remove();
      clearInterval(timer);
    };
  }, [language]);

  const current = data.notices.find(item => !closed.has(item.key));
  return {
    calendar: data.calendar,
    streak: data.streak,
    notice: current?.text,
    dismiss() {
      if (!current) return;
      setClosed(prev => new Set(prev).add(current.key));
      dismissNotice(current.key);
    },
  };
}
