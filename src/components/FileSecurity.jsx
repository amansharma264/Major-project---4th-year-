import { useState } from 'react';
import { download, pngCanvas } from '@/utils/files';
import { pack, parseArchive, unpack } from '@/utils/archive';
import { extractDataFromCanvas, hideDataInCanvas } from '@/utils/stego';
import UsbAction from './UsbAction';

export default function FileSecurity({ record }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(null);
  const [output, setOutput] = useState([]);
  function reset() {
    setPending(null);
    setOutput([]);
    setMessage('');
  }
  async function finish(job, proof) {
    setBusy(true);
    try {
      const { archive, files, password, nonce, carrier } = job;
      if (nonce) record('USB file key approved');
      if (archive) {
        setOutput(await unpack(archive, password, proof));
        record('File archive recovered');
      } else {
        const text = await pack(files, password, nonce, proof);
        const items = [{ name: 'encrypted.tsvault', bytes: text }];
        if (carrier) {
          const capacity = Math.floor((carrier.width * carrier.height) / 8) - 7;
          if (text.length > capacity)
            throw Error(
              `Archive needs ${text.length} bytes. PNG holds ${Math.max(0, capacity)}. Choose a larger image or omit it.`,
            );
          hideDataInCanvas(carrier, text);
          const blob = await new Promise((resolve) => carrier.toBlob(resolve, 'image/png'));
          if (!blob) throw Error('PNG export failed.');
          items.push({ name: 'hidden.png', bytes: blob });
        }
        setOutput(items);
        record('File archive encrypted');
      }
      setMessage(nonce ? 'Ready to download. Press D to exit USB setup.' : 'Ready to download.');
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
      setPending(null);
    }
  }
  async function submit(e) {
    e.preventDefault();
    reset();
    setBusy(true);
    const form = e.currentTarget;
    const data = new FormData(form);
    const job = { password: data.get('password'), nonce: '' };
    try {
      if (open) {
        const input = data.get('archive');
        if (input.type === 'image/png') job.archive = extractDataFromCanvas(await pngCanvas(input));
        else if (input.size <= 8 * 1024 * 1024) job.archive = await input.text();
        else throw Error('Archive exceeds 8 MiB.');
        job.nonce = parseArchive(job.archive).nonce;
      } else {
        job.files = data.getAll('files');
        if (data.get('carrier').size) job.carrier = await pngCanvas(data.get('carrier'));
        if (data.has('hardware')) job.nonce = crypto.randomUUID().replaceAll('-', '');
      }
      if (job.nonce) setPending(job);
      else await finish(job);
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="columns tools">
      <section className="panel stack">
        <div className="row">
          {['Encrypt files', 'Recover files'].map((title, i) => (
            <button
              key={title}
              className={'btn ' + (open === !!i ? 'primary' : '')}
              disabled={busy || !!pending}
              onClick={() => {
                reset();
                setOpen(!!i);
              }}
            >
              {title}
            </button>
          ))}
        </div>
        <form key={String(open)} onSubmit={submit} onChange={reset} autoComplete="off">
          <fieldset className="stack" disabled={busy || !!pending}>
            {open ? (
              <label>
                Archive or hidden PNG
                <input name="archive" type="file" accept=".tsvault,image/png" required />
              </label>
            ) : (
              <>
                <label>
                  Files · 4 MiB total
                  <input name="files" type="file" multiple required />
                </label>
                <label>
                  Optional opaque carrier PNG
                  <input name="carrier" type="file" accept="image/png" />
                </label>
                <label>
                  <input type="checkbox" name="hardware" /> Require paired board and C via USB
                </label>
                <small>
                  Keep a private backup of the pairing key. Without it, protected archives cannot be
                  recovered.
                </small>
              </>
            )}
            <label>
              Archive password
              <input
                type="password"
                name="password"
                minLength={12}
                required
                autoComplete="new-password"
              />
            </label>
            <button className="btn primary">{open ? 'Decrypt archive' : 'Create archive'}</button>
          </fieldset>
        </form>
        {pending && (
          <>
            <UsbAction nonce={pending.nonce} onKey={(proof) => finish(pending, proof)} />
            <button disabled={busy} className="link" onClick={reset}>
              Discard request
            </button>
          </>
        )}
      </section>
      <section className="panel stack">
        <h2>Downloads</h2>
        <p role="status">
          {message || 'Files are processed in this tab. Leave this page to clear results.'}
        </p>
        {output.map(({ name, bytes }, i) => (
          <button className="btn" key={i} onClick={() => download(name, bytes)}>
            Download {name}
          </button>
        ))}
      </section>
    </div>
  );
}
