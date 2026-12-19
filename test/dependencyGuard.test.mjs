import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const {
  parsePackageSpec,
  findLookalikes,
  checkManifest,
  checkLockfile,
  assessRegistryMetadata,
  extractInstallRequests,
  evaluateInstallCommand
} = require('../scripts/security/dependencyGuardLib.js');

const policy = {
  approvedPackages: { react: '', 'react-dom': '', '@babel/core': '', lodash: '' },
  installScriptsAllowed: { fsevents: '' },
  minPackageAgeDays: 90,
  minWeeklyDownloads: 1000
};

const DAY = 24 * 60 * 60 * 1000;

test('parsePackageSpec distingue registre, alias et sources hors registre', () => {
  assert.deepEqual(parsePackageSpec('react@17.0.1'), {
    raw: 'react@17.0.1',
    kind: 'registry',
    name: 'react',
    range: '17.0.1'
  });
  assert.equal(parsePackageSpec('@babel/core@^7').name, '@babel/core');
  assert.equal(parsePackageSpec('@babel/core').kind, 'registry');
  assert.equal(parsePackageSpec('mon-alias@npm:lodash@4').name, 'lodash');
  for (const spec of [
    'github:user/repo',
    'user/repo',
    'git+https://x.org/a.git',
    'https://x.org/a.tgz',
    './local',
    'file:../x',
    'lodash@git+https://x/y'
  ]) {
    assert.equal(parsePackageSpec(spec).kind, 'non-registry', spec);
  }
  assert.equal(parsePackageSpec('React').kind, 'invalid');
});

test('findLookalikes signale typos, séparateurs et scopes déplacés', () => {
  const known = ['react', 'react-dom', '@babel/core', 'lodash', 'express'];
  assert.deepEqual(findLookalikes('reactt', known), ['react']);
  assert.deepEqual(findLookalikes('react_dom', known), ['react-dom']);
  assert.deepEqual(findLookalikes('babel-core', known), ['@babel/core']);
  assert.deepEqual(findLookalikes('@evil/lodash', known), ['lodash']);
  assert.deepEqual(findLookalikes('lodahs', known), ['lodash']);
  assert.deepEqual(findLookalikes('@types/react', known), []);
  assert.deepEqual(findLookalikes('webpack', known), []);
  assert.deepEqual(findLookalikes('react', known), []);
});

test('checkManifest refuse un paquet non approuvé et une source hors registre', () => {
  const issues = checkManifest(
    {
      dependencies: { react: '17.0.1', reactt: '^1.0.0' },
      devDependencies: { lodash: 'github:lodash/lodash', 'react-dom': 'npm:evil-dom@1' },
      overrides: { 'left-pad': '1.0.0' }
    },
    policy
  );
  const where = issues.map((issue) => issue.where);
  assert.ok(where.some((w) => w.endsWith('reactt')));
  assert.ok(issues.find((i) => i.where.endsWith('reactt')).message.includes('react'));
  assert.ok(where.some((w) => w.endsWith('› lodash')));
  assert.ok(where.some((w) => w.endsWith('react-dom')));
  assert.ok(where.some((w) => w.endsWith('left-pad')));
  assert.equal(
    checkManifest({ dependencies: { react: '17.0.1', '@babel/core': '^7' } }, policy).length,
    0
  );
});

test('checkLockfile vérifie registre, intégrité, liens et scripts d’installation', () => {
  const good = { resolved: 'https://registry.npmjs.org/a/-/a-1.0.0.tgz', integrity: 'sha512-abc' };
  const lockfile = {
    packages: {
      '': { name: 'app' },
      'node_modules/a': good,
      'node_modules/b': { ...good, resolved: 'https://evil.example/b.tgz' },
      'node_modules/c': { resolved: good.resolved, integrity: 'sha1-abc' },
      'node_modules/d': { ...good, hasInstallScript: true },
      'node_modules/x/node_modules/fsevents': { ...good, hasInstallScript: true },
      'node_modules/e': { link: true, resolved: '../e' },
      'node_modules/f': {}
    }
  };
  const flagged = checkLockfile(lockfile, policy).map((issue) => issue.where.split(' › ')[1]);
  assert.deepEqual(flagged.sort(), [
    'node_modules/b',
    'node_modules/c',
    'node_modules/d',
    'node_modules/e',
    'node_modules/f'
  ]);
  assert.equal(checkLockfile({}, policy)[0].level, 'error');
});

