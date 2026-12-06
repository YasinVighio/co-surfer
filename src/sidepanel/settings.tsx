import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { PublicSettings } from '@/shared/settings';
import { SettingsPage } from './SettingsPage';
import { send } from './client';
import { useModels } from './useModels';
import './styles.css';

// The same Settings page, opened in its own browser tab from the extension's options entry.
function SettingsRoute() {
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const models = useModels(!!settings?.apiKeySet);
  useEffect(() => void send({ type: 'settings.get' }).then((r) => r.ok && setSettings(r.data)), []);
  return <SettingsPage settings={settings} models={models} onSettings={setSettings} />;
}

render(<SettingsRoute />, document.getElementById('app')!);
document.body.classList.add('standalone');
