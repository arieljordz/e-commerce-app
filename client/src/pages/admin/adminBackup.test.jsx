import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { adminUser, customerUser, mockSession, renderApp } from '../../test/renderApp.jsx';
import { backupFileName } from '../../services/adminBackupApi.js';
import { noteDataVersion, pauseDataReload, setReload } from '../../services/dataVersion.js';

const idle = { state: 'idle', restoreId: null, error: null, result: null, photos: null };
const info = (restore = idle) => ({ data: { maxFileBytes: 100 * 1024 * 1024, restore } });
const checked = {
  createdAt: '2026-12-24T01:30:00.000Z',
  wayBackProblem: null,
  tables: [
    { name: 'users', label: 'Customers', now: 12, backup: 9 },
    { name: 'orders', label: 'Orders', now: 1250, backup: 1100 },
  ],
};
const done = {
  ...idle,
  state: 'done',
  restoreId: 'r1',
  finishedAt: '2027-01-01T00:00:00.000Z',
  result: {
    backupCreatedAt: checked.createdAt,
    counts: { users: 9, orders: 1100 },
    cancelledOrders: ['ORD-1'],
    cancelledOrderCount: 1,
    lostPayments: ['ORD-2'],
    lostPaymentCount: 1,
  },
  photos: { state: 'done', missingCount: 1, missing: [{ productId: 'p1', name: 'Blue mug' }] },
};
const wrongPassword = [
  400,
  {
    error: {
      code: 'INVALID_PASSWORD',
      message: 'Your password is incorrect',
      details: [{ path: 'password', message: 'Your password is incorrect' }],
    },
  },
];

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:backup');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const type = (element, value) => fireEvent.change(element, { target: { value } });
const file = new File(['zip'], 'store.jsonl.gz', { type: 'application/gzip' });

async function chooseFile() {
  const input = await screen.findByLabelText(/^Backup file/);
  fireEvent.change(input, { target: { files: [file] } });
}

describe('admin backup page', () => {
  it('downloads a backup after asking for the password', async () => {
    let right = false;
    const calls = mockSession(adminUser, {
      'GET /admin/backup': [200, info()],
      'POST /admin/backup/download': () => (right ? [200, {}] : wrongPassword),
    });
    renderApp('/admin/backup');
    expect(await screen.findByText(/The file holds private data/)).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Download a backup' });
    expect(button).toBeDisabled();

    type(screen.getByLabelText('Your password'), 'secret');
    fireEvent.click(button);
    expect(await screen.findByText('Your password is incorrect')).toBeInTheDocument();
    expect(URL.createObjectURL).not.toHaveBeenCalled();

    right = true;
    fireEvent.click(button);
    expect(
      await screen.findByText(/Saved as ecommerce-store-\d{4}-\d\d-\d\d-\d{4}\.jsonl\.gz/),
    ).toBeInTheDocument();
    // Never in the address.
    expect(calls.every(({ key }) => !key.includes('secret'))).toBe(true);
  });

  it('walks through check, way back and confirmation, then shows the result', async () => {
    let restore = idle;
    const calls = mockSession(adminUser, {
      'GET /admin/backup': () => [200, info(restore)],
      'POST /admin/backup/check': [200, { data: checked }],
      'POST /admin/backup/download': [200, {}],
      'POST /admin/backup/restore': () => {
        restore = { ...idle, state: 'running', restoreId: 'r1', phase: 'loading', loaded: 500 };
        restore.total = 1109;
        return [202, { data: { restoreId: 'r1' } }];
      },
    });
    renderApp('/admin/backup');
    await chooseFile();

    const row = (await screen.findByRole('rowheader', { name: 'Orders' })).closest('tr');
    expect(
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['1,250', '1,100']);
    const open = screen.getByRole('button', { name: 'Restore…' });
    expect(open).toBeDisabled();

    type(screen.getAllByLabelText('Your password')[1], 'secret');
    fireEvent.click(screen.getByRole('button', { name: 'Download the way back' }));
    await waitFor(() => expect(open).toBeEnabled());
    fireEvent.click(open);

    const dialog = screen.getByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Restore the backup' });
    type(within(dialog).getByLabelText('Your password'), 'secret');
    type(within(dialog).getByLabelText('Type RESTORE to confirm'), 'restore');
    fireEvent.click(confirm);
    expect(calls.some(({ key }) => key === 'POST /admin/backup/restore')).toBe(false);

    type(within(dialog).getByLabelText('Type RESTORE to confirm'), 'RESTORE');
    fireEvent.click(confirm);
    expect(await screen.findByText('Loading records: 500 of 1,109')).toBeInTheDocument();
    // Cannot be closed while it runs.
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(dialog).toHaveAttribute('open');
    const sent = calls.find(({ key }) => key === 'POST /admin/backup/restore').body;
    expect([...sent.keys()]).toEqual(['password', 'confirm', 'file']);

    restore = done;
    expect(await screen.findByText(/is in place/)).toBeInTheDocument();
    expect(screen.getByText(/ORD-2/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Blue mug' })).toHaveAttribute(
      'href',
      '/admin/products/p1',
    );
    expect(screen.getByRole('button', { name: 'Reload the store' })).toBeInTheDocument();
  });

  it('shows why a file is refused and why a restore failed', async () => {
    const message = 'This backup was made by another app.';
    mockSession(adminUser, {
      'GET /admin/backup': [
        200,
        info({ ...idle, state: 'failed', restoreId: 'r0', error: { message: 'Damaged.' } }),
      ],
      'POST /admin/backup/check': [422, { error: { code: 'BACKUP_OTHER_APP', message } }],
    });
    renderApp('/admin/backup');
    expect(await screen.findByText(/store was not changed: Damaged\./)).toBeInTheDocument();
    await chooseFile();
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Restore…' })).not.toBeInTheDocument();
  });

  it('is not shown to customers', async () => {
    mockSession(customerUser);
    renderApp('/admin/backup');
    await waitFor(() => expect(screen.queryByText('Loading…')).not.toBeInTheDocument());
    expect(screen.queryByText('Backup and restore')).not.toBeInTheDocument();
  });

  it('names files in local time', () => {
    expect(backupFileName(new Date(2027, 0, 5, 9, 7))).toBe(
      'ecommerce-store-2027-01-05-0907.jsonl.gz',
    );
  });
});

describe('reloading open devices after a restore', () => {
  const reload = vi.fn();
  beforeEach(() => {
    reload.mockClear();
    window.sessionStorage.clear();
    setReload(reload);
  });
  afterEach(() => {
    pauseDataReload(false);
    window.sessionStorage.clear();
  });

  it('reloads once when the version moves forward, and never for an old answer', () => {
    noteDataVersion('0');
    noteDataVersion('0');
    expect(reload).not.toHaveBeenCalled();
    noteDataVersion('1767225600000');
    expect(reload).toHaveBeenCalledOnce();
    // After the reload: a stored answer with the old version, then a new one.
    noteDataVersion('0');
    noteDataVersion('1767225600000');
    noteDataVersion(null);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('lets the admin see the result of the restore first', () => {
    noteDataVersion('5');
    pauseDataReload(true);
    noteDataVersion('6');
    expect(reload).not.toHaveBeenCalled();
  });
});
