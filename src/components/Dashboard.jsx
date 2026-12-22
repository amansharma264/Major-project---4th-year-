import { Brand, Icon, Shield, Status, Data } from './VaultUI';
import { useEffect } from 'react';

const pages = {
  overview: 'Overview',
  ingest: 'Vault store',
  extract: 'Retrieve',
  audit: 'Blockchain audit',
  specs: 'Security specs',
};
const layers = [
  [
    'chip',
    'Hardware access',
    'ESP32 keypad',
    'The server checks the keypad PIN and issues a single-use login ticket. The simulator uses the same login flow.',
  ],
  [
    'ingest',
    'Encryption',
    'AES-256',
    'Your browser encrypts the secret with your master key. Save the key separately. You need it again to decrypt the file.',
  ],
  [
    'image',
    'Steganography',
    'PNG · LSB',
    'Each pixel stores one bit of ciphertext in its red channel. Keep the original downloaded PNG. Resizing, editing or recompressing it may destroy the payload.',
  ],
  [
    'audit',
    'Blockchain',
    'Ethereum',
    'Registration sends the SHA-256 digest of the PNG data URL to a configured contract through MetaMask. Comparing a digest locally does not query Ethereum or establish ownership.',
  ],
];
export function Dashboard({ active, go, online, wallet, connecting, connect, lock, copy, children }) {
  useEffect(() => {
    function shortcuts(event) {
      if (
        !event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.repeat ||
        event.target.matches('input,textarea,[contenteditable]')
      )
        return;
      const page = Object.keys(pages)[Number(event.key) - 1];
      if (page) {
        event.preventDefault();
        go(page);
      }
    }
    window.addEventListener('keydown', shortcuts);
    return () => window.removeEventListener('keydown', shortcuts);
  }, [go]);
  return (
    <div className="shell">
      <aside>
        <Brand />
        <nav aria-label="Vault">
          {Object.entries(pages).map(([id, title], index) => (
            <button
              key={id}
              title={`Alt+${index + 1}`}
              aria-keyshortcuts={`Alt+${index + 1}`}
              aria-current={active === id ? 'page' : undefined}
              onClick={() => go(id)}
            >
              <Icon name={id} />
              {title}
            </button>
          ))}
        </nav>
        <div className="sidefoot">
          <Icon name="chip" />
          <div>
            Hardware link
            <br />
            <Status online={online} />
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <Status online={online} />
          {wallet ? (
            <button
              className="btn"
              title={wallet}
              aria-label="Copy wallet address"
              onClick={() => copy(wallet, 'Wallet address')}
            >
              {wallet.slice(0, 6)}…{wallet.slice(-4)}
              <Icon name="copy" />
            </button>
          ) : (
            <button className="btn" onClick={connect} disabled={connecting}>
              <Icon name="wallet" />
              {connecting ? 'Connecting…' : 'Connect wallet'}
            </button>
          )}
          <button className="btn" onClick={lock}>
            <Icon name="ingest" />
            Lock vault
          </button>
        </header>
        <main className="content">
          <h1>{active === 'overview' ? 'Vault overview' : pages[active]}</h1>
          {children}
        </main>
      </div>
    </div>
  );
}
export function Overview({ go, online, activity, wallet, status, connect, connecting }) {
  const states = [
    online ? 'Online' : 'Offline',
    'Ready',
    'Ready',
    status === 'idle'
      ? wallet
        ? 'Wallet connected'
        : 'Disconnected'
      : status === 'success'
        ? 'Confirmed'
        : status === 'pending'
          ? 'Pending'
          : 'Failed',
  ];
  return (
    <>
      <section className="hero">
        <div>
          <h2>Protect a secret</h2>
          <p>Encrypt a password and hide it inside a PNG, or recover a secret from a saved image.</p>
          <div className="actions">
            <button className="btn primary" onClick={() => go('ingest')}>
              <Icon name="ingest" />
              Encrypt & hide
            </button>
            <button className="btn" onClick={() => go('extract')}>
              <Icon name="extract" />
              Retrieve secret
            </button>
          </div>
        </div>
        <Shield />
      </section>
      <div className="columns">
        <section className="panel">
          <div className="row">
            <h2>Security layers</h2>
            <button className="link" onClick={() => go('specs')}>
              View specs
            </button>
          </div>
          {layers.map(([icon, title, detail], i) => (
            <div key={title} className="item">
              <span className="tile">
                <Icon name={icon} />
              </span>
              <div>
                <strong>{title}</strong>
                <small>{detail}</small>
              </div>
              <span
                className={
                  'status ' +
                  (['Ready', 'Online', 'Confirmed', 'Wallet connected'].includes(states[i])
                    ? 'ok'
                    : 'pending')
                }
              >
                {states[i]}
              </span>
            </div>
          ))}
          <div className="row">
            <button className="link" onClick={() => go('audit')}>
              Audit a hash <Icon name="arrow" />
            </button>
            {!wallet && (
              <button className="link" disabled={connecting} onClick={connect}>
                Connect wallet
              </button>
            )}
          </div>
        </section>
        <section className="panel">
          <div className="row">
            <h2>Session activity</h2>
            <Icon name="clock" />
          </div>
          <ol className="timeline">
            {activity.map(({ time, text }, i) => (
              <li key={i}>
                <span>{text}</span>
                <time>{time}</time>
              </li>
            ))}
          </ol>
          <small>Only visible during this session.</small>
        </section>
      </div>
    </>
  );
}
export function Specs() {
  return (
    <section className="panel">
      {layers.map(([icon, title, detail, body]) => (
        <details key={icon} open>
          <summary>
            <Icon name={icon} />
            {title} · {detail}
          </summary>
          <p>{body}</p>
        </details>
      ))}
    </section>
  );
}
export function Audit({ hash, wallet, tx, status, copy, input, change, result, compare }) {
  return (
    <div className="columns">
      <section className="panel stack">
        <h2>Compare a digest</h2>
        <p>
          Check a SHA-256 digest against the latest PNG generated in this session. This is a local
          comparison only.
        </p>
        <label>
          Image digest
          <input
            placeholder="64 hexadecimal characters"
            value={input}
            onChange={(e) => change(e.target.value)}
          />
        </label>
        <button className="btn primary" onClick={compare}>
          Compare hash
        </button>
        <div role="status">
          {result && <strong className={result === 'Local match' ? 'ok' : 'pending'}>{result}</strong>}
        </div>
        {hash && <Data label="Latest image digest" value={hash} copy={copy} />}
      </section>
      <section className="panel stack">
        <h2>Ethereum registration</h2>
        {wallet ? (
          <Data label="Wallet address" value={wallet} copy={copy} />
        ) : (
          <p>Wallet disconnected</p>
        )}
        <strong>
          {
            {
              idle: 'No transaction submitted',
              pending: 'Waiting for confirmation',
              success: 'Transaction confirmed',
              error: 'Registration failed',
            }[status]
          }
        </strong>
        {tx && <Data label="Transaction hash" value={tx} copy={copy} />}
        <p>
          Registration requires a deployed contract. This dashboard does not read records from the
          blockchain.
        </p>
      </section>
    </div>
  );
}
