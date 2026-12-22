export async function register() {
  if (
    process.env.NEXT_RUNTIME === 'nodejs' &&
    process.env.VERCEL !== '1' &&
    process.env.VAULT_CLOUD !== '1' &&
    process.env.NODE_ENV === 'production' &&
    process.env.VAULT_DISCOVERY !== 'off' &&
    !globalThis.vaultBonjour
  ) {
    const { Bonjour } = await import('bonjour-service');
    const port = Number(process.env.PORT || 3000);
    try {
      const failure = () => console.warn('mDNS unavailable; saved addresses still work.');
      const client = new Bonjour({}, failure);
      globalThis.vaultBonjour = client;
      client.publish({ name: `Triple Shield ${port}`, type: 'triple-vault', port }).on('error', failure);
    } catch {
      console.warn('Could not announce the vault on this network.');
    }
  }
}
