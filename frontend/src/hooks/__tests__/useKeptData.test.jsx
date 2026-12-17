import { act, fireEvent, render, screen } from '@testing-library/react';
import { useKeptData, useKeptState } from '../useKeptData';

const deferred = () => {
  const d = {};
  d.promise = new Promise((resolve, reject) => Object.assign(d, { resolve, reject }));
  return d;
};
const settle = (fn) => act(async () => { fn(); });

function Page({ id = 'a', fetch, ...options }) {
  const { data, status, reload } = useKeptData(`page:${id}`, fetch, options);
  const [open, setOpen] = useKeptState('page-open', false);
  return (
    <>
      <p>{status}: {data ?? 'none'}</p>
      <button onClick={reload}>Retry</button>
      <button onClick={() => setOpen((o) => !o)}>{open ? 'Show less' : 'Show more'}</button>
    </>
  );
}

test('reopened: the last answer and opened list at once, then the fresh answer', async () => {
  const { unmount } = render(<Page fetch={async () => 'one'} />);
  expect(screen.getByText('loading: none')).toBeInTheDocument();
  expect(await screen.findByText('ready: one')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Show more'));
  unmount();

  const fresh = deferred();
  render(<Page fetch={() => fresh.promise} />);
  expect(screen.getByText('ready: one')).toBeInTheDocument();
  expect(screen.getByText('Show less')).toBeInTheDocument();
  await settle(() => fresh.resolve('two'));
  expect(screen.getByText('ready: two')).toBeInTheDocument();
});

test('a failed refresh stays quiet; a failed first load can be retried', async () => {
  const fetch = jest.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce('one').mockRejectedValueOnce(new Error('down'));
  render(<Page fetch={fetch} />);
  expect(await screen.findByText('error: none')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Retry'));
  expect(screen.getByText('loading: none')).toBeInTheDocument();
  expect(await screen.findByText('ready: one')).toBeInTheDocument();
  await settle(() => fireEvent.click(screen.getByText('Retry')));
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(screen.getByText('ready: one')).toBeInTheDocument();
});

test('another key never shows this one’s data', async () => {
  const { rerender } = render(<Page id="a" fetch={async () => 'one'} />);
  await screen.findByText('ready: one');
  const other = deferred();
  rerender(<Page id="b" fetch={() => other.promise} />);
  expect(screen.getByText('loading: none')).toBeInTheDocument();
  await settle(() => other.resolve('two'));
  expect(screen.getByText('ready: two')).toBeInTheDocument();
});

test('refreshes when the app comes back to the front, if asked to', async () => {
  const fetch = jest.fn().mockResolvedValueOnce('one').mockResolvedValueOnce('two');
  render(<Page fetch={fetch} refreshOnVisible />);
  await screen.findByText('ready: one');
  fireEvent(document, new Event('visibilitychange'));
  expect(await screen.findByText('ready: two')).toBeInTheDocument();
});