test('assessRegistryMetadata : introuvable, trop récent, peu téléchargé, scripts', () => {
  const now = Date.parse('2026-12-19T00:00:00Z');
  assert.match(
    assessRegistryMetadata({ name: 'ghost', status: 404, now }, policy)[0].message,
    /introuvable/
  );
  const fresh = {
    time: { created: new Date(now - 5 * DAY).toISOString() },
    repository: { url: 'x' },
    versions: { '1.0.0': { scripts: { postinstall: 'node steal.js' } } }
  };
  const messages = assessRegistryMetadata(
    {
      name: 'fresh',
      status: 200,
      packument: fresh,
      lockedVersion: '1.0.0',
      weeklyDownloads: 12,
      now
    },
    policy
  )
    .filter((issue) => issue.level === 'error')
    .map((issue) => issue.message)
    .join('\n');
  assert.match(messages, /créé il y a 5 j/);
  assert.match(messages, /12 téléchargements/);
  assert.match(messages, /postinstall/);
  const mature = {
    time: { created: '2015-01-01T00:00:00Z' },
    repository: 'x',
    versions: { '4.0.0': {} }
  };
  assert.deepEqual(
    assessRegistryMetadata(
      {
        name: 'lodash',
        status: 200,
        packument: mature,
        lockedVersion: '4.0.0',
        weeklyDownloads: 5e6,
        now
      },
      policy
    ),
    []
  );
});

test('extractInstallRequests repère installations et exécutions distantes', () => {
  assert.deepEqual(extractInstallRequests('npm install'), []);
  assert.deepEqual(extractInstallRequests('npm ci && npm run build'), []);
  assert.deepEqual(extractInstallRequests('echo "npm install x"'), []);
  assert.deepEqual(extractInstallRequests('cd spfx && npm --prefix spfx i -D foo bar'), [
    { tool: 'npm', mode: 'install', specs: ['foo', 'bar'] }
  ]);
  assert.deepEqual(extractInstallRequests('CI=1 npx -y create-thing my-app'), [
    { tool: 'npx', mode: 'exec', specs: ['create-thing'] }
  ]);
  assert.deepEqual(extractInstallRequests('npx --package=tool -- tool run'), [
    { tool: 'npx', mode: 'exec', specs: ['tool'] }
  ]);
  assert.deepEqual(extractInstallRequests('yarn add x; pnpm dlx y'), [
    { tool: 'yarn', mode: 'install', specs: ['x'] },
    { tool: 'pnpm', mode: 'exec', specs: ['y'] }
  ]);
});

test('les redirections ne sont pas prises pour des paquets', () => {
  assert.deepEqual(extractInstallRequests('npm i lodahs 2>&1 | tail -1'), [
    { tool: 'npm', mode: 'install', specs: ['lodahs'] }
  ]);
  assert.deepEqual(extractInstallRequests('npm install react > /tmp/log.txt 2> err.txt'), [
    { tool: 'npm', mode: 'install', specs: ['react'] }
  ]);
  assert.deepEqual(extractInstallRequests('npm ci >/dev/null 2>&1; npm install </dev/null'), []);
});

