// Newline-delimited messages share the UART with diagnostic output. Ignore
// everything except a matching response from the provisioning firmware.
export async function openDevice(onDisconnect) {
  const port = await navigator.serial.requestPort();
  await port.open({ baudRate: 115200 });
  const reader = port.readable.getReader();
  const decoder = new TextDecoder();
  let pending,
    closed = false,
    sequence = 0;

  async function close() {
    if (closed) return;
    closed = true;
    pending?.reject(new Error('USB connection closed.'));
    await reader.cancel().catch(() => {});
    reader.releaseLock();
    await port.close().catch(() => {});
  }

  async function read() {
    let buffer = '';
    try {
      while (!closed) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        if (buffer.length > 16384) buffer = '';
        for (const line of lines) {
          if (!pending || !line.startsWith('VAULT1 ')) continue;
          try {
            const response = JSON.parse(line.slice(7));
            if (response.device === 'triple-shield/1' && response.id === pending.id)
              pending.resolve(response);
          } catch {
            /* Discard partial frames during a board reset. */
          }
        }
      }
    } catch {
      /* USB removed */
    }
    if (!closed) {
      onDisconnect();
      await close();
    }
  }
  void read();

  async function send(action, fields = {}) {
    if (closed || pending) throw new Error('USB is not ready.');
    const id = ++sequence;
    const bytes = new TextEncoder().encode(`VAULT1 ${JSON.stringify({ id, action, ...fields })}\n`);
    let timer;
    try {
      return await new Promise((resolve, reject) => {
        pending = { id, resolve, reject };
        timer = setTimeout(
          () => reject(new Error('No reply. Press A on the physical keypad, then refresh status.')),
          action === 'status' ? 2500 : ['test', 'save'].includes(action) ? 50000 : 32000,
        );
        const writer = port.writable.getWriter();
        writer
          .write(bytes)
          .finally(() => writer.releaseLock())
          .catch(reject);
      });
    } finally {
      clearTimeout(timer);
      pending = null;
    }
  }
  return { send, close };
}
