'use strict';

// Garde-fou des dépendances npm (anti-slopsquatting / typosquatting).
//
//   node scripts/security/dependency-guard.js            vérifications hors ligne
//   node scripts/security/dependency-guard.js --online   + interrogation du registre npm
//
// Hors ligne : chaque dépendance déclarée doit figurer dans
// security/dependency-policy.json, chaque entrée des lockfiles doit venir du
// registre autorisé avec une empreinte sha512, et aucun script d'installation
// non autorisé. En ligne : chaque dépendance directe doit exister sur le
// registre, avoir l'ancienneté et l'usage minimum fixés par la politique.
// Code de sortie 1 dès qu'une erreur est trouvée.

const fs = require('fs');
const path = require('path');
const {
  normalizePolicy,
  checkManifest,
  checkLockfile,
  collectManifestPackages,
  assessRegistryMetadata
} = require('./dependencyGuardLib');

const ROOT = path.resolve(__dirname, '..', '..');
const POLICY_PATH = path.join(ROOT, 'security', 'dependency-policy.json');
const REGISTRY = 'https://registry.npmjs.org/';
const DOWNLOADS_API = 'https://api.npmjs.org/downloads/point/last-week/';

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relativePath), 'utf8'));
}

function lockfileFor(manifestPath) {
  return path.join(path.dirname(manifestPath), 'package-lock.json');
}

async function fetchJson(url) {
  const response = await fetch(url, { headers: { accept: 'application/json' } });
  if (!response.ok) return { status: response.status, body: null };
  return { status: response.status, body: await response.json() };
}

async function checkRegistry(name, lockedVersion, rawPolicy) {
  const encoded = name.startsWith('@')
    ? `@${encodeURIComponent(name.slice(1))}`
    : encodeURIComponent(name);
  let packument = null;
  let status = null;
  try {
    ({ status, body: packument } = await fetchJson(`${REGISTRY}${encoded}`));
  } catch (error) {
    status = `réseau : ${error.message}`;
  }
  let weeklyDownloads;
  try {
    const { body } = await fetchJson(`${DOWNLOADS_API}${name}`);
    if (body && Number.isFinite(body.downloads)) weeklyDownloads = body.downloads;
  } catch {
    weeklyDownloads = undefined;
  }
  const issues = assessRegistryMetadata(
    { name, packument, status, lockedVersion, weeklyDownloads },
    rawPolicy
  );
  return { issues, downloadsUnknown: weeklyDownloads === undefined && status === 200 };
}

async function main() {
  const online = process.argv.includes('--online');
  const rawPolicy = JSON.parse(fs.readFileSync(POLICY_PATH, 'utf8'));
  const policy = normalizePolicy(rawPolicy);
  const issues = [];
  const toQuery = new Map();

  for (const manifestPath of policy.manifests) {
    const manifest = readJson(manifestPath);
    issues.push(...checkManifest(manifest, rawPolicy, manifestPath));
    const lockPath = lockfileFor(manifestPath);
    let lockfile = null;
    if (fs.existsSync(path.join(ROOT, lockPath))) {
      lockfile = readJson(lockPath);
      issues.push(...checkLockfile(lockfile, rawPolicy, lockPath));
    } else {
      issues.push({
        level: 'error',
        where: lockPath,
        message: 'Lockfile absent : les versions installées ne sont pas figées.'
      });
    }
    for (const { name } of collectManifestPackages(manifest)) {
      const locked = lockfile && lockfile.packages && lockfile.packages[`node_modules/${name}`];
      if (!toQuery.has(name)) toQuery.set(name, locked ? locked.version : null);
    }
  }

  for (const name of Object.keys(rawPolicy.approvedPackages || {})) {
    if (!toQuery.has(name)) {
      issues.push({
        level: 'warning',
        where: `security/dependency-policy.json › ${name}`,
        message: 'Approuvé mais déclaré dans aucun package.json (entrée à retirer ?).'
      });
    }
  }

  if (online) {
    const names = [...toQuery.keys()];
    const results = await Promise.all(
      names.map((name) => checkRegistry(name, toQuery.get(name), rawPolicy))
    );
    results.forEach((result) => issues.push(...result.issues));
    const withoutDownloads = names.filter((_, index) => results[index].downloadsUnknown);
    if (withoutDownloads.length) {
      issues.push({
        level: 'warning',
        where: 'api.npmjs.org',
        message: `Téléchargements hebdomadaires indisponibles pour ${withoutDownloads.length} paquet(s) : seuil minWeeklyDownloads non vérifié.`
      });
    }
  }

  const errors = issues.filter((issue) => issue.level === 'error');
  const warnings = issues.filter((issue) => issue.level !== 'error');
  for (const issue of [...errors, ...warnings]) {
    const prefix = issue.level === 'error' ? '✖' : '⚠';
    console.log(`${prefix} ${issue.where} : ${issue.message}`);
    if (process.env.GITHUB_ACTIONS) {
      console.log(
        `::${issue.level === 'error' ? 'error' : 'warning'} title=Dépendances::${issue.where} : ${issue.message}`
      );
    }
  }
  const scope = online ? 'manifestes, lockfiles et registre' : 'manifestes et lockfiles';
  console.log(
    `\nGarde-fou des dépendances (${scope}) : ${errors.length} erreur(s), ${warnings.length} avertissement(s), ${toQuery.size} dépendances directes.`
  );
  if (errors.length) {
    console.log(
      "Un paquet légitime s'ajoute à security/dependency-policy.json après revue humaine (voir security/README.md)."
    );
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
