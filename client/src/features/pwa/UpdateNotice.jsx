import { NoticeBar } from './NoticeBar.jsx';
import { useUpdate } from './pwaState.js';

/** Pages open from the saved copy, so a new build is only used after a reload. */
export function UpdateNotice() {
  const reload = useUpdate();
  return (
    <NoticeBar
      message={reload ? 'A new version is ready.' : undefined}
      className="bg-mint text-forest"
      action={{ label: 'Reload', onClick: reload }}
    />
  );
}
