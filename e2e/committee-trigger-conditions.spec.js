import { test, expect } from '@playwright/test';
import {
  gotoHome,
  createAndSubmitProject,
  grantAdminAccess,
  patchStateOnBoot,
  readStoredState,
  openBackOfficeTab
} from './fixtures.js';

// Conditions de déclenchement d'un comité sur l'analyse (src/utils/committeeConditions.js) :
// règle déclenchée, risques identifiés, équipes impliquées, combinables en ET/OU avec les
// conditions sur les réponses.
const MATCHING_ID = 'committee-conditions-match';
const NOT_MATCHING_ID = 'committee-conditions-miss';

const seedCommittees = (page, committees) => patchStateOnBoot(
  page,
  (stored, seed) => {
    const state = stored || {};
    const alreadySeeded = Array.isArray(state.validationCommitteeConfig?.committees)
      && state.validationCommitteeConfig.committees.some((committee) => committee?.id === seed[0].id);
    if (!alreadySeeded) {
      state.validationCommitteeConfig = { enabled: true, committees: seed };
    }
    return state;
  },
  committees
);

const storedCommittee = async (page, id) =>
  (await readStoredState(page)).validationCommitteeConfig?.committees?.find((entry) => entry.id === id);

test.describe('Conditions de déclenchement des comités', () => {
  test('un administrateur combine une condition sur les équipes impliquées et une règle déclenchée', async ({ page }) => {
    await seedCommittees(page, [{ id: MATCHING_ID, name: 'Comité conditions', emails: ['membre@lfb.fr'] }]);
    await gotoHome(page);
    await grantAdminAccess(page);
    await openBackOfficeTab(page, /Comités de validation/);
    await page.getByRole('button', { name: /Configuration des comités/ }).click();

    const prefix = `validation-committee-${MATCHING_ID}`;
    await page.getByRole('button', { name: 'Créer un groupe de conditions' }).first().click();
    await page.getByRole('combobox', { name: 'Condition 1', exact: true }).first().selectOption('teams');

    const teamsCondition = page.getByTestId(`${prefix}-condition-0-0-analysis`);
    await expect(teamsCondition).toContainText('Condition incomplète');
    await teamsCondition.getByLabel('Comparaison').selectOption('gte');
    await teamsCondition.getByLabel('Valeur').fill('4');
    await expect(teamsCondition).not.toContainText('Condition incomplète');

    await page.getByRole('button', { name: 'Ajouter une condition' }).first().click();
    await page.getByRole('combobox', { name: 'Condition 2', exact: true }).first().selectOption('rule');
    const ruleCondition = page.getByTestId(`${prefix}-condition-0-1-analysis`);
    const ruleSelect = ruleCondition.getByLabel('Règle');
    const firstRuleId = await ruleSelect.locator('option').nth(1).getAttribute('value');
    await ruleSelect.selectOption(firstRuleId);
    await ruleCondition.getByLabel('État').selectOption('not_triggered');

    await expect
      .poll(async () => (await storedCommittee(page, MATCHING_ID))?.conditionGroups?.[0]?.conditions)
      .toEqual([
        { type: 'teams', metric: 'count', operator: 'gte', value: 4 },
        { type: 'rule', ruleId: firstRuleId, operator: 'not_triggered' }
      ]);

    await page.reload();
    await page.getByRole('button', { name: /Accéder au Back-office/ }).click();
    await openBackOfficeTab(page, /Comités de validation/);
    await page.getByRole('button', { name: /Configuration des comités/ }).click();
    await expect(page.getByTestId(`${prefix}-condition-0-0-analysis`).getByLabel('Valeur')).toHaveValue('4');
    await expect(page.getByTestId(`${prefix}-condition-0-1-analysis`).getByLabel('État')).toHaveValue('not_triggered');
  });

  test('un projet déclenche le comité dont les conditions sur l’analyse sont remplies, pas l’autre', async ({ page }) => {
    test.slow();
    await seedCommittees(page, [
      {
        id: MATCHING_ID,
        name: 'Comité au moins une équipe',
        emails: ['membre@lfb.fr'],
        conditionGroups: [{
          logic: 'all',
          conditions: [
            { type: 'teams', metric: 'count', operator: 'gte', value: 1 },
            { type: 'risk', metric: 'count', operator: 'gte', value: 0 }
          ]
        }]
      },
      {
        id: NOT_MATCHING_ID,
        name: 'Comité cinquante équipes',
        emails: ['membre@lfb.fr'],
        conditionGroups: [{
          logic: 'all',
          conditions: [
            { type: 'teams', metric: 'count', operator: 'gte', value: 1 },
            { type: 'teams', metric: 'count', operator: 'gte', value: 50 }
          ]
        }]
      }
    ]);
    await gotoHome(page);
    await createAndSubmitProject(page);

    const section = page.getByRole('region', { name: /Avis Comité/ });
    await expect(section.getByRole('heading', { name: 'Avis Comité (1)' })).toBeVisible();
    const toggle = section.getByRole('button', { name: /Avis Comité/ });
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
      await toggle.click();
    }
    await expect(page.locator(`#compliance-committee-block-${MATCHING_ID}`)).toHaveCount(1);
    await expect(page.locator(`#compliance-committee-block-${NOT_MATCHING_ID}`)).toHaveCount(0);
  });
});
