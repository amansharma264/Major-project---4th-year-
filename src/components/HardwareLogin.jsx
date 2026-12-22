'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Brand, Icon, Shield, Status } from './VaultUI';
import DeviceSettings from './DeviceSettings';
import UsbAction from './UsbAction';

export default function HardwareLogin({ onAuthenticated, cloud }) {
  const [hardwareState, setHardwareState] = useState({
    deviceConnected: false,
    pinLength: 0,
    locked: false,
    lockoutRemaining: 0,
    wrongAttempts: 0,
    attemptsLeft: 3,
    latestEvent: null,
    unlockTicket: null,
  });

  const [authError, setAuthError] = useState(null);
  const [pollFailed, setPollFailed] = useState(false);
  const [isVerifyingTicket, setIsVerifyingTicket] = useState(false);
  const [unlockSuccess, setUnlockSuccess] = useState(false);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [simulatedPin, setSimulatedPin] = useState('');
  const consumedTicketsRef = useRef(new Set());
  const onAuthRef = useRef(onAuthenticated);

  // Sound effect for keypad presses
  const playBuzzer = (freq = 880, dur = 0.08) => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = freq;
      gain.gain.value = 0.03;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    } catch {}
  };

  // Keep simulator device online via periodic heartbeat
  useEffect(() => {
    if (!simulatorOpen) return;
    const sendSimHeartbeat = () => {
      fetch('/api/hardware/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'heartbeat' }),
      }).catch(() => {});
    };
    sendSimHeartbeat();
    const interval = setInterval(sendSimHeartbeat, 2500);
    return () => clearInterval(interval);
  }, [simulatorOpen]);

  const handleSimKey = async (char) => {
    playBuzzer(char === '#' ? 1200 : char === '*' ? 440 : 800);
    if (char >= '0' && char <= '9') {
      if (simulatedPin.length >= 4) return;
      const nextPin = simulatedPin + char;
      setSimulatedPin(nextPin);
      await fetch('/api/hardware/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'digit', count: nextPin.length }),
      }).catch(() => {});
    } else if (char === '*') {
      setSimulatedPin('');
      await fetch('/api/hardware/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear' }),
      }).catch(() => {});
    } else if (char === '#') {
      await fetch('/api/hardware/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'submit', pin: simulatedPin }),
      }).catch(() => {});
      setSimulatedPin('');
    }
  };

  const handleQuickUnlock = async () => {
    playBuzzer(1100, 0.15);
    setSimulatedPin('');
    await fetch('/api/hardware/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'submit', demo: true }),
    }).catch(() => {});
  };

  useEffect(() => {
    onAuthRef.current = onAuthenticated;
  }, [onAuthenticated]);

  // Function to trade the ESP32 one-time unlock ticket for an HttpOnly session cookie
  const exchangeTicketForSession = useCallback(
    async (ticket) => {
      if (!ticket || consumedTicketsRef.current.has(ticket) || isVerifyingTicket) return;
      consumedTicketsRef.current.add(ticket);
      setIsVerifyingTicket(true);
      setUnlockSuccess(true);
      setAuthError(null);

      try {
        const res = await fetch('/api/auth/login-with-ticket', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ticket }),
        });

        const data = await res.json();
        if (res.ok && data.success) {
          setTimeout(() => {
            if (onAuthRef.current) onAuthRef.current();
          }, 1000);
        } else {
          setAuthError(data.error || 'Authentication failed. Please re-enter PIN on hardware.');
          setUnlockSuccess(false);
          setIsVerifyingTicket(false);
        }
      } catch (err) {
        setAuthError('Connection error while finalizing session: ' + err.message);
        setUnlockSuccess(false);
        setIsVerifyingTicket(false);
      }
    },
    [isVerifyingTicket],
  );

  const exchangeRef = useRef(exchangeTicketForSession);
  useEffect(() => {
    exchangeRef.current = exchangeTicketForSession;
  }, [exchangeTicketForSession]);

  // Setup Real-Time Stream (SSE) + Fallback Polling
  useEffect(() => {
    let eventSource = null;
    let pollInterval = null;
    let isMounted = true;

    const handleStateUpdate = (newState) => {
      if (!isMounted || !newState) return;
      setHardwareState((prev) => ({
        ...prev,
        ...newState,
      }));

      // If wrong attempt event or locked event received, update error messages
      if (newState.locked) {
        setAuthError(
          `Security Lockout: 3 wrong attempts. Cooldown: ${newState.lockoutRemaining || 30}s.`,
        );
      } else if (newState.latestEvent?.type === 'denied') {
        setAuthError(
          `Access Denied: Incorrect PIN. ${newState.attemptsLeft ?? 3 - (newState.wrongAttempts || 1)} attempt(s) remaining.`,
        );
      } else if (newState.latestEvent?.type === 'clear') {
        setAuthError(null);
      }

      // If an unlock ticket is ready from the hardware verification, claim it!
      if (newState.unlockTicket) {
        if (exchangeRef.current) exchangeRef.current(newState.unlockTicket);
      }
    };

    // 1. Try Server-Sent Events (SSE)
    if (!cloud)
      try {
        eventSource = new EventSource('/api/auth/stream');

        eventSource.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            handleStateUpdate(data);
          } catch {
            // ignore malformed data
          }
        };

        eventSource.onerror = () => {
          // Fallback to polling if SSE has any connection issue
          if (!pollInterval) {
            pollInterval = setInterval(fetchStatusFallback, 1000);
          }
        };
      } catch {
        // EventSource not supported or failed to construct
        pollInterval = setInterval(fetchStatusFallback, 1000);
      }

    // 2. Initial state & polling fallback function
    let polling = false;
    const fetchStatusFallback = async () => {
      if (polling) return;
      polling = true;
      try {
        const res = await fetch('/api/auth/status', {
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        });
        if (cloud && res.status === 401 && isMounted && !consumedTicketsRef.current.size) {
          location.reload();
          return;
        }
        if (cloud && isMounted) setPollFailed(!res.ok);
        if (res.ok) {
          const data = await res.json();
          if (data.hardware) {
            handleStateUpdate(data.hardware);
          }
        }
      } catch {
        if (cloud && isMounted) setPollFailed(true);
      } finally {
        polling = false;
      }
    };

    fetchStatusFallback();
    pollInterval = setInterval(fetchStatusFallback, cloud ? 750 : 1200);

    return () => {
      isMounted = false;
      if (eventSource) eventSource.close();
      if (pollInterval) clearInterval(pollInterval);
    };
  }, [cloud]);

  const { locked, deviceConnected, pinLength, lockoutRemaining, pendingSeconds } = hardwareState;
  const count = simulatorOpen ? simulatedPin.length : pinLength;
  return (
    <main className="gateway">
      <Brand />
      <section className="login panel">
        <div className="row">
          <span className="device">
            <Icon name="chip" />
            Hardware access
          </span>
          <Status online={deviceConnected} />
        </div>
        {locked ? (
          <div className="countdown" style={{ '--time': `${(lockoutRemaining / 30) * 360}deg` }}>
            <strong>{lockoutRemaining}s</strong>
          </div>
        ) : (
          <div className="beacon">
            <Shield />
          </div>
        )}
        <h1>{locked ? 'Vault locked' : unlockSuccess ? 'Unlocking vault…' : 'Unlock your vault'}</h1>
        <p>
          {locked
            ? 'Too many attempts. Wait before trying again.'
            : unlockSuccess
              ? 'Approval received. Verifying your session…'
              : cloud && deviceConnected
                ? 'Enter your PIN on the ESP32. When its screen shows four stars, press #.'
                : simulatorOpen
                  ? 'Enter the PIN below and press #.'
                  : deviceConnected
                    ? 'Enter your four-digit PIN on the ESP32 keypad.'
                    : 'Waiting for the ESP32 keypad to connect.'}
        </p>
        <div
          className="pins"
          role="status"
          aria-label={`${unlockSuccess ? 4 : count} of 4 digits entered`}
        >
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={unlockSuccess || i < count ? 'filled' : ''}>
              {unlockSuccess || i < count ? '●' : '–'}
            </span>
          ))}
        </div>
        {cloud && (
          <>
            {!locked && !unlockSuccess && (
              <p role="status">
                {pollFailed
                  ? 'Connection interrupted. Retrying…'
                  : deviceConnected
                    ? count === 4
                      ? 'Press # to submit or * to clear.'
                      : 'Only the count is shared. Your PIN stays on the ESP32.'
                    : 'Check the board’s Wi-Fi connection or unlock via USB.'}
              </p>
            )}
            {!!pendingSeconds && !unlockSuccess && !pollFailed && (
              <small role="timer">
                Step 2 of 2 · {Math.floor(pendingSeconds / 60)}:
                {String(pendingSeconds % 60).padStart(2, '0')} left to sign in
              </small>
            )}
          </>
        )}
        {!locked && authError && !authError.startsWith('Security Lockout') && (
          <p className="error" role="alert">
            {authError}
          </p>
        )}
        {hardwareState.paired === false && !unlockSuccess && (
          <p className="pending">
            {cloud
              ? 'Sign in again to receive an unlock.'
              : 'Open localhost on the vault computer and refresh this tab to receive the next unlock.'}
          </p>
        )}
        {!cloud && process.env.NODE_ENV === 'development' && (
          <div className="simulator">
            <button
              className="btn"
              disabled={isVerifyingTicket}
              aria-expanded={simulatorOpen}
              onClick={() => setSimulatorOpen(!simulatorOpen)}
            >
              <Icon name="keypad" />
              {simulatorOpen ? 'Close virtual keypad' : 'Open virtual keypad'}
            </button>
            {simulatorOpen && (
              <fieldset disabled={locked || isVerifyingTicket}>
                <div className="row">
                  <strong>Simulator</strong>
                  <button className="link" onClick={handleQuickUnlock}>
                    Quick unlock
                  </button>
                </div>
                <div className="keys">
                  {'123A456B789C*0#D'.split('').map((key) => (
                    <button
                      className={key === '#' ? 'btn primary' : 'btn'}
                      key={key}
                      disabled={/[A-D]/.test(key)}
                      onClick={() => handleSimKey(key)}
                    >
                      {key}
                    </button>
                  ))}
                </div>
                <small>* Clear &nbsp; · &nbsp; # Submit</small>
              </fieldset>
            )}
          </div>
        )}
        <DeviceSettings />
        <UsbAction />
      </section>
    </main>
  );
}
