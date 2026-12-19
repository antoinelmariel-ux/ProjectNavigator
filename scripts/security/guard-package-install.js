'use strict';

// Hook PreToolUse de Claude Code (voir .claude/settings.json) : refuse une
// commande Bash qui installerait ou exécuterait (npx, npm exec, dlx…) un paquet
// npm non approuvé, ou venant d'une source hors registre. Protège contre le
// slopsquatting : un agent IA qui « invente » un nom de paquet plausible,
// enregistré entre-temps par un attaquant.
//
// La politique appliquée est celle du dépôt git où la commande s'exécute
// (dossier courant, `cd`, `--prefix`) : security/dependency-policy.json ou
// .github/security/dependency-policy.json à sa racine. Un dépôt sans politique,
// ou un dossier impossible à déterminer, reçoit celle de ce dépôt-ci.
// Code 2 = commande bloquée, le message sur stderr est renvoyé à l'agent.

const fs = require('fs');
const path = require('path');
const { evaluateInstallCommand } = require('./dependencyGuardLib');

const ROOT = path.resolve(__dirname, '..', '..');
const OWN_POLICY = path.join(ROOT, 'security', 'dependency-policy.json');
const POLICY_CANDIDATES = [
  path.join('security', 'dependency-policy.json'),
  path.join('.github', 'security', 'dependency-policy.json')
];

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function findRepoRoot(dir) {
  let current = dir;
  for (;;) {
    if (fs.existsSync(path.join(current, '.git'))) return current;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

const repoPolicies = new Map();

function loadRepoPolicy(root) {
  if (repoPolicies.has(root)) return repoPolicies.get(root);
  let found = null;
  for (const candidate of POLICY_CANDIDATES) {
    const file = path.join(root, candidate);
    if (!fs.existsSync(file)) continue;
    // Une politique illisible ne doit pas ouvrir la porte : l'erreur remonte.
    found = {
      root,
      policy: JSON.parse(fs.readFileSync(file, 'utf8')),
      label: `${path.basename(root)}/${candidate}`
    };
    break;
  }
  repoPolicies.set(root, found);
  return found;
}

function resolvePolicy(dir) {
  const root = findRepoRoot(dir);
  return root ? loadRepoPolicy(root) : null;
}

function binaryDirs(dir) {
  const root = (dir && findRepoRoot(dir)) || ROOT;
  const dirs = [];
  for (let current = dir || root; ; current = path.dirname(current)) {
    dirs.push(current);
    if (current === root || path.dirname(current) === current) break;
  }
  const repo = loadRepoPolicy(root);
  const manifests = repo && Array.isArray(repo.policy.manifests) ? repo.policy.manifests : [];
  manifests.forEach((manifest) => dirs.push(path.join(root, path.dirname(manifest))));
  return dirs;
}

function isLocalBinary(name, dir) {
  const binary = name.startsWith('@') ? name.split('/').pop() : name;
  return binaryDirs(dir).some((candidate) =>
    fs.existsSync(path.join(candidate, 'node_modules', '.bin', binary))
  );
}

function block(message) {
  process.stderr.write(`${message}\n`);
  process.exit(2);
}

function main() {
  let payload;
  try {
    payload = JSON.parse(readStdin() || '{}');
  } catch {
    return;
  }
  const command = payload && payload.tool_input && payload.tool_input.command;
  if (typeof command !== 'string' || !command.trim()) return;
  const cwd = typeof payload.cwd === 'string' && payload.cwd ? payload.cwd : null;

  let refusals;
  try {
    const policy = JSON.parse(fs.readFileSync(OWN_POLICY, 'utf8'));
    refusals = evaluateInstallCommand(command, policy, {
      cwd,
      isLocalBinary,
      resolvePolicy,
      policyLabel: `${path.basename(ROOT)}/${path.relative(ROOT, OWN_POLICY)}`
    });
  } catch (error) {
    block(
      `Garde-fou npm : politique illisible (${error.message}). Installation refusée par prudence.`
    );
  }
  if (!refusals.length) return;

  const lines = refusals.map((refusal) => `  - ${refusal.spec} : ${refusal.reason}`);
  block(
    [
      'Installation bloquée par le garde-fou anti-slopsquatting :',
      ...lines,
      '',
      "N'ajoute pas toi-même ce paquet à la liste des paquets approuvés et ne contourne pas ce contrôle.",
      "Vérifie d'abord que le nom n'est pas une hallucination ou une faute de frappe, puis demande à l'utilisateur",
      "de l'approuver : la vérification en ligne du dépôt concerné (son README de sécurité) montre son ancienneté,",
      "ses téléchargements et ses scripts d'installation. Préfère une solution sans nouvelle dépendance quand elle existe."
    ].join('\n')
  );
}

main();
