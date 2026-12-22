import { execFileSync } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { command, ownerHash } from '../src/lib/cloudStore.js';

const env = process.env;
const managed = process.argv.includes('--managed');
const link = '.vercel/triple-shield.json';
const stored = existsSync(link) ? JSON.parse(readFileSync(link, 'utf8')) : null;
const name = stored?.name || `triple-shield-${randomBytes(5).toString('hex')}`;
const origin = `https://${name}.vercel.app`;
let team = stored?.team || env.VERCEL_TEAM_ID;
async function api(path, data) {
  if (managed) {
    const args = ['api', path, '--raw', '--non-interactive'];
    if (team) args.push('--scope', team);
    if (data) args.push('--input', '-', '-X', 'POST');
    let output;
    try {
      output = execFileSync(env.VERCEL_CLI || 'vercel', args, {
        encoding: 'utf8',
        input: data ? JSON.stringify(data) : undefined,
        stdio: ['pipe', 'pipe', 'pipe'],
        maxBuffer: 8 * 1024 * 1024,
      });
    } catch (error) {
      const code = String(error.stderr || '').match(/\b[45]\d\d\b/)?.[0] || 'request error';
      throw Error(`Vercel ${path}: ${code}`);
    }
    return JSON.parse(output);
  }
  const url = new URL('https://api.vercel.com' + path);
  if (team) url.searchParams.set('teamId', team);
  const response = await fetch(url, {
    method: data ? 'POST' : 'GET',
    redirect: 'error',
    headers: { Authorization: `Bearer ${env.VERCEL_TOKEN}`, 'Content-Type': 'application/json' },
    body: data && JSON.stringify(data),
  });
  const body = await response.json();
  if (!response.ok) {
    const code = String(body.error?.code || 'unknown')
      .replace(/[^a-z_]/gi, '')
      .slice(0, 50);
    throw Error(`Vercel ${path.split('?')[0]}: ${response.status} ${code}`);
  }
  return body;
}
function files() {
  const paths = execFileSync('git', ['ls-files', '-z', 'src', 'public'], { encoding: 'utf8' })
    .split('\0')
    .filter((path) => /^(src|public)\/[\w./-]+\.(jsx?|css|ico|png|svg|html)$/.test(path));
  paths.push(
    'scripts/ledger.mjs',
    'contracts/PasswordLedger.sol',
    'package.json',
    'package-lock.json',
    'next.config.mjs',
    'postcss.config.mjs',
    'jsconfig.json',
  );
  if (!paths.includes('src/lib/cloud.js') || !paths.includes('src/app/api/auth/owner/route.js'))
    throw Error('Commit the web sources before deploying.');
  return paths.map((file) => ({ file, data: readFileSync(file, 'base64'), encoding: 'base64' }));
}
async function main() {
  const rotate = process.argv.includes('--change-password');
  const password = env.NEW_CLOUD_PASSWORD;
  const confirmation = env.CONFIRM_CLOUD_PASSWORD;
  delete env.NEW_CLOUD_PASSWORD;
  delete env.CONFIRM_CLOUD_PASSWORD;
  if (rotate) {
    if (!managed || !stored?.project || !stored.team || !/^triple-shield-[0-9a-f]{10}$/.test(name))
      throw Error('No existing managed project.');
    if (!password || password !== confirmation || password.trim() !== password ||
        Array.from(password).length < 8 || password.length > 256 || /[\r\n]/.test(password))
      throw Error('Choose matching passwords of 8–256 characters without surrounding whitespace.');
  }
  const sources = files();
  if (process.argv.includes('--check')) {
    console.log(
      `Validated ${sources.length} deployment files. No firmware or environment files included.`,
    );
    return;
  }
  if (!managed && !env.VERCEL_TOKEN) throw Error('Vercel token required.');
  if (!team) {
    const { teams } = await api('/v2/teams');
    if (teams.length !== 1) throw Error('Specify VERCEL_TEAM_ID for the intended workspace.');
    team = teams[0].id;
  }
  if (process.argv.includes('--status')) {
    if (!stored?.deployment) throw Error('No existing deployment.');
    const current = await api(`/v13/deployments/${stored.deployment}`);
    console.log(origin, current.readyState);
    return;
  }
  let project = stored?.project;
  if (rotate) {
    const updated = await api(`/v10/projects/${project}/env?upsert=true`, {
      key: 'VAULT_OWNER_HASH', target: ['production'], type: 'sensitive',
      value: ownerHash(password, origin),
    });
    if (updated.failed?.length || updated.error) throw Error('Vercel password update failed.');
  }
  if (!project) {
    if (managed && existsSync('.vercel/project.json')) throw Error('Existing Vercel link detected.');
    const password = managed ? readFileSync(0, 'utf8').trim() : env.VAULT_ACCESS_KEY;
    if (!password || password.trim() !== password || password.length < 20 || password.length > 256)
      throw Error('Choose a unique cloud access key of 20–256 characters.');
    const pairing = readFileSync('.env.local', 'utf8').match(
      /^ESP32_PAIRING_KEY=([a-f0-9]{64})\s*$/m,
    )?.[1];
    if (!pairing) throw Error('Local pairing settings missing.');
    const derived = createHmac('sha256', pairing).update('cloud-device-v1').digest('hex');
    const test = 'ts:check:' + randomBytes(16).toString('hex');
    if (
      !managed &&
      ((await command('SET', test, 'ok', 'EX', 30)) !== 'OK' ||
        (await command('GETDEL', test)) !== 'ok' ||
        (await command('EVAL', 'return 1', 0)) !== 1)
    )
      throw Error('Redis validation failed.');
    if (!managed) console.log('Redis read, write and atomic commands verified.');
    const settings = {
      VAULT_CLOUD: '1',
      VAULT_ORIGIN: origin,
      VAULT_OWNER_HASH: ownerHash(password, origin),
      VAULT_CLOUD_DEVICE_KEY: derived,
      ...(!managed
        ? {
            UPSTASH_REDIS_REST_URL: env.UPSTASH_REDIS_REST_URL,
            UPSTASH_REDIS_REST_TOKEN: env.UPSTASH_REDIS_REST_TOKEN,
          }
        : {}),
    };
    const environmentVariables = Object.entries(settings).map(([key, value]) => ({
      key,
      value,
      target: ['production'],
      type: 'sensitive',
    }));
    const created = await api('/v11/projects', {
      name,
      framework: 'nextjs',
      publicSource: false,
      environmentVariables,
    });
    project = created.id;
    if (!project || created.name !== name) throw Error('Vercel project not confirmed.');
    mkdirSync('.vercel', { recursive: true });
    writeFileSync(link, JSON.stringify({ name, team, project }), { flag: 'wx' });
    if (managed) {
      writeFileSync(
        '.vercel/project.json',
        JSON.stringify({ projectId: project, orgId: team, projectName: name }),
        { flag: 'wx' },
      );
      console.log('Project created. Connect Redis before deployment:', name);
      return;
    }
  }
  const deployed = await api('/v13/deployments', {
    name,
    project,
    files: sources,
    target: 'production',
    projectSettings: { framework: 'nextjs' },
  });
  writeFileSync(link, JSON.stringify({ name, team, project, deployment: deployed.id }));
  console.log('Production deployment submitted:', origin);
  if (rotate) {
    execFileSync(env.VERCEL_CLI || 'vercel',
      ['inspect', deployed.id, '--wait', '--timeout', '4m', '--scope', team], { stdio: 'pipe' });
    const current = await api(`/v13/deployments/${deployed.id}`);
    if (current.readyState !== 'READY') throw Error('Vercel deployment is not ready.');
    execFileSync(process.execPath, ['scripts/check-hosted.mjs', '--owner'], {
      input: password, stdio: ['pipe', 'inherit', 'inherit'],
    });
  }
}
main().catch((error) => {
  console.error(
    error.message.startsWith('Vercel ') ||
      /^(Specify |Choose |Local pairing|Redis |No existing|Commit the)/.test(error.message)
      ? error.message
      : 'Deployment failed. Check private credentials and service availability.',
  );
  process.exitCode = 1;
});
