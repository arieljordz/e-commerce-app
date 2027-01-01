import { useEffect, useId, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Button } from '../../components/ui/Button.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { Panel } from '../../components/ui/Fields.jsx';
import { FormAlert } from '../../components/ui/FormAlert.jsx';
import { PasswordField } from '../../components/ui/PasswordField.jsx';
import { QueryState } from '../../components/ui/QueryState.jsx';
import { TextField } from '../../components/ui/TextField.jsx';
import { DownloadIcon, RestoreIcon, RetryIcon } from '../../components/ui/icons.js';
import {
  checkBackup,
  downloadBackup,
  followRestore,
  getBackupInfo,
  startRestore,
} from '../../services/adminBackupApi.js';
import { pauseDataReload } from '../../services/dataVersion.js';
import { formErrorsOf } from '../../utils/formErrors.js';

const CONFIRM_WORD = 'RESTORE';
const dateTime = new Intl.DateTimeFormat('en-PH', { dateStyle: 'long', timeStyle: 'short' });
const number = new Intl.NumberFormat('en-PH');

/** Asks for the password and saves a backup on this device. */
function DownloadForm({ label, onDownloaded }) {
  const [password, setPassword] = useState('');
  const download = useMutation({
    mutationFn: downloadBackup,
    onSuccess: (fileName) => {
      setPassword('');
      onDownloaded?.(fileName);
    },
  });
  const { fieldErrors, formError } = formErrorsOf(download.error);
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        download.mutate(password);
      }}
    >
      <div className="flex max-w-xl flex-col gap-3 sm:flex-row sm:items-start">
        <PasswordField
          label="Your password"
          autoComplete="current-password"
          className="flex-1"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={fieldErrors.password}
        />
        <Button
          type="submit"
          icon={DownloadIcon}
          className="sm:mt-6"
          disabled={!password}
          loading={download.isPending}
          loadingText="Downloading…"
          spinner
        >
          {label}
        </Button>
      </div>
      {!fieldErrors.password && <FormAlert>{formError}</FormAlert>}
      {download.isSuccess && (
        <FormAlert tone="success">Saved as {download.data} in your downloads.</FormAlert>
      )}
    </form>
  );
}

