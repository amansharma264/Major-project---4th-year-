import { ethers } from 'ethers';

export const ledgerAddress = () =>
  process.env.NEXT_PUBLIC_CONTRACT_ADDRESS || localStorage.getItem('ts-ledger') || '';
const CONTRACT_ABI = [
  'function registerHash(string memory _imageHash) public',
  'function verifyHash(string memory _imageHash) public view returns (bool, uint256, address)',
];

const SEPOLIA = 11155111n;

export async function connectWallet() {
  const wallet = window.ethereum;
  if (!wallet?.request) throw Error('Enable MetaMask in this browser profile and reload the page.');
  try {
    if (BigInt(await wallet.request({ method: 'eth_chainId' })) !== SEPOLIA) {
      await wallet.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: ethers.toQuantity(SEPOLIA) }],
      });
    }
    // Bind ethers after the switch so it never caches the previous chain.
    const provider = new ethers.BrowserProvider(wallet, SEPOLIA);
    if (BigInt(await wallet.request({ method: 'eth_chainId' })) !== SEPOLIA)
      throw Error('Select Ethereum Sepolia in MetaMask and try again.');
    await wallet.request({ method: 'eth_requestAccounts' });
    const signer = await provider.getSigner();
    await provider.getNetwork();
    return { provider, signer };
  } catch (error) {
    if (error.code === 4001) throw Error('Wallet request cancelled. Click Connect Wallet to retry.');
    if (error.code === -32002) throw Error('Open MetaMask to finish the pending request.');
    if (error.code === 4902)
      throw Error('In MetaMask, open Networks, enable Show test networks and select Sepolia.');
    throw error;
  }
}

async function artifact() {
  const response = await fetch('/ledger.json', { cache: 'no-store' });
  if (!response.ok) throw Error('Rebuild the app to compile the ledger.');
  return response.json();
}
async function ledger(address) {
  if (!ethers.isAddress(address)) throw Error('Set up the contract in Blockchain audit.');
  const { signer, provider } = await connectWallet();
  if (ethers.keccak256(await provider.getCode(address)) !== (await artifact()).runtime)
    throw Error('Address does not match this PasswordLedger build.');
  return new ethers.Contract(address, CONTRACT_ABI, signer);
}
export async function configureLedger(address) {
  if (process.env.NEXT_PUBLIC_CONTRACT_ADDRESS)
    throw Error('Ledger address fixed by server configuration.');
  await ledger(address);
  localStorage.setItem('ts-ledger', ethers.getAddress(address));
}
export function transactions() {
  try {
    return JSON.parse(localStorage.getItem('ts-receipts') || '[]').filter((t) =>
      /^0x[a-fA-F0-9]{64}$/.test(t.hash),
    );
  } catch {
    return [];
  }
}
function remember(hash, address) {
  try {
    localStorage.setItem(
      'ts-receipts',
      JSON.stringify([{ hash, address }, ...transactions()].slice(0, 30)),
    );
  } catch {
    /* The transaction is already confirmed. */
  }
}
export async function deployLedger() {
  if (ledgerAddress()) throw Error('A ledger is already selected.');
  const { signer } = await connectWallet();
  const contract = await new ethers.ContractFactory(
    CONTRACT_ABI,
    (await artifact()).bytecode,
    signer,
  ).deploy();
  await contract.waitForDeployment();
  const address = await contract.getAddress();
  remember(contract.deploymentTransaction().hash, address);
  localStorage.setItem('ts-ledger', address);
  return address;
}
export async function verifyDigest(hash) {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('Select a PNG or enter its SHA-256 digest.');
  const contract = await ledger(ledgerAddress());
  const [exists, time, owner] = await contract.verifyHash(hash);
  return exists ? { owner, date: new Date(Number(time) * 1000).toLocaleString() } : null;
}
export async function storeHashOnBlockchain(imageHash) {
  if (!/^[a-f0-9]{64}$/.test(imageHash)) throw Error('Invalid digest.');
  const contract = await ledger(ledgerAddress());
  if ((await contract.verifyHash(imageHash))[0])
    throw Error('Already registered. Check Blockchain audit.');
  const tx = await contract.registerHash(imageHash);
  const receipt = await tx.wait();
  if (receipt?.status !== 1) throw Error('Registration not confirmed.');
  remember(tx.hash, contract.target);
  return tx.hash;
}
