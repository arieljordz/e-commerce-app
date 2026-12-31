import { retryNow, useServerStatus } from '../../services/serverWakeUp.js';
import { NoticeBar } from './NoticeBar.jsx';
import { useOnline } from './pwaState.js';

const MESSAGES = {
  offline: 'You are offline. The app continues when you are connected.',
  slow: 'The server is waking up. After a quiet time this can take a minute.',
  retrying: 'Cannot reach the server. Trying again…',
  failed: 'The server could not be reached.',
};

/** Says why nothing loads: no connection, or a server that is starting or not answering. */
export function ConnectionNotice() {
  const online = useOnline();
  const server = useServerStatus();
  const status = online ? server : 'offline';
  return (
    <NoticeBar
      message={MESSAGES[status]}
      className="bg-amber-100 text-amber-900"
      action={status === 'failed' ? { label: 'Try again', onClick: retryNow } : undefined}
    />
  );
}
