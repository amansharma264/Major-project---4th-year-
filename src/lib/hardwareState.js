import crypto from 'crypto';

// In-memory shared state across Next.js API route invocations in the same Node process
if (!globalThis.__vaultHardwareState) {
  globalThis.__vaultHardwareState = {
    lastHeartbeat: 0,
    deviceIp: null,
    pinLength: 0,
    wrongAttempts: 0,
    lockedUntil: 0,
    activeUnlockTicket: null,
    ticketExpiresAt: 0,
    latestEvent: {
      type: 'init',
      timestamp: Date.now(),
      message: 'Vault hardware system initialized',
    },
  };
}

const state = globalThis.__vaultHardwareState;

const MAX_ATTEMPTS = 3;
const LOCKOUT_DURATION_MS = 30000; // 30 seconds
const HEARTBEAT_TIMEOUT_MS = 8000; // 8 seconds offline threshold

export function logEvent(text) {
  state.history ??= [];
  state.history.unshift({ text, time: new Date().toISOString() });
  state.history.length = Math.min(state.history.length, 100);
}

export function emergencyLock() {
  state.activeUnlockTicket = null;
  state.usb = null;
  logEvent('Emergency lock');
}

export function usbChallenge(browser) {
  if (!browser || browser !== state.browser || state.browserUntil <= Date.now() || isLocked())
    return null;
  const nonce = crypto.randomBytes(16).toString('hex');
  state.usb = { browser, nonce, until: Date.now() + 30000 };
  return nonce;
}
export function consumeUsb(browser, nonce) {
  const challenge = state.usb;
  if (
    !challenge ||
    challenge.browser !== browser ||
    browser !== state.browser ||
    challenge.nonce !== nonce ||
    challenge.until <= Date.now()
  )
    return false;
  state.usb = null;
  return true;
}

export function armBrowser() {
  state.browser = crypto.randomUUID();
  state.activeUnlockTicket = null;
  state.browserUntil = Date.now() + 120000;
  return state.browser;
}

export function isDeviceOnline() {
  return Date.now() - state.lastHeartbeat < HEARTBEAT_TIMEOUT_MS;
}

export function isLocked() {
  if (state.lockedUntil && state.lockedUntil <= Date.now()) {
    state.lockedUntil = 0;
    state.wrongAttempts = 0;
  }
  return Date.now() < state.lockedUntil;
}

export function getRemainingLockoutSeconds() {
  if (!isLocked()) return 0;
  return Math.max(0, Math.ceil((state.lockedUntil - Date.now()) / 1000));
}

export function recordHeartbeat(ip = null, diagnostics = null) {
  if (!isDeviceOnline()) logEvent('Hardware connected');
  if (state.diagnostics && diagnostics && state.diagnostics.ssid !== diagnostics.ssid)
    logEvent('Wi-Fi changed');
  state.diagnostics = diagnostics;
  state.lastHeartbeat = Date.now();
  if (ip) state.deviceIp = ip;
  state.latestEvent = {
    type: 'heartbeat',
    timestamp: Date.now(),
  };
}

export function recordKeypadEvent(type, count = 0) {
  state.lastHeartbeat = Date.now();

  if (type === 'digit') {
    state.pinLength = Math.min(4, Math.max(0, Number(count) || 0));
    state.latestEvent = {
      type: 'digit',
      count: state.pinLength,
      timestamp: Date.now(),
    };
  } else if (type === 'clear') {
    state.pinLength = 0;
    state.latestEvent = {
      type: 'clear',
      timestamp: Date.now(),
    };
  }
}

export function recordVerification(valid, source = 'hardware') {
  if (source !== 'usb') state.lastHeartbeat = Date.now();

  // Check lockout status
  if (isLocked()) {
    const remaining = getRemainingLockoutSeconds();
    state.latestEvent = {
      type: 'locked',
      remaining,
      timestamp: Date.now(),
    };
    return {
      success: false,
      locked: true,
      attemptsLeft: 0,
      remainingSeconds: remaining,
      message: `System locked for ${remaining} more seconds`,
    };
  }

  if (valid) {
    logEvent('PIN accepted');
    // Correct PIN
    state.wrongAttempts = 0;
    state.pinLength = 0;
    state.lockedUntil = 0;

    // Generate single-use cryptographically secure ticket valid for 30s
    const ticket = crypto.randomUUID();
    state.activeUnlockTicket = state.browser && state.browserUntil > Date.now() ? ticket : null;
    state.ticketSource = source;
    state.ticketExpiresAt = Date.now() + 30000;

    state.latestEvent = {
      type: 'granted',
      timestamp: Date.now(),
    };

    return {
      success: true,
      message: 'Access Granted',
    };
  } else {
    // Wrong PIN
    state.wrongAttempts += 1;
    logEvent('PIN rejected');
    state.pinLength = 0;
    const remainingAttempts = Math.max(0, MAX_ATTEMPTS - state.wrongAttempts);

    if (state.wrongAttempts >= MAX_ATTEMPTS) {
      state.lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
      logEvent('Keypad locked');
      state.latestEvent = {
        type: 'locked',
        remaining: 30,
        timestamp: Date.now(),
      };
      return {
        success: false,
        locked: true,
        attemptsLeft: 0,
        remainingSeconds: 30,
        message: 'Maximum attempts exceeded. 30-second lockout engaged.',
      };
    } else {
      state.latestEvent = {
        type: 'denied',
        attemptsLeft: remainingAttempts,
        timestamp: Date.now(),
      };
      return {
        success: false,
        locked: false,
        attemptsLeft: remainingAttempts,
        message: `Incorrect PIN. ${remainingAttempts} attempts remaining.`,
      };
    }
  }
}

export function consumeUnlockTicket(ticket, browser) {
  if (
    state.activeUnlockTicket &&
    browser &&
    browser === state.browser &&
    ticket &&
    state.activeUnlockTicket === ticket &&
    Date.now() < state.ticketExpiresAt
  ) {
    // Single-use consumption
    state.activeUnlockTicket = null;
    state.ticketExpiresAt = 0;
    state.browser = null;
    return state.ticketSource;
  }
  return false;
}

export function getPublicHardwareState(browser, authenticated = false) {
  const owner = browser && browser === state.browser && state.browserUntil > Date.now();
  if (owner) state.browserUntil = Date.now() + 120000;
  const online = isDeviceOnline();
  if (!online && state.lastHeartbeat && state.offlineAt !== state.lastHeartbeat) {
    state.offlineAt = state.lastHeartbeat;
    logEvent('Hardware heartbeat lost');
  }
  const locked = isLocked();
  const lockoutRemaining = getRemainingLockoutSeconds();

  return {
    paired: Boolean(owner),
    ...(authenticated
      ? { diagnostics: state.diagnostics, ip: state.deviceIp, history: state.history || [] }
      : {}),
    deviceConnected: online,
    lastHeartbeat: state.lastHeartbeat,
    pinLength: state.pinLength,
    locked,
    lockoutRemaining,
    wrongAttempts: state.wrongAttempts,
    attemptsLeft: locked ? 0 : Math.max(0, MAX_ATTEMPTS - state.wrongAttempts),
    latestEvent: state.latestEvent,
    // Only return unlock ticket if it is active and valid (used by web client to exchange for cookie)
    unlockTicket:
      owner && state.activeUnlockTicket && Date.now() < state.ticketExpiresAt
        ? state.activeUnlockTicket
        : null,
  };
}
