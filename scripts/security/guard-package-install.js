'use strict';

// Hook PreToolUse de Claude Code (voir .claude/settings.json) : refuse une
// commande Bash qui installerait ou exécuterait (npx, npm exec, dlx…) un paquet
// npm absent de security/dependency-policy.json, ou venant d'une source hors
// registre. Protège contre le slopsquatting : un agent IA qui « invente » un nom
// de paquet plausible, enregistré entre-temps par un attaquant.
// Code 2 = commande bloquée, le message sur stderr est renvoyé à l'agent.

const fs = require('fs');
const path = require('path');
const { evaluateInstallCommand } = require('./dependencyGuardLib');

const ROOT = path.resolve(__dirname, '..', '..');

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function isLocalBinary(name) {
  const binary = name.startsWith('@') ? name.split('/').pop() : name;
  return ['node_modules', path.join('spfx', 'node_modules')].some((dir) =>
    fs.existsSync(path.join(ROOT, dir, '.bin', binary))
  );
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

  let policy;
  try {
    policy = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'security', 'dependency-policy.json'), 'utf8')
    );
  } catch (error) {
    process.stderr.write(
      `Garde-fou npm : politique illisible (${error.message}). Installation refusée par prudence.\n`
    );
    process.exit(2);
  }

  const refusals = evaluateInstallCommand(command, policy, { isLocalBinary });
  if (!refusals.length) return;

  const lines = refusals.map((refusal) => `  - ${refusal.spec} : ${refusal.reason}`);
  process.stderr.write(
    [
      'Installation bloquée par le garde-fou anti-slopsquatting :',
      ...lines,
      '',
      "N'ajoute pas toi-même ce paquet à security/dependency-policy.json et ne contourne pas ce contrôle.",
      "Vérifie d'abord que le nom n'est pas une hallucination ou une faute de frappe, puis demande à l'utilisateur",
      "de l'approuver : `npm run security:deps:online` après ajout montre son ancienneté, ses téléchargements et",
      "ses scripts d'installation. Préfère une solution sans nouvelle dépendance quand elle existe."
    ].join('\n') + '\n'
  );
  process.exit(2);
}

main();
