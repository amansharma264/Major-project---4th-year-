import { Brand, Icon, Status, Data } from './VaultUI';
import { useEffect, useRef, useState } from 'react';
import DeviceSettings from './DeviceSettings';

const pages = {
  overview: 'Overview',
  ingest: 'Vault store',
  extract: 'Retrieve',
  audit: 'Blockchain audit',
  specs: 'Security specs',
  security: 'Security center',
  lab: 'Steganography lab',
  files: 'File security',
  manager: 'Password manager',
};
const shortNames = [
  'Home',
  'Store',
  'Retrieve',
  'Audit',
  'Specs',
  'Security',
  'Lab',
  'Files',
  'Manager',
];
const layers = [
  [
    'chip',
    'Hardware access',
    'ESP32 keypad',
    'The paired board checks the PIN and signs the result. The server issues a single-use browser ticket.',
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
  const [collapsed, setCollapsed] = useState(false);
  const palette = useRef(null);
  const slides = useRef(null);
  const [slide, setSlide] = useState(0);
  const [query, setQuery] = useState('');
  const [light, setLight] = useState(() => localStorage.getItem('ts-theme') === 'light');
  useEffect(() => {
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
    localStorage.setItem('ts-theme', light ? 'light' : 'dark');
  }, [light]);
  function present() {
    palette.current.close();
    setSlide(0);
    slides.current.showModal();
  }
  useEffect(() => {
    window.scrollTo(0, 0);
    document
      .querySelector('nav [aria-current]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active]);
  useEffect(() => {
    function shortcuts(event) {
      if (document.querySelector('dialog[open]')) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        palette.current.showModal();
        return;
      }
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
    <div className={collapsed ? 'shell compact' : 'shell'}>
      <aside>
        <Brand />
        <nav aria-label="Vault">
          {Object.entries(pages).map(([id, title], index) => (
            <button
              key={id}
              title={`${title} · Alt+${index + 1}`}
              aria-label={title}
              aria-keyshortcuts={`Alt+${index + 1}`}
              aria-current={active === id ? 'page' : undefined}
              onClick={() => go(id)}
            >
              <Icon name={id} />
              <span className="full-name">{title}</span>
              <span className="short-name">{shortNames[index]}</span>
            </button>
          ))}
        </nav>
        <button
          className="sidefoot"
          onClick={() => setCollapsed(!collapsed)}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <Icon name={collapsed ? 'expand' : 'collapse'} />
          <span>Collapse sidebar</span>
        </button>
      </aside>
      <div className="workspace">
        <header>
          <Status online={online} />
          <DeviceSettings />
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
            <span>Lock vault</span>
          </button>
        </header>
        <main className="content">
          <div className="row page-heading">
            <h1>{active === 'overview' ? 'Vault overview' : pages[active]}</h1>
            <button className="btn" onClick={() => palette.current.showModal()}>
              Tools · Ctrl K
            </button>
          </div>
          {children}
        </main>
      </div>
      <dialog
        ref={palette}
        className="panel palette tools"
        aria-label="Commands"
        onClose={() => setQuery('')}
      >
        <div className="stack">
          <input
            aria-label="Find a page"
            placeholder="Find a page…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {Object.entries(pages)
            .filter(([, name]) => name.toLowerCase().includes(query.toLowerCase()))
            .map(([id, name]) => (
              <button
                className="link"
                key={id}
                onClick={() => {
                  palette.current.close();
                  go(id);
                }}
              >
                <Icon name={id} />
                {name}
              </button>
            ))}
          <div className="row">
            <button className="btn" onClick={() => setLight(!light)}>
              {light ? 'Dark' : 'Light'} theme
            </button>
            <button className="btn" onClick={present}>
              Presentation
            </button>
            <button className="link" onClick={() => palette.current.close()}>
              Close
            </button>
          </div>
        </div>
      </dialog>
      <dialog ref={slides} className="slides" aria-label="Security presentation">
        <div className="stack">
          <Brand />
          <div className="pipeline">
            {layers.map(([icon, title], i) => (
              <button key={icon} aria-pressed={slide === i} onClick={() => setSlide(i)}>
                <Icon name={icon} />
                {title}
              </button>
            ))}
          </div>
          <small>0{slide + 1} / 04</small>
          <h2>{layers[slide][2]}</h2>
          <p>{layers[slide][3]}</p>
          <div className="row">
            <button className="link" onClick={() => slides.current.close()}>
              Exit presentation
            </button>
            <button className="btn primary" onClick={() => setSlide((slide + 1) % layers.length)}>
              {slide === 3 ? 'Restart' : 'Next layer'}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
export function Overview({
  go,
  activity,
  wallet,
  status,
  hardware,
  minutes,
  setMinutes,
  grace,
  setGrace,
  clearClipboard,
  setClearClipboard,
}) {
  const info = hardware.deviceConnected && hardware.diagnostics;
  const states = [
    'Ready',
    'Ready',
    status === 'idle'
      ? wallet
        ? 'Wallet connected'
        : 'Optional'
      : status === 'success'
        ? 'Confirmed'
        : status === 'pending'
          ? 'Pending'
          : 'Failed',
  ];
  return (
    <>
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
      <div className="columns overview">
        <section className="panel">
          <div className="row">
            <h2>Security layers</h2>
            <button className="link" onClick={() => go('specs')}>
              View specs
            </button>
          </div>
          {layers.slice(1).map(([icon, title, detail], i) => (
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
                  (states[i] === 'Optional'
                    ? 'neutral'
                    : states[i] === 'Failed'
                      ? 'error'
                      : states[i] === 'Pending'
                        ? 'pending'
                        : 'ok')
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
          <small>Activity clears when you lock the vault.</small>
          <label className="row idle">
            Clear unchanged copies after 30 seconds
            <input
              type="checkbox"
              checked={clearClipboard}
              onChange={(e) => setClearClipboard(e.target.checked)}
            />
          </label>
          <small>Best effort while focused, with clipboard read permission already granted.</small>
          <label className="row idle">
            Lock after last Wi-Fi heartbeat
            <select value={grace} onChange={(e) => setGrace(Number(e.target.value))}>
              <option value={0}>Off</option>
              {(hardware.cloud ? [90, 120, 180] : [15, 30, 60]).map((n) => (
                <option key={n} value={n} disabled={!hardware.deviceConnected}>
                  {n} seconds
                </option>
              ))}
            </select>
          </label>
          <label className="row idle">
            Lock when inactive
            <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              {[1, 3, 5, 10, 15].map((n) => (
                <option key={n} value={n}>
                  {n} min
                </option>
              ))}
            </select>
          </label>
        </section>
      </div>
      <section className="panel diagnostics">
        <div className="row">
          <h2>Device diagnostics</h2>
          <Status online={hardware.deviceConnected} />
        </div>
        {info ? (
          <dl>
            {Object.entries({
              'Wi-Fi': info.ssid,
              Signal: `${info.rssi} dBm`,
              'Device IP': hardware.ip,
              Uptime: `${Math.floor(info.uptime / 3600)}h ${Math.floor(info.uptime / 60) % 60}m`,
              'Free heap': `${Math.round(info.heap / 1024)} KB`,
              Firmware: info.version,
              'Saved networks': info.profiles,
              'Last heartbeat': new Date(hardware.lastHeartbeat).toLocaleTimeString(),
            }).map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>
            {hardware.deviceConnected
              ? 'Detailed readings require ESP32 firmware 2.0.'
              : 'Waiting for the ESP32 heartbeat. Check Wi-Fi settings or exit setup with D.'}
          </p>
        )}
      </section>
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
        <div className="row">
          <h2>Compare a digest</h2>
          <small className="tag">Local only</small>
        </div>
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
        <div className="row">
          <h2>Ethereum registration</h2>
          <Icon name="audit" />
        </div>
        <small>Wallet</small>
        {wallet ? (
          <Data label="Wallet address" value={wallet} copy={copy} />
        ) : (
          <p>Wallet disconnected</p>
        )}
        <div className="row transaction">
          <small>Transaction</small>
          <strong
            className={{ idle: 'neutral', success: 'ok', pending: 'pending', error: 'error' }[status]}
          >
            {
              {
                idle: 'No transaction submitted',
                pending: 'Waiting for confirmation',
                success: 'Transaction confirmed',
                error: 'Registration failed',
              }[status]
            }
          </strong>
        </div>
        {tx && <Data label="Transaction hash" value={tx} copy={copy} />}
        <p>Use the Sepolia panel below for contract setup, registration and on-chain verification.</p>
      </section>
    </div>
  );
}
