'use strict';

const path = require('path');

// Logique pure du garde-fou de dépendances (anti-slopsquatting / typosquatting).
// Partagée par la CLI (dependency-guard.js), le hook Claude Code
// (guard-package-install.js) et les tests (test/dependencyGuard.test.mjs).

const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies'
];

// Noms très téléchargés, cibles classiques du typosquatting. Sert uniquement à
// signaler un nom qui leur ressemble sans leur être égal.
// prettier-ignore
const POPULAR_PACKAGES = [
  'react', 'react-dom', 'react-router', 'react-router-dom', 'redux', 'react-redux', 'vue', 'angular',
  'svelte', 'next', 'nuxt', 'preact', 'lodash', 'lodash-es', 'underscore', 'ramda', 'moment', 'dayjs',
  'date-fns', 'luxon', 'axios', 'node-fetch', 'cross-fetch', 'got', 'request', 'superagent', 'express',
  'koa', 'fastify', 'hapi', 'body-parser', 'cors', 'helmet', 'morgan', 'cookie-parser', 'jsonwebtoken',
  'bcrypt', 'bcryptjs', 'uuid', 'nanoid', 'chalk', 'commander', 'yargs', 'inquirer', 'debug', 'dotenv',
  'cross-env', 'cross-spawn', 'rimraf', 'mkdirp', 'glob', 'minimatch', 'fs-extra', 'chokidar', 'semver',
  'colors', 'ms', 'qs', 'classnames', 'clsx', 'prop-types', 'immer', 'zod', 'yup', 'joi', 'ajv',
  'typescript', 'ts-node', 'tslib', 'webpack', 'webpack-cli', 'webpack-dev-server', 'babel-loader',
  'css-loader', 'style-loader', 'sass', 'sass-loader', 'postcss', 'autoprefixer', 'tailwindcss', 'vite',
  'rollup', 'esbuild', 'parcel', 'eslint', 'prettier', 'jest', 'mocha', 'chai', 'sinon', 'vitest',
  'cypress', 'playwright', 'puppeteer', 'karma', 'nodemon', 'concurrently', 'husky', 'lint-staged',
  'socket.io', 'socket.io-client', 'ws', 'graphql', 'apollo-server', 'mongoose', 'mongodb', 'mysql',
  'mysql2', 'pg', 'sequelize', 'typeorm', 'prisma', 'redis', 'ioredis', 'sqlite3', 'electron',
  'jquery', 'bootstrap', 'd3', 'chart.js', 'three', 'rxjs', 'core-js', 'regenerator-runtime',
  'whatwg-fetch', 'dompurify', 'marked', 'markdown-it', 'highlight.js', 'xlsx', 'papaparse', 'jszip',
  'sharp', 'multer', 'formidable', 'nodemailer', 'winston', 'pino', 'bluebird', 'async', 'event-stream',
  'eslint-plugin-react', 'eslint-plugin-react-hooks', 'eslint-plugin-import', 'globals', 'node-forge',
  'crypto-js', 'pdfjs-dist', 'msal', '@azure/msal-browser', '@microsoft/microsoft-graph-client',
  '@pnp/sp', '@pnp/spfx-controls-react', '@fluentui/react', 'office-ui-fabric-react'
];

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizePolicy(policy) {
  const source = isPlainObject(policy) ? policy : {};
  const approved = isPlainObject(source.approvedPackages) ? source.approvedPackages : {};
  const installScripts = isPlainObject(source.installScriptsAllowed)
    ? source.installScriptsAllowed
    : {};
  const registries =
    Array.isArray(source.allowedRegistries) && source.allowedRegistries.length > 0
      ? source.allowedRegistries.filter(
          (entry) => typeof entry === 'string' && entry.startsWith('https://')
        )
      : ['https://registry.npmjs.org/'];
  const numberOr = (value, fallback) => (Number.isFinite(value) && value >= 0 ? value : fallback);
  return {
    approvedPackages: new Set(Object.keys(approved)),
    installScriptsAllowed: new Set(Object.keys(installScripts)),
    allowedRegistries: registries,
    minPackageAgeDays: numberOr(source.minPackageAgeDays, 90),
    minWeeklyDownloads: numberOr(source.minWeeklyDownloads, 1000),
    manifests: Array.isArray(source.manifests)
      ? source.manifests.filter((m) => typeof m === 'string')
      : []
  };
}