test('le dossier de chaque demande suit cwd, cd, --prefix et les sous-shells', () => {
  const dirs = (command, cwd) =>
    extractInstallRequests(command, { cwd }).map((request) => request.dir || null);
  assert.deepEqual(dirs('npm i a', '/repo'), ['/repo']);
  assert.deepEqual(dirs('cd /autre/app && npm i a', '/repo'), ['/autre/app']);
  assert.deepEqual(dirs('cd app && npm i a; cd .. && npm i b', '/repo'), ['/repo/app', '/repo']);
  assert.deepEqual(dirs('npm --prefix spfx i a', '/repo'), ['/repo/spfx']);
  assert.deepEqual(dirs('(cd /autre && npm i a) && npm i b', '/repo'), ['/autre', '/repo']);
  assert.deepEqual(dirs('cd ~/x && npm i a', '/repo'), [null]);
  assert.deepEqual(dirs('cd app && npm i a', null), [null]);
});

test('evaluateInstallCommand applique la politique du dépôt visé, sinon la sienne', () => {
  const other = { approvedPackages: { vite: '' } };
  const resolvePolicy = (dir) =>
    dir.startsWith('/autre') ? { policy: other, label: 'autre/policy.json' } : null;
  const run = (command) =>
    evaluateInstallCommand(command, policy, { cwd: '/repo', resolvePolicy }).map((r) => r.spec);
  assert.deepEqual(run('cd /autre/app && npm i vite@8.3.8'), []);
  assert.deepEqual(run('npm i vite@8.3.8'), ['vite@8.3.8']);
  assert.deepEqual(run('cd /autre/app && npm i react'), ['react']);
  assert.deepEqual(run('cd ~/autre && npm i vite'), ['vite']);
  const [refusal] = evaluateInstallCommand('cd /autre && npm i lodahs', policy, {
    cwd: '/repo',
    resolvePolicy
  });
  assert.match(refusal.reason, /autre\/policy\.json/);
});

test('le corps d’un heredoc n’est pas analysé comme une commande', () => {
  const body = [
    'git commit -F - <<' + "'EOF'",
    'Exemple : npm install reactt',
    'EOF',
    'npm i lodahs'
  ].join('\n');
  assert.deepEqual(extractInstallRequests(body), [
    { tool: 'npm', mode: 'install', specs: ['lodahs'] }
  ]);
  assert.deepEqual(extractInstallRequests('npm install \\\n  --save-dev lodahs'), [
    { tool: 'npm', mode: 'install', specs: ['lodahs'] }
  ]);
  const unterminated = ['cat > f.md <<EOF', 'npx evil-tool'].join('\n');
  assert.deepEqual(extractInstallRequests(unterminated), []);
});

test('evaluateInstallCommand laisse passer l’approuvé et les binaires locaux', () => {
  const isLocalBinary = (name) => name === 'playwright';
  assert.deepEqual(
    evaluateInstallCommand('npm i react@17 @babel/core', policy, { isLocalBinary }),
    []
  );
  assert.deepEqual(evaluateInstallCommand('npx playwright test', policy, { isLocalBinary }), []);
  const refused = evaluateInstallCommand(
    'npm i lodahs && npx playwright@1.99 x && npm i user/repo',
    policy,
    { isLocalBinary }
  );
  assert.deepEqual(
    refused.map((r) => r.spec),
    ['lodahs', 'playwright@1.99', 'user/repo']
  );
  assert.match(refused[0].reason, /ressemble à lodash/);
});

test('la politique du dépôt couvre les package.json et lockfiles actuels', () => {
  const repoPolicy = JSON.parse(
    readFileSync(new URL('../security/dependency-policy.json', import.meta.url), 'utf8')
  );
  for (const manifestPath of repoPolicy.manifests) {
    const manifest = JSON.parse(
      readFileSync(new URL(`../${manifestPath}`, import.meta.url), 'utf8')
    );
    assert.deepEqual(checkManifest(manifest, repoPolicy, manifestPath), [], manifestPath);
    const lockPath = manifestPath.replace(/package\.json$/, 'package-lock.json');
    const lockfile = JSON.parse(readFileSync(new URL(`../${lockPath}`, import.meta.url), 'utf8'));
    assert.deepEqual(checkLockfile(lockfile, repoPolicy, lockPath), [], lockPath);
  }
});
