import { useEffect, useRef, useState } from 'react';
import { Wifi, X, Usb, RefreshCw } from 'lucide-react';
import { openDevice } from '@/utils/serial';

const results = {
  forgotten: 'Network removed.',
  reconnecting: 'Reconnecting. Refresh status in a few seconds.',
  full: 'Five networks are already saved. Forget one first.',
  changed: 'Device PIN changed for online and offline use. Press D to exit.',
  cancelled: 'PIN change cancelled.',
  pin_failed: 'Incorrect current PIN. Three failures lock the device.',
  ready: 'Setup authorized. Select a 2.4 GHz network.',
  tested: 'Wi-Fi and server verified. The previous connection was restored. Save to apply.',
  saved: 'Settings saved on the ESP32. Press D on the keypad to resume vault access.',
  scanned: 'Scan complete. Select a network or enter its name manually.',
  scan_failed: 'Scan failed. Retry or enter the network name manually.',
  invalid: 'Check the Wi-Fi details and LAN address or Vercel hostname (port 443, firmware 4).',
  wifi_failed: 'Wi-Fi connection failed. Check the network and password. Previous settings retained.',
  server_failed:
    'Could not verify the vault server. Check the LAN address, port, firewall and matching device token. Previous settings retained.',
  storage_failed: 'Could not update the device storage.',
  restarting: 'Restart requested. Reconnect USB after the device restarts.',
};

export default function DeviceSettings() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="btn wifi-button"
        aria-label="Wi-Fi settings"
        title="Wi-Fi settings"
        onClick={() => setOpen(true)}
      >
        <Wifi size={18} />
        <span>Wi-Fi settings</span>
      </button>
      {open && <Settings onClose={() => setOpen(false)} />}
    </>
  );
}