// Règles de nommage npm (validate-npm-package-name, version « nouveaux paquets »).
function isValidPackageName(name) {
  if (typeof name !== 'string' || name.length === 0 || name.length > 214) return false;
  if (name !== name.toLowerCase() || name.trim() !== name) return false;
  return /^(?:@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/.test(name);
}

const NON_REGISTRY_SPEC =
  /^(?:[a-z][a-z0-9+.-]*:|\.{0,2}\/|~\/|[a-z0-9._-]+\/[a-z0-9._-]+(?:#.*)?$)/i;

// Analyse un argument passé à `npm install` / `npx` : « nom », « nom@version »,
// « @scope/nom@version », alias « alias@npm:vrai-nom@version », ou une source
// hors registre (git, URL, fichier, « user/repo » GitHub) — jamais acceptée.
function parsePackageSpec(rawSpec) {
  const raw = String(rawSpec || '').trim();
  if (!raw) return { raw, kind: 'invalid', name: null };
  if (raw.startsWith('npm:')) return parsePackageSpec(raw.slice(4));
  const atIndex = raw.indexOf('@', raw.startsWith('@') ? 1 : 0);
  const name = atIndex === -1 ? raw : raw.slice(0, atIndex);
  const range = atIndex === -1 ? '' : raw.slice(atIndex + 1);
  if (range.startsWith('npm:')) {
    const target = parsePackageSpec(range.slice(4));
    return { ...target, raw, alias: name };
  }
  if (!raw.startsWith('@') && NON_REGISTRY_SPEC.test(raw)) {
    return { raw, kind: 'non-registry', name: null };
  }
  if (/^(?:[a-z][a-z0-9+.-]*:|\.{0,2}\/|github:|git\+)/i.test(range)) {
    return { raw, kind: 'non-registry', name };
  }
  if (!isValidPackageName(name)) return { raw, kind: 'invalid', name };
  return { raw, kind: 'registry', name, range };
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[b.length];
}

function splitScope(name) {
  const match = /^@([^/]+)\/(.+)$/.exec(name);
  return match ? { scope: match[1], base: match[2] } : { scope: null, base: name };
}

const squash = (value) => value.replace(/[-_.]/g, '');

// Noms connus auxquels `name` ressemble sans leur être égal : distance d'édition
// faible, séparateurs différents (« react_dom »), scope déplacé (« babel-core »
// pour « @babel/core ») ou même nom sous un autre scope.
function findLookalikes(name, knownNames) {
  if (typeof name !== 'string' || !name) return [];
  const candidate = splitScope(name);
  const results = new Set();
  for (const known of knownNames) {
    if (typeof known !== 'string' || !known || known === name) continue;
    const reference = splitScope(known);
    const flatCandidate = candidate.scope ? `${candidate.scope}-${candidate.base}` : candidate.base;
    const flatReference = reference.scope ? `${reference.scope}-${reference.base}` : reference.base;
    const threshold = Math.min(flatCandidate.length, flatReference.length) >= 6 ? 2 : 1;
    if (
      squash(name) === squash(known) ||
      squash(flatCandidate) === squash(flatReference) ||
      levenshtein(flatCandidate, flatReference) <= threshold ||
      (candidate.scope !== reference.scope &&
        candidate.scope !== 'types' &&
        candidate.base === reference.base &&
        candidate.base.length >= 4)
    ) {
      results.add(known);
    }
  }
  return [...results].sort();
}

function getKnownNames(policy) {
  const normalized =
    policy && policy.approvedPackages instanceof Set ? policy : normalizePolicy(policy);
  return [...new Set([...normalized.approvedPackages, ...POPULAR_PACKAGES])];
}

function collectManifestPackages(manifest) {
  const entries = [];
  if (!isPlainObject(manifest)) return entries;
  for (const field of DEPENDENCY_FIELDS) {
    const deps = manifest[field];
    if (!isPlainObject(deps)) continue;
    for (const [name, spec] of Object.entries(deps))
      entries.push({ name, spec: String(spec), field });
  }
  for (const field of ['overrides', 'resolutions']) {
    const deps = manifest[field];
    if (!isPlainObject(deps)) continue;
    for (const [name, spec] of Object.entries(deps)) {
      entries.push({ name, spec: typeof spec === 'string' ? spec : '', field });
    }
  }
  return entries;
}

function describeLookalikes(name, policy) {
  const lookalikes = findLookalikes(name, getKnownNames(policy));
  return lookalikes.length ? ` Ressemble à : ${lookalikes.join(', ')} (typosquatting ?).` : '';
}

// Toute dépendance déclarée (directe, override, résolution) doit être approuvée
// et provenir du registre : pas de git, d'URL, de fichier ni d'alias vers un
// autre nom non approuvé.
function checkManifest(manifest, rawPolicy, label = 'package.json') {
  const policy = normalizePolicy(rawPolicy);
  const issues = [];
  for (const { name, spec, field } of collectManifestPackages(manifest)) {
    const where = `${label} › ${field} › ${name}`;
    if (!isValidPackageName(name)) {
      issues.push({ level: 'error', where, message: `Nom de paquet invalide « ${name} ».` });
      continue;
    }
    if (!policy.approvedPackages.has(name)) {
      issues.push({
        level: 'error',
        where,
        message: `Paquet non approuvé dans security/dependency-policy.json.${describeLookalikes(name, policy)}`
      });
    }
    if (spec.startsWith('npm:')) {
      const target = parsePackageSpec(spec.slice(4));
      if (target.kind !== 'registry' || !policy.approvedPackages.has(target.name)) {
        issues.push({
          level: 'error',
          where,
          message: `Alias vers un paquet non approuvé « ${spec} ».`
        });
      }
    } else if (spec && /^(?:[a-z][a-z0-9+.-]*:|\.{0,2}\/|[a-z0-9._-]+\/[a-z0-9._-]+)/i.test(spec)) {
      issues.push({
        level: 'error',
        where,
        message: `Source hors registre « ${spec} » (git, URL ou fichier).`
      });
    }
  }
  return issues;
}

function packageNameFromLockPath(lockPath) {
  const index = lockPath.lastIndexOf('node_modules/');
  return index === -1 ? null : lockPath.slice(index + 'node_modules/'.length);
}

// Chaque paquet du lockfile (transitifs compris) doit venir d'un registre
// autorisé, porter une empreinte sha512, et n'exécuter de script d'installation
// que s'il est explicitement autorisé.
function checkLockfile(lockfile, rawPolicy, label = 'package-lock.json') {
  const policy = normalizePolicy(rawPolicy);
  const issues = [];
  if (!isPlainObject(lockfile) || !isPlainObject(lockfile.packages)) {
    return [
      {
        level: 'error',
        where: label,
        message: 'Lockfile illisible ou sans section « packages » (lockfileVersion ≥ 2 requis).'
      }
    ];
  }
  for (const [lockPath, entry] of Object.entries(lockfile.packages)) {
    if (!lockPath || !isPlainObject(entry)) continue;
    const name = entry.name || packageNameFromLockPath(lockPath);
    const where = `${label} › ${lockPath}`;
    if (entry.link) {
      issues.push({
        level: 'error',
        where,
        message: `Lien local vers « ${entry.resolved || '?'} » interdit.`
      });
      continue;
    }
    if (!entry.resolved) {
      if (!entry.inBundle) {
        issues.push({
          level: 'error',
          where,
          message: 'Aucune source « resolved » : provenance invérifiable.'
        });
      }
      continue;
    }
    if (!policy.allowedRegistries.some((registry) => entry.resolved.startsWith(registry))) {
      issues.push({
        level: 'error',
        where,
        message: `Source non autorisée « ${entry.resolved} ».`
      });
    }
    if (typeof entry.integrity !== 'string' || !/(^|\s)sha512-/.test(entry.integrity)) {
      issues.push({ level: 'error', where, message: 'Empreinte « integrity » sha512 absente.' });
    }
    if (entry.hasInstallScript && !policy.installScriptsAllowed.has(name)) {
      issues.push({
        level: 'error',
        where,
        message: `Script d'installation non autorisé (ajouter « ${name} » à installScriptsAllowed après revue).`
      });
    }
  }
  return issues;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Signaux du registre pour une dépendance directe. Un paquet introuvable est le
// cas typique d'un nom halluciné ; un paquet très récent ou quasi jamais
// téléchargé, celui d'un nom halluciné déjà enregistré par un attaquant.
function assessRegistryMetadata(
  { name, packument, status, lockedVersion, weeklyDownloads, now = Date.now() },
  rawPolicy
) {
  const policy = normalizePolicy(rawPolicy);
  const where = `registre › ${name}`;
  if (status === 404) {
    return [
      { level: 'error', where, message: 'Paquet introuvable sur le registre (nom halluciné ?).' }
    ];
  }
  if (!isPlainObject(packument)) {
    return [
      { level: 'warning', where, message: `Métadonnées indisponibles (HTTP ${status || '?'}).` }
    ];
  }
  const issues = [];
  const time = isPlainObject(packument.time) ? packument.time : {};
  const created = Date.parse(time.created);
  if (Number.isFinite(created)) {
    const ageDays = Math.floor((now - created) / DAY_MS);
    if (ageDays < policy.minPackageAgeDays) {
      issues.push({
        level: 'error',
        where,
        message: `Paquet créé il y a ${ageDays} j (< ${policy.minPackageAgeDays} j) : trop récent pour être approuvé sans examen.`
      });
    }
  } else {
    issues.push({ level: 'warning', where, message: 'Date de création inconnue.' });
  }
  const versions = isPlainObject(packument.versions) ? packument.versions : {};
  if (lockedVersion) {
    const manifest = versions[lockedVersion];
    if (!manifest) {
      issues.push({
        level: 'error',
        where,
        message: `Version verrouillée ${lockedVersion} absente du registre.`
      });
    } else {
      if (manifest.deprecated) {
        issues.push({
          level: 'warning',
          where,
          message: `Version ${lockedVersion} dépréciée : ${manifest.deprecated}`
        });
      }
      const scripts = isPlainObject(manifest.scripts) ? manifest.scripts : {};
      const lifecycle = ['preinstall', 'install', 'postinstall'].filter((hook) => scripts[hook]);
      if (lifecycle.length && !policy.installScriptsAllowed.has(name)) {
        issues.push({
          level: 'error',
          where,
          message: `Scripts d'installation (${lifecycle.join(', ')}) non autorisés.`
        });
      }
    }
  }
  if (!packument.repository) {
    issues.push({ level: 'warning', where, message: 'Aucun dépôt source déclaré.' });
  }
  if (Number.isFinite(weeklyDownloads) && weeklyDownloads < policy.minWeeklyDownloads) {
    issues.push({
      level: 'error',
      where,
      message: `${weeklyDownloads} téléchargements la semaine dernière (< ${policy.minWeeklyDownloads}).`
    });
  }
  return issues;
}

// ---- Détection des installations dans une commande shell (hook Claude Code) ----

function tokenizeShell(command) {
  const tokens = [];
  let current = '';
  let quote = null;
  let hasToken = false;
  let skipNextWord = false;
  const flush = () => {
    if (hasToken) {
      if (skipNextWord) skipNextWord = false;
      else tokens.push(current);
    }
    current = '';
    hasToken = false;
  };
  for (let i = 0; i < command.length; i += 1) {
    const char = command[i];
    if (quote) {
      if (char === quote) quote = null;
      else if (char === '\\' && quote === '"' && i + 1 < command.length)
        current += command[(i += 1)];
      else current += char;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      hasToken = true;
    } else if (char === '\\' && command[i + 1] === '\n') {
      i += 1;
    } else if (char === '\\' && i + 1 < command.length) {
      current += command[(i += 1)];
      hasToken = true;
    } else if (char === '<' || char === '>') {
      // Redirection (« 2>&1 », « > f », « <<EOF ») : ni le descripteur, ni la
      // cible ne sont des arguments de la commande.
      if (/^\d+$/.test(current)) {
        current = '';
        hasToken = false;
      }
      flush();
      while ('<>&'.includes(command[i + 1] || ' ')) i += 1;
      skipNextWord = true;
    } else if (char === '\n' || ';&|()`'.includes(char)) {
      flush();
      skipNextWord = false;
      tokens.push({ separator: char });
    } else if (/\s/.test(char)) {
      flush();
    } else {
      current += char;
      hasToken = true;
    }
  }
  flush();
  return tokens;
}

// Le corps d'un heredoc est une donnée (message de commit, contenu de fichier),
// pas une commande : il est retiré avant l'analyse, la ligne qui l'ouvre restant.
function stripHeredocBodies(command) {
  const lines = String(command || '').split('\n');
  const kept = [];
  for (let i = 0; i < lines.length; i += 1) {
    kept.push(lines[i]);
    const delimiters = [...lines[i].matchAll(/<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\1/g)];
    for (const [, , delimiter] of delimiters) {
      while (i + 1 < lines.length && lines[i + 1].trim() !== delimiter) i += 1;
      if (i + 1 < lines.length) i += 1;
    }
  }
  return kept.join('\n');
}

// Découpe en commandes simples ; « ( » et « ) » sont gardés comme marqueurs
// pour qu'un `cd` fait dans un sous-shell ne vaille pas après lui.
function splitCommands(command) {
  const items = [];
  let words = [];
  const push = () => {
    if (words.length) items.push(words);
    words = [];
  };
  for (const token of tokenizeShell(stripHeredocBodies(command))) {
    if (typeof token === 'string') {
      words.push(token);
      continue;
    }
    push();
    if (token.separator === '(' || token.separator === ')') items.push(token.separator);
  }
  push();
  return items;
}

const VALUE_FLAGS = new Set([
  '--prefix',
  '-C',
  '--registry',
  '--tag',
  '-w',
  '--workspace',
  '--cache',
  '--userconfig',
  '--globalconfig',
  '--cwd',
  '--dir',
  '--filter',
  '--omit',
  '--include',
  '--install-strategy',
  '--loglevel'
]);
const NPM_INSTALL = new Set([
  'install',
  'i',
  'in',
  'ins',
  'inst',
  'insta',
  'instal',
  'isnt',
  'isnta',
  'isntal',
  'isntall',
  'add',
  'update',
  'up',
  'upgrade'
]);

function positionalArgs(words) {
  const args = [];
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    if (word === '--') {
      args.push(...words.slice(i + 1));
      break;
    }
    if (word.startsWith('-')) {
      if (!word.includes('=') && VALUE_FLAGS.has(word)) i += 1;
      continue;
    }
    args.push(word);
  }
  return args;
}

function flagValues(words, names) {
  const values = [];
  words.forEach((word, index) => {
    for (const name of names) {
      if (word === name && words[index + 1]) values.push(words[index + 1]);
      else if (word.startsWith(`${name}=`)) values.push(word.slice(name.length + 1));
    }
  });
  return values;
}

const ENV_ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;
const WRAPPERS = new Set(['sudo', 'env', 'command', 'exec', 'time', 'nohup']);

// Dossier atteint par `cd <cible>` depuis `dir` ; null quand on ne peut pas le
// savoir (dossier de départ inconnu, `cd -`, `~`, variable…).
function resolveCdTarget(dir, target) {
  if (!target) return null;
  if (/[$`~]/.test(target) || target === '-') return null;
  if (path.isAbsolute(target)) return path.normalize(target);
  return dir ? path.resolve(dir, target) : null;
}

// Retourne les demandes d'installation / d'exécution de paquets distants
// contenues dans une commande : [{ tool, mode: 'install'|'exec', specs: [], dir? }].
// `dir` est le dossier où la commande s'exécute (dossier courant `cwd`, suivi des
// `cd`, ou `--prefix`), absent quand il est inconnu.
// `npm install` / `npm ci` sans argument (installation depuis le lockfile)
// n'apparaît pas : rien de nouveau n'entre.
function extractInstallRequests(command, { cwd = null } = {}) {
  const requests = [];
  let dir = cwd ? path.resolve(cwd) : null;
  const subshells = [];
  for (const item of splitCommands(command)) {
    if (item === '(') {
      subshells.push(dir);
      continue;
    }
    if (item === ')') {
      dir = subshells.length ? subshells.pop() : dir;
      continue;
    }
    let words = item;
    while (words.length && (ENV_ASSIGNMENT.test(words[0]) || WRAPPERS.has(words[0])))
      words = words.slice(1);
    if (!words.length) continue;
    const tool = words[0].split('/').pop();
    const rest = words.slice(1);
    if (tool === 'cd' || tool === 'pushd') {
      dir = resolveCdTarget(dir, positionalArgs(rest)[0]);
      continue;
    }
    const args = positionalArgs(rest);
    const prefix = flagValues(rest, ['--prefix', '-C', '--cwd', '--dir'])[0];
    const requestDir = prefix ? resolveCdTarget(dir, prefix) : dir;
    const withDir = (request) => (requestDir ? { ...request, dir: requestDir } : request);
    if (tool === 'npm' || tool === 'pnpm' || tool === 'yarn' || tool === 'bun') {
      const [sub, ...specs] = args;
      if (!sub) continue;
      if (NPM_INSTALL.has(sub) && specs.length) {
        requests.push(withDir({ tool, mode: 'install', specs }));
      } else if (
        (tool === 'npm' && (sub === 'exec' || sub === 'x')) ||
        ((tool === 'pnpm' || tool === 'yarn') && sub === 'dlx')
      ) {
        const explicit = flagValues(rest, ['--package', '-p']);
        requests.push(
          withDir({ tool, mode: 'exec', specs: explicit.length ? explicit : specs.slice(0, 1) })
        );
      }
    } else if (tool === 'npx' || tool === 'bunx') {
      const explicit = flagValues(rest, ['--package', '-p']);
      requests.push(
        withDir({ tool, mode: 'exec', specs: explicit.length ? explicit : args.slice(0, 1) })
      );
    }
  }
  return requests.filter((request) => request.specs.length);
}

// Verdict du hook : la liste des refus, vide si la commande peut passer.
// `resolvePolicy(dir)` donne la politique du dépôt où s'exécute une demande
// ({ policy, label }) ou null : la politique par défaut s'applique alors.
// `isLocalBinary(name, dir)` dit si `npx <name>` lance un binaire déjà installé
// (node_modules/.bin), ce qui ne télécharge rien.
function evaluateInstallCommand(
  command,
  rawPolicy,
  {
    isLocalBinary = () => false,
    cwd = null,
    resolvePolicy = () => null,
    policyLabel = 'la liste des paquets approuvés'
  } = {}
) {
  const fallback = { policy: normalizePolicy(rawPolicy), label: policyLabel };
  const refusals = [];
  for (const request of extractInstallRequests(command, { cwd })) {
    const resolved = request.dir ? resolvePolicy(request.dir) : null;
    const { policy, label } = resolved
      ? { policy: normalizePolicy(resolved.policy), label: resolved.label }
      : fallback;
    for (const rawSpec of request.specs) {
      const spec = parsePackageSpec(rawSpec);
      if (
        request.mode === 'exec' &&
        spec.kind === 'registry' &&
        !spec.range &&
        isLocalBinary(spec.name, request.dir || null)
      )
        continue;
      if (spec.kind === 'non-registry') {
        refusals.push({
          spec: rawSpec,
          reason: 'source hors registre (git, URL, fichier ou dépôt GitHub)'
        });
      } else if (spec.kind !== 'registry') {
        refusals.push({ spec: rawSpec, reason: 'nom de paquet invalide' });
      } else if (!policy.approvedPackages.has(spec.name)) {
        const lookalikes = findLookalikes(spec.name, getKnownNames(policy));
        refusals.push({
          spec: rawSpec,
          name: spec.name,
          policy: label,
          reason: `absent de ${label}${lookalikes.length ? ` — ressemble à ${lookalikes.join(', ')}` : ''}`
        });
      }
    }
  }
  return refusals;
}

module.exports = {
  POPULAR_PACKAGES,
  normalizePolicy,
  isValidPackageName,
  parsePackageSpec,
  levenshtein,
  findLookalikes,
  collectManifestPackages,
  checkManifest,
  checkLockfile,
  packageNameFromLockPath,
  assessRegistryMetadata,
  extractInstallRequests,
  evaluateInstallCommand
};