function CountsTable({ tables }) {
  return (
    <div className="max-w-xl overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Number of records now and in the backup</caption>
        <thead>
          <tr className="border-b border-slate-200 text-left text-slate-600">
            <th scope="col" className="py-2 pr-3 font-medium">
              Records
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Now
            </th>
            <th scope="col" className="py-2 pl-3 text-right font-medium">
              Backup
            </th>
          </tr>
        </thead>
        <tbody>
          {tables.map((table) => (
            <tr key={table.name} className="border-b border-slate-100">
              <th scope="row" className="py-1.5 pr-3 text-left font-normal">
                {table.label}
              </th>
              <td className="px-3 py-1.5 text-right tabular-nums">{number.format(table.now)}</td>
              <td
                className={`py-1.5 pl-3 text-right tabular-nums ${
                  table.now === table.backup ? '' : 'font-semibold'
                }`}
              >
                {number.format(table.backup)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function progressText(progress) {
  if (!progress) return 'Sending the file…';
  if (progress.phase === 'unreachable') {
    return 'The connection was lost. The restore goes on; trying to reach the server…';
  }
  if (progress.phase === 'loading') {
    return progress.total
      ? `Loading records: ${number.format(progress.loaded)} of ${number.format(progress.total)}`
      : 'Waiting for running changes to end…';
  }
  return progress.phase === 'swapping' ? 'Putting the backup in place…' : 'Finishing…';
}

function RestoreDialog({ open, file, createdAt, onClose, onEnd }) {
  const [password, setPassword] = useState('');
  const [word, setWord] = useState('');
  const [progress, setProgress] = useState(null);
  const progressId = useId();

  const restore = useMutation({
    mutationFn: async () => {
      setProgress(null);
      pauseDataReload(true);
      const { restoreId } = await startRestore({ file, password, confirm: word });
      const outcome = await followRestore(restoreId, setProgress);
      if (outcome.state !== 'done') throw new Error(outcome.error?.message);
      return outcome;
    },
    onSuccess: onEnd,
    onError: () => pauseDataReload(false),
    onSettled: () => setPassword(''),
  });

  // Closing the tab does not stop the restore, but its result would be missed.
  useEffect(() => {
    if (!restore.isPending) return undefined;
    const warn = (event) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [restore.isPending]);

  const { fieldErrors, formError } = formErrorsOf(restore.error);
  const fromServer = restore.error && !restore.error.status ? restore.error.message : formError;
  const ready = word === CONFIRM_WORD && password !== '';
  const percent =
    progress?.total > 0 ? Math.round((progress.loaded / progress.total) * 100) : undefined;

  return (
    <ConfirmDialog
      open={open}
      title="Replace everything with the backup?"
      description={`The store goes back to ${createdAt}. Orders, customers and changes made since then are removed.`}
      confirmLabel="Restore the backup"
      confirmIcon={RestoreIcon}
      tone="danger"
      pending={restore.isPending}
      pendingLabel="Restoring…"
      error={fieldErrors.password || fieldErrors.confirm ? null : fromServer}
      onConfirm={() => ready && restore.mutate()}
      onCancel={() => {
        restore.reset();
        setPassword('');
        setWord('');
        onClose();
      }}
    >
      {restore.isPending ? (
        <div className="space-y-2">
          <p id={progressId} role="status" className="text-sm">
            {progressText(progress)}
          </p>
          <progress
            aria-labelledby={progressId}
            className="h-2 w-full accent-pine"
            max={100}
            value={percent}
          />
          <p className="text-xs text-slate-500">Keep this page open until it is done.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <TextField
            label={`Type ${CONFIRM_WORD} to confirm`}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={word}
            onChange={(event) => setWord(event.target.value)}
            error={fieldErrors.confirm}
          />
          <PasswordField
            label="Your password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={fieldErrors.password}
          />
        </div>
      )}
    </ConfirmDialog>
  );
}

function PhotoResult({ photos }) {
  if (!photos?.missingCount) return null;
  const products = [...new Map(photos.missing.map((p) => [p.productId, p])).values()];
  return (
    <FormAlert tone="warning">
      <p>
        {photos.missingCount} product photo(s) are no longer stored. Upload them again in these
        products:
      </p>
      <ul className="mt-1 list-disc pl-5">
        {products.map(({ productId, name }) => (
          <li key={productId}>
            <Link to={`/admin/products/${productId}`} className="underline">
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </FormAlert>
  );
}

/** What a finished restore did and what is left to check. */
function RestoreResult({ restore }) {
  const { result, photos } = restore;
  const total = Object.values(result.counts).reduce((sum, count) => sum + count, 0);
  return (
    <div className="space-y-3">
      <FormAlert tone="success">
        The backup of {dateTime.format(new Date(result.backupCreatedAt))} is in place:{' '}
        {number.format(total)} records. Customers have to sign in again.
      </FormAlert>
      {result.lostPaymentCount > 0 && (
        <FormAlert tone="warning">
          These {result.lostPaymentCount} online order(s) were paid after the backup was made, so
          the store no longer shows them as paid. Check them in the payment gateway and refund or
          re-create them: {result.lostPayments.join(', ')}
        </FormAlert>
      )}
      {result.cancelledOrderCount > 0 && (
        <FormAlert tone="warning">
          {result.cancelledOrderCount} unpaid online order(s) from the backup were cancelled and
          their stock was returned: {result.cancelledOrders.join(', ')}
        </FormAlert>
      )}
      {photos?.state === 'checking' && (
        <p role="status" className="text-sm text-slate-600">
          Checking whether the product photos are still stored…
        </p>
      )}
      <PhotoResult photos={photos} />
    </div>
  );
}

function Step({ number: step, title, children }) {
  return (
    <li className="space-y-3">
      <h3 className="font-medium">
        {step}. {title}
      </h3>
      {children}
    </li>
  );
}

function RestorePanel({ maxFileBytes, onRestored }) {
  const [file, setFile] = useState(null);
  const [wayBack, setWayBack] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const check = useMutation({ mutationFn: checkBackup });
  const inputId = useId();
  const maxMb = Math.floor(maxFileBytes / 1024 / 1024);
  const tooLarge = file && file.size > maxFileBytes;

  const choose = (event) => {
    const [chosen] = event.target.files;
    setFile(chosen ?? null);
    check.reset();
    if (chosen && chosen.size <= maxFileBytes) check.mutate(chosen);
  };

  const createdAt = check.data && dateTime.format(new Date(check.data.createdAt));
  return (
    <Panel
      title="Restore a backup"
      description="Replaces everything in the store with what is in the file. It does not merge."
    >
      <ol className="space-y-6">
        <Step number={1} title="Choose the backup file">
          <label htmlFor={inputId} className="block text-sm text-slate-600">
            Backup file (.jsonl.gz, up to {maxMb} MB). It is only checked; nothing changes yet.
          </label>
          <input
            id={inputId}
            type="file"
            accept=".gz,application/gzip"
            onChange={choose}
            disabled={check.isPending}
            className="block w-full max-w-xl text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:text-sm"
          />
          {check.isPending && (
            <p role="status" className="text-sm text-slate-600">
              Checking every record in the file…
            </p>
          )}
          <FormAlert>
            {tooLarge
              ? `The file is larger than ${maxMb} MB. Use the server command to restore it.`
              : check.error && formErrorsOf(check.error).formError}
          </FormAlert>
        </Step>

        {check.data && (
          <>
            <Step number={2} title="Compare">
              <p className="text-sm">
                This backup was made on <strong>{createdAt}</strong>.
              </p>
              <CountsTable tables={check.data.tables} />
            </Step>

            <Step number={3} title="Download the store as it is now">
              <p className="text-sm text-slate-600">
                This is your way back if the restore was a mistake. Changes made after this download
                are not in it.
              </p>
              {check.data.wayBackProblem && (
                <FormAlert tone="warning">
                  The data of today has a problem, so this page could not restore the way-back file:{' '}
                  {check.data.wayBackProblem} Get help before you continue.
                </FormAlert>
              )}
              <DownloadForm label="Download the way back" onDownloaded={setWayBack} />
            </Step>

            <Step number={4} title="Restore">
              {!wayBack && (
                <p className="text-sm text-slate-600">Download the way back (step 3) first.</p>
              )}
              <Button
                variant="danger"
                icon={RestoreIcon}
                disabled={!wayBack}
                onClick={() => setConfirming(true)}
              >
                Restore…
              </Button>
            </Step>
            <RestoreDialog
              open={confirming}
              file={file}
              createdAt={createdAt}
              onClose={() => setConfirming(false)}
              onEnd={onRestored}
            />
          </>
        )}
      </ol>
    </Panel>
  );
}

function BackupPanels({ info, refetch }) {
  const [restored, setRestored] = useState(null);
  const { restore } = info;

  if (restore.state === 'running' && !restored) {
    return (
      <Panel title="A backup is being restored">
        <p role="status" className="text-sm">
          {progressText(restore)}
        </p>
      </Panel>
    );
  }

  if (restored) {
    // The outcome first; the page's own query adds the photo check to it.
    const latest = restore.restoreId === restored.restoreId && restore.result ? restore : restored;
    return (
      <Panel title="Restore completed">
        <RestoreResult restore={latest} />
        <Button icon={RetryIcon} onClick={() => window.location.reload()}>
          Reload the store
        </Button>
      </Panel>
    );
  }

  return (
    <>
      {restore.state === 'done' && restore.result && (
        <Panel
          title="Last restore"
          description={`Finished on ${dateTime.format(new Date(restore.finishedAt))}`}
        >
          <RestoreResult restore={restore} />
        </Panel>
      )}
      {restore.state === 'failed' && (
        <FormAlert tone="warning">
          The last restore did not run, and the store was not changed: {restore.error?.message}
        </FormAlert>
      )}

      <Panel
        title="Download a backup"
        description="Saves products, customers, orders, payments, reviews, settings and history in one file."
      >
        <FormAlert tone="warning">
          The file holds private data: names, addresses, orders and customers&apos; encrypted
          passwords. Keep it in a safe place, do not send it by email or chat, and delete copies you
          do not need.
        </FormAlert>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>Product photos are not in the file. They stay in the photo storage.</li>
          <li>Admin accounts are not in the file, and a restore never changes them.</li>
        </ul>
        <DownloadForm label="Download a backup" />
      </Panel>

      <RestorePanel
        maxFileBytes={info.maxFileBytes}
        onRestored={(outcome) => {
          setRestored(outcome);
          refetch();
        }}
      />
    </>
  );
}

const isBusy = (restore) => restore?.state === 'running' || restore?.photos?.state === 'checking';

export function AdminBackupPage() {
  const info = useQuery({
    queryKey: ['admin', 'backup'],
    queryFn: getBackupInfo,
    staleTime: 0,
    // The dialog follows its own restore; a refresh here would take it off the screen.
    refetchOnReconnect: false,
    refetchInterval: (query) => (isBusy(query.state.data?.restore) ? 2000 : false),
  });
  // Leaving the page: this device reloads like any other.
  useEffect(() => () => pauseDataReload(false), []);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Backup and restore</h1>
      <QueryState query={info} loadingLabel="Loading…">
        {(data) => <BackupPanels info={data} refetch={info.refetch} />}
      </QueryState>
    </div>
  );
}
