import { useState } from 'react';
import { database, decodeRecords, encodeRecords } from '@/utils/records';
import { download } from '@/utils/files';
import { randomPassword } from '@/utils/crypto';

const empty = { title: '', username: '', password: '', folder: '', url: '', notes: '', favorite: false };
export default function Manager({ record, copy, backups }) {
  const [vault, setVault] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [favorites, setFavorites] = useState(false);
  const [draft, setDraft] = useState(null);
  const [visible, setVisible] = useState(false);
  function edit(index) {
    setDraft(index === null ? null : { index, entry: vault.entries[index] || empty });
    setVisible(false);
  }
  async function run(task) {
    setBusy(true);
    setMessage('');
    try {
      await task();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function save(entries, password, previous) {
    const encrypted = await encodeRecords(entries, password);
    await database(previous, encrypted);
    setVault({ entries, password, encrypted });
    edit(null);
    record('Encrypted credential vault saved');
    setMessage('Saved on this browser.');
  }
  function unlock(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const action = e.nativeEvent.submitter.value;
    const password = data.get('master');
    form.reset();
    run(async () => {
      const previous = await database();
      if (action === 'open') {
        if (!previous) throw Error('No vault in this browser. Create one or restore a backup.');
        const entries = await decodeRecords(previous, password);
        setVault({ entries, password, encrypted: previous });
        record('Credential vault opened');
      } else if (action === 'create') {
        if (previous) throw Error('A vault already exists here. Open it instead.');
        if (password !== data.get('repeat')) throw Error('Repeat the vault password exactly.');
        await save([], password, previous);
      } else {
        const file = action === 'cloud' ? await cloudBackup() : data.get('backup');
        if (!file.size || file.size > 5 * 1024 * 1024) throw Error('Select a backup up to 5 MiB.');
        const entries = await decodeRecords(await file.text(), password);
        if (
          previous &&
          !confirm('Replace this browser’s vault with the backup? Export the existing one first.')
        )
          return;
        await save(entries, password, previous);
      }
    });
  }
  async function cloudBackup(text) {
    const res = await fetch('/api/auth/backup', {
      method: text ? 'POST' : 'GET',
      body: text,
      cache: 'no-store',
    });
    if (!res.ok) throw Error('Backup unavailable. Check storage setup and sign in again.');
    if (text) {
      setMessage('Encrypted backup uploaded.');
      record('Encrypted cloud backup saved');
      return;
    }
    return res.blob();
  }
  function update(patch) {
    setDraft({ ...draft, entry: { ...draft.entry, ...patch } });
  }
  function commit(remove) {
    if (remove && !confirm('Delete this entry permanently?')) return;
    const entries = [...vault.entries];
    if (remove) entries.splice(draft.index, 1);
    else entries[draft.index] = draft.entry;
    run(() => save(entries, vault.password, vault.encrypted));
  }
  if (!vault)
    return (
      <div className="columns tools">
        <form className="stack panel" autoComplete="off" onSubmit={unlock}>
          <h2>Local credentials</h2>
          <label>
            Vault password
            <input required type="password" name="master" minLength={12} autoComplete="new-password" />
          </label>
          <button className="btn primary" value="open" disabled={busy}>
            Open vault
          </button>
          <details>
            <summary>Create a vault</summary>
            <label>
              Repeat vault password
              <input type="password" name="repeat" autoComplete="new-password" />
            </label>
            <button className="btn" value="create" disabled={busy}>
              Create encrypted vault
            </button>
          </details>
          <details>
            <summary>Restore a backup</summary>
            <label>
              Backup file
              <input type="file" name="backup" accept=".tsbackup" />
            </label>
            <button className="btn" value="restore" disabled={busy}>
              Restore with vault password
            </button>
            {backups && (
              <button className="btn" value="cloud" disabled={busy}>
                Restore private cloud backup
              </button>
            )}
          </details>
          <p role="status">{message}</p>
        </form>
        <section className="panel stack">
          <h2>Before you start</h2>
          <p>
            Choose a separate password of at least 12 characters. There is no password reset. Records
            stay encrypted in this browser’s IndexedDB.
          </p>
          <p>
            Export a backup before clearing browser data or switching computers. Leaving this page closes
            your credential vault.
          </p>
        </section>
      </div>
    );
  const entry = draft?.entry;
  return (
    <div className="tools columns">
      <section className="panel stack">
        <div className="row">
          <h2>{vault.entries.length} entries</h2>
          <button
            className="btn"
            disabled={busy}
            onClick={() => {
              edit(null);
              setVault(null);
              setSearch('');
              setMessage('');
            }}
          >
            Close vault
          </button>
        </div>
        <label>
          Search titles, folders, usernames and URLs
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label>
          <input type="checkbox" checked={favorites} onChange={(e) => setFavorites(e.target.checked)} />{' '}
          Favorites only
        </label>
        <div className="row">
          <button className="btn primary" disabled={busy} onClick={() => edit(vault.entries.length)}>
            New entry
          </button>
          <button
            className="link"
            disabled={busy}
            onClick={() => {
              download('credentials.tsbackup', vault.encrypted);
              record('Encrypted backup exported');
            }}
          >
            Export backup
          </button>
          {backups && (
            <button
              className="link"
              disabled={busy}
              onClick={() => {
                if (confirm('Replace the encrypted cloud backup?'))
                  run(() => cloudBackup(vault.encrypted));
              }}
            >
              Back up to cloud
            </button>
          )}
        </div>
        <p role="status">{message}</p>
        {vault.entries.map(
          (item, i) =>
            (!favorites || item.favorite) &&
            [item.title, item.folder, item.username, item.url].some((v) =>
              v.toLowerCase().includes(search.toLowerCase()),
            ) && (
              <button key={i} className="row btn" disabled={busy} onClick={() => edit(i)}>
                <span>
                  {item.favorite ? '★ ' : ''}
                  {item.title}
                </span>
                <small>
                  {item.folder}{' '}
                  {item.password && vault.entries.some((v, j) => i !== j && v.password === item.password)
                    ? ' · Reused'
                    : item.password && item.password.length < 12
                      ? ' · Short'
                      : ''}
                </small>
              </button>
            ),
        )}
      </section>
      {entry ? (
        <form
          className="panel"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            commit(false);
          }}
        >
          <fieldset disabled={busy} className="stack">
            {Object.entries({
              title: 'Title',
              folder: 'Folder',
              username: 'Username',
              url: 'Website',
              password: 'Password',
            }).map(([field, label]) => (
              <label key={field}>
                {label}
                <input
                  required={field === 'title'}
                  maxLength={1024}
                  autoComplete="new-password"
                  type={field === 'password' && !visible ? 'password' : 'text'}
                  value={entry[field]}
                  onChange={(e) => update({ [field]: e.target.value })}
                />
              </label>
            ))}
            <div className="row">
              <button type="button" className="link" onClick={() => setVisible(!visible)}>
                {visible ? 'Hide' : 'Reveal'}
              </button>
              <button
                type="button"
                className="link"
                onClick={() => update({ password: randomPassword() })}
              >
                Generate
              </button>
              <button
                type="button"
                className="link"
                disabled={!entry.password}
                onClick={() => copy(entry.password, 'Password')}
              >
                Copy password
              </button>
            </div>
            <label>
              Secure notes
              <textarea
                rows={4}
                maxLength={32000}
                value={entry.notes}
                onChange={(e) => update({ notes: e.target.value })}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={entry.favorite}
                onChange={(e) => update({ favorite: e.target.checked })}
              />{' '}
              Favorite
            </label>
            <div className="row">
              <button className="btn primary">Save entry</button>
              <button type="button" className="link" onClick={() => edit(null)}>
                Cancel
              </button>
              {draft.index < vault.entries.length && (
                <button type="button" className="btn" onClick={() => commit(true)}>
                  Delete
                </button>
              )}
            </div>
          </fieldset>
        </form>
      ) : (
        <section className="panel">
          <p>Select an entry or create a credential or secure note.</p>
        </section>
      )}
    </div>
  );
}