function Settings({ onClose }) {
  const dialog = useRef(null);
  const serial = useRef(null);
  const password = useRef(null);
  const [connected, setConnected] = useState(false);
  const [device, setDevice] = useState(null);
  const [networks, setNetworks] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [ssid, setSsid] = useState('');
  const vercel = location.hostname.endsWith('.vercel.app');
  const [host, setHost] = useState(vercel ? location.hostname : '');
  const [port, setPort] = useState(vercel ? '443' : location.port || '3000');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const usb = Boolean(navigator.serial && window.isSecureContext);

  useEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    return () => {
      modal.close();
      const current = serial.current;
      serial.current = null;
      current?.close();
    };
  }, []);

  async function detect() {
    setFailed(false);
    try {
      const response = await fetch('/api/network/info', { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const data = await response.json();
      setAddresses(data.addresses);
      if (data.addresses.length === 1) setHost(data.addresses[0]);
      setMessage(
        data.addresses.length
          ? 'Select the address on the ESP32’s network. Use a server listening on the LAN.'
          : 'No private IPv4 address detected. Enter one manually.',
      );
    } catch {
      setFailed(true);
      setMessage('Automatic detection requires localhost. Enter the server’s LAN IP manually.');
    }
  }

  async function run(action, options = {}) {
    if (busy) return;
    if (action === 'reset' && !confirm('Forget the saved Wi-Fi and server and restart in setup mode?'))
      return;
    if (action === 'restart' && !confirm('Restart the ESP32?')) return;
    setBusy(action);
    setFailed(false);
    setMessage('');
    try {
      if (action === 'connect') {
        const link = await openDevice(() => {
          setConnected(false);
          setDevice(null);
          setNetworks([]);
          setFailed(true);
          setMessage('USB disconnected.');
        });
        if (!dialog.current) {
          await link.close();
          return;
        }
        serial.current = link;
        setConnected(true);
        setMessage(
          'Press A on the physical keypad now. When the OLED says USB setup, click Refresh status.',
        );
        return;
      }
      const writing = action === 'save' || action === 'test';
      const fields = writing
        ? { ssid, password: password.current.value, host: host.trim(), port: Number(port) }
        : {};
      const reply = await serial.current.send(action, { ...fields, ...options });
      if (!device && reply.url) {
        const url = new URL(reply.url);
        setSsid(reply.ssid);
        setHost(url.hostname);
        setPort(url.port || (url.protocol === 'https:' ? '443' : '80'));
      }
      if (reply.networks) setNetworks(reply.networks.filter((n) => n.ssid));
      if (reply.result === 'saved' && password.current) password.current.value = '';
      setDevice(reply);
      setFailed(reply.result === 'invalid' || reply.result.endsWith('_failed'));
      if (reply.result === 'restarting') {
        await serial.current.close();
        serial.current = null;
        setConnected(false);
        setDevice(null);
        setNetworks([]);
      }
      setMessage(results[reply.result] || 'Unexpected device response.');
    } catch (err) {
      setFailed(true);
      if (action !== 'connect') setDevice(null);
      setMessage(
        err.name === 'NotFoundError'
          ? 'No USB device selected.'
          : action === 'connect'
            ? 'Could not open USB. Close any serial monitor and try again.'
            : err.message,
      );
    } finally {
      setBusy('');
    }
  }

  return (
    <dialog ref={dialog} className="settings panel" aria-labelledby="network-title" onCancel={onClose}>
      <div className="row">
        <h2 id="network-title">Wi-Fi settings</h2>
        <button aria-label="Close settings" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <p>
        Requires the setup firmware. Use the physical keypad with no PIN entered. Press D to exit setup.
      </p>
      <details open={!usb}>
        <summary>
          <Wifi size={18} />
          Set up from a phone
        </summary>
        <p>
          Press B. Join the Vault hotspot using the password shown on the OLED. Stay connected even
          without internet. Open <strong>http://192.168.4.1</strong> within five minutes.
        </p>
      </details>
      {usb ? (
        <div className="row">
          {!connected ? (
            <button className="btn primary" disabled={!!busy} onClick={() => run('connect')}>
              <Usb size={18} />
              Connect USB
            </button>
          ) : (
            <>
              <span className="status ok">USB open</span>
              <button className="btn" disabled={!!busy} onClick={() => run('status')}>
                <RefreshCw size={16} />
                Refresh status
              </button>
            </>
          )}
        </div>
      ) : (
        <small>
          Use desktop Chrome or Edge on localhost or HTTPS. Cloud connections require firmware 4.
        </small>
      )}
      <div className={failed ? 'feedback failed' : 'feedback'} role="status">
        {busy
          ? busy === 'pin'
            ? 'Press C on the physical keypad within 15 seconds to confirm. D cancels.'
            : busy === 'connect'
              ? 'Choose the ESP32 serial port…'
              : 'Waiting for the ESP32…'
          : message}
      </div>
      {device && (
        <>
          <small>
            {device.connected
              ? `${device.ssid} · ${device.ip} · ${device.rssi} dBm`
              : 'Wi-Fi disconnected'}
            <br />
            Saved server: {device.url || 'Not configured'}
          </small>
          {device.profiles && (
            <>
              <details>
                <summary>Saved networks ({device.profiles.length}/5)</summary>
                {device.profiles.map((name) => (
                  <div className="row" key={name}>
                    {name}
                    <button
                      className="link"
                      disabled={!!busy}
                      onClick={() => {
                        if (confirm(`Forget ${name}?`)) run('forget', { ssid: name });
                      }}
                    >
                      Forget
                    </button>
                  </div>
                ))}
                <button
                  className="link"
                  disabled={!!busy || !device.profiles.length}
                  onClick={() => run('reconnect')}
                >
                  Reconnect now
                </button>
              </details>
              <details>
                <summary>Change keypad PIN</summary>
                <form
                  autoComplete="off"
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const { current, next, repeat } = Object.fromEntries(new FormData(form));
                    if (next !== repeat || current === next) {
                      setFailed(true);
                      setMessage('Choose a different PIN and repeat it exactly.');
                      return;
                    }
                    form.reset();
                    run('pin', { current, next });
                  }}
                >
                  {['current', 'next', 'repeat'].map((field, i) => (
                    <label key={field}>
                      {['Current PIN', 'New PIN', 'Repeat new PIN'][i]}
                      <input
                        required
                        type="password"
                        autoComplete="new-password"
                        inputMode="numeric"
                        name={field}
                        maxLength={4}
                        pattern="[0-9]{4}"
                      />
                    </label>
                  ))}
                  <button className="btn" disabled={!!busy}>
                    Request PIN change
                  </button>
                </form>
              </details>
            </>
          )}
          <form
            autoComplete="off"
            onSubmit={(e) => {
              e.preventDefault();
              run(e.nativeEvent.submitter?.value || 'test');
            }}
          >
            <fieldset disabled={!!busy} className="stack">
              <div className="row">
                <label htmlFor="ssid">Wi-Fi name</label>
                <button className="link" type="button" onClick={() => run('scan')}>
                  Scan networks
                </button>
              </div>
              {networks.length > 0 && (
                <select
                  aria-label="Nearby networks"
                  value=""
                  onChange={(e) => {
                    setSsid(e.target.value);
                    password.current.value = '';
                  }}
                >
                  <option value="" disabled>
                    Choose a network
                  </option>
                  {networks.map((n, i) => (
                    <option key={i} value={n.ssid}>
                      {n.ssid} · {n.rssi} dBm
                    </option>
                  ))}
                </select>
              )}
              <input
                id="ssid"
                required
                maxLength={32}
                value={ssid}
                onChange={(e) => setSsid(e.target.value)}
              />
              <label>
                Wi-Fi password
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={63}
                  placeholder="Blank only for an open network"
                  ref={password}
                />
              </label>
              <div className="row">
                <label htmlFor="host">LAN IPv4 or Vercel hostname</label>
                <button
                  className="link"
                  type="button"
                  onClick={
                    vercel
                      ? () => {
                          setHost(location.hostname);
                          setPort('443');
                        }
                      : detect
                  }
                >
                  {vercel ? 'Use this cloud server' : 'Detect IP'}
                </button>
              </div>
              {addresses.length > 1 && (
                <select aria-label="LAN addresses" value="" onChange={(e) => setHost(e.target.value)}>
                  <option value="" disabled>
                    Select adapter address
                  </option>
                  {addresses.map((ip) => (
                    <option key={ip}>{ip}</option>
                  ))}
                </select>
              )}
              <input
                id="host"
                required={!device.profiles}
                value={host}
                placeholder={device.profiles ? 'Blank for automatic discovery' : '192.168.1.20'}
                onChange={(e) => {
                  setHost(e.target.value);
                  if (e.target.value.endsWith('.vercel.app')) setPort('443');
                }}
              />
              <label>
                Port (443 for Vercel HTTPS)
                <input
                  required
                  type="number"
                  min="1"
                  max="65535"
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                />
              </label>
              <small>
                Enter the password for each new setup. It goes directly to the ESP32 over USB. Test
                restores the previous connection.
              </small>
              <div className="row">
                <button className="btn" value="test">
                  Test connection
                </button>
                <button className="btn primary" value="save">
                  Save &amp; connect
                </button>
              </div>
              <details>
                <summary>Device controls</summary>
                <div className="row">
                  <button type="button" className="link" onClick={() => run('restart')}>
                    Restart ESP32
                  </button>
                  <button type="button" className="link" onClick={() => run('reset')}>
                    Reset network
                  </button>
                </div>
              </details>
            </fieldset>
          </form>
        </>
      )}
    </dialog>
  );
}
