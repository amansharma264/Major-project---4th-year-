import { useRef, useEffect, useState } from 'react';
import { openDevice } from '@/utils/serial';

async function auth(data) {
  const response = await fetch('/api/auth/usb', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!response.ok) throw Error('USB login rejected. Check PIN, lockout and pending browser.');
  return response;
}

export default function UsbAction({ nonce, onKey }) {
  const device = useRef(null);
  const mounted = useRef(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  function close() {
    device.current?.close();
    device.current = null;
    setReady(false);
  }
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      device.current?.close();
    };
  }, []);
  async function run() {
    setBusy(true);
    try {
      if (!device.current) {
        if (!navigator.serial) throw Error('Use desktop Chrome or Edge on localhost.');
        device.current = await openDevice(() => {
          setReady(false);
          device.current = null;
          setMessage('USB disconnected.');
        });
        if (!mounted.current) {
          close();
          return;
        }
        setReady(true);
        setMessage('Press A on the keypad, then continue here. Firmware 3 required.');
        return;
      }
      setMessage(
        nonce
          ? 'Press C to release the file key or D to cancel.'
          : 'Enter your PIN on the keypad, then press #. D cancels.',
      );
      const challengeData = nonce ? { nonce } : await (await auth({ start: true })).json();
      const challenge = challengeData.nonce;
      const reply = await device.current.send(nonce ? 'fileKey' : 'login', {
        nonce: challenge,
        cloud: !!challengeData.cloud,
      });
      if (nonce && reply.result === 'approved' && /^[a-f0-9]{64}$/.test(reply.key))
        await onKey(reply.key);
      else if (!nonce && reply.result === 'signed')
        await auth({ nonce: challenge, verified: reply.verified, signature: reply.signature });
      else throw Error('Request cancelled or unsupported.');
      setMessage('Completed. Press D to exit USB setup.');
      close();
    } catch (error) {
      close();
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <button className="link" disabled={busy} onClick={run}>
        {ready ? 'Continue on keypad' : nonce ? 'Authorize file via USB' : 'Unlock via USB'}
      </button>
      {ready && !busy && (
        <button
          className="btn"
          onClick={() => {
            close();
            setMessage('Press D to exit setup.');
          }}
        >
          Cancel
        </button>
      )}
      <small role="status">{message}</small>
    </div>
  );
}
