import { test, expect } from '@playwright/test';
import { gotoHome, createAndSubmitProject,
  goToProjectsHome, grantSelfComplianceExpertAndCommitteeAccess, openTriggeredProjectAndExpandTeam, patchStateOnBoot, readStoredState } from './fixtures.js';

// Simule un champ libre réécrit depuis le dernier envoi : l'instantané envoyé n'est plus l'état
// courant des réponses. Appliqué au prochain démarrage de l'app, donc à suivre d'un rechargement.
async function registerEditAfterSend(page) {
  await patchStateOnBoot(page, (state) => {
    if (!state || !Array.isArray(state.projects)) {
      return state;
    }
    return {
      ...state,
      projects: state.projects.map((project) => {
        const history = project?.answers?.__submission_history__;
        if (!history || !history.snapshot) {
          return project;
        }
        return {
          ...project,
          answers: {
            ...project.answers,
            __submission_history__: { ...history, snapshot: { ...history.snapshot, e2eFreeText: 'avant' } }
          }
        };
      })
    };
  });
}

async function giveOpinionThenReload(page, comment) {
  await openTriggeredProjectAndExpandTeam(page, 'Contrôle pub');
  await page.getByRole('button', { name: /Donner votre avis|Modifier l’avis/ }).first().click();
  await page.locator('[id^="compliance-status-"]').first().selectOption('validated');
  await page.locator('[id^="compliance-comment-"][contenteditable="true"]').first().click();
  await page.keyboard.type(comment);
  await page.getByRole('button', { name: 'Enregistrer l’avis' }).click();
  await expect.poll(() => readStoredState(page).then((parsed) => (
    parsed.projects?.some((entry) => entry?.answers?.__compliance_team_comments__?.teams?.controle_pub?.status === 'validated')
  ))).toBe(true);
  await page.reload();
  await page.getByRole('button', { name: 'Consulter les enjeux' }).first().click();
  await expect(page.getByRole('heading', { name: 'Enjeux du projet' })).toBeVisible();
}

// Lot 3 : dernier tour avant lancement. Rien ne peut le rendre obligatoire — il n'existe pas de
// jalon opposable — donc ce qui est testé ici, c'est qu'il est demandé explicitement, qu'il ne
// coûte qu'un clic à l'expert, et qu'il se referme.
test.describe('Confirmation finale avant lancement', () => {
  test('le porteur demande la confirmation, l’expert la donne en un clic', async ({ page }) => {
    test.slow();
    await gotoHome(page);
    await grantSelfComplianceExpertAndCommitteeAccess(page);
    await registerEditAfterSend(page);
    await createAndSubmitProject(page);
    await goToProjectsHome(page);

    // Un avis est d'abord rendu : sans avis, il n'y a rien à confirmer. Le projet a bougé depuis.
    await giveOpinionThenReload(page, 'RAS pour le contrôle pub.');

    await page.getByRole('button', { name: 'Demander la confirmation finale' }).click();

    await expect
      .poll(() => readStoredState(page).then((parsed) => {
        const project = parsed.projects?.find((entry) => entry?.answers?.__final_validation_round__);
        return project?.answers?.__final_validation_round__?.round ?? null;
      }))
      .toBe(1);

    // L'autopilote renseigne une date de lancement déjà passée. Ce n'est pas un lancement pour
    // autant — une date est prévisionnelle : le projet est signalé comme attendant la compliance,
    // et non comme parti sans confirmation.
    await expect(page.getByText('Le lancement attend la compliance')).toBeVisible();

    // Côté expert : deux boutons, pas une relecture complète.
    await page.getByRole('button', { name: /Contrôle pub/ }).first().click();
    await expect(page.getByText('Votre avis est-il toujours valable ?')).toBeVisible();
    await page.getByRole('button', { name: 'Je confirme mon avis' }).click();

    await expect(page.getByText('Confirmation finale obtenue')).toBeVisible();

    await expect
      .poll(() => readStoredState(page).then((parsed) => {
        const project = parsed.projects?.find((entry) => entry?.answers?.__final_validation_round__);
        return project?.answers?.__compliance_team_comments__?.teams?.controle_pub?.confirmation?.state ?? null;
      }))
      .toBe('confirmed');
  });
});

test('un projet inchangé depuis les avis ne réclame aucune confirmation aux experts', async ({ page }) => {
  test.slow();
  await gotoHome(page);
  await grantSelfComplianceExpertAndCommitteeAccess(page);
  await createAndSubmitProject(page);
  await goToProjectsHome(page);

  await openTriggeredProjectAndExpandTeam(page, 'Contrôle pub');
  await page.getByRole('button', { name: /Donner votre avis|Modifier l’avis/ }).first().click();
  await page.locator('[id^="compliance-status-"]').first().selectOption('validated');
  await page.locator('[id^="compliance-comment-"][contenteditable="true"]').first().click();
  await page.keyboard.type('RAS.');
  await page.getByRole('button', { name: 'Enregistrer l’avis' }).click();

  await page.getByRole('button', { name: 'Demander la confirmation finale' }).click();

  await expect(page.getByText('Confirmation finale obtenue')).toBeVisible();
  await expect(page.getByText('Le projet n’a pas changé depuis les avis rendus')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Je confirme mon avis' })).toHaveCount(0);
});

test('un lancement se déclare : il n’est jamais déduit d’une date dépassée', async ({ page }) => {
  test.slow();
  await gotoHome(page);
  await grantSelfComplianceExpertAndCommitteeAccess(page);
  await registerEditAfterSend(page);
  await createAndSubmitProject(page);
  await goToProjectsHome(page);

  await giveOpinionThenReload(page, 'RAS.');

  await page.getByRole('button', { name: 'Demander la confirmation finale' }).click();

  // La date de lancement est déjà passée, mais rien ne permet d'affirmer que le projet est parti.
  await expect(page.getByText('Le lancement attend la compliance')).toBeVisible();
  await expect(page.getByText(/lancé sans confirmation finale/i)).toHaveCount(0);

  // Quelqu'un le constate : là seulement l'application l'affirme.
  await page.getByRole('button', { name: 'Déclarer le projet lancé' }).click();
  await expect(page.getByText('Projet lancé sans confirmation finale')).toBeVisible();

  // Le constat ne va qu'à qui suit le périmètre (ici l'expert qui a rendu l'avis, auteur de la
  // déclaration) et aux administrateurs — plus à tous les contacts de l'équipe.
  await page.waitForTimeout(300);
  const launchMails = await page.evaluate(() => (window.__cnMockNotifications || [])
    .filter((mail) => mail.actionType && /without/i.test(mail.subject)));
  expect(launchMails.some((mail) => mail.to.includes('laure.chevalier@lfb.fr'))).toBe(false);

  await expect
    .poll(() => readStoredState(page).then((parsed) => {
      const project = parsed.projects?.find((entry) => entry?.answers?.__project_launch__?.launchedAt);
      return Boolean(project);
    }))
    .toBe(true);

  // Et le constat se corrige.
  await page.getByRole('button', { name: 'Le projet n’est pas lancé' }).click();
  await expect(page.getByText('Le lancement attend la compliance')).toBeVisible();
});
