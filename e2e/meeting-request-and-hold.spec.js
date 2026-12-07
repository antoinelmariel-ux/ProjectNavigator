import { test, expect } from '@playwright/test';
import {
  collectConsoleErrors,
  confirmInAppDialog,
  createAndSubmitProject,
  goToProjectsHome,
  gotoHome,
  grantSelfComplianceExpertAndCommitteeAccess,
  openTriggeredProjectAndExpandTeam,
  patchStateOnBoot,
  readStoredState
} from './fixtures.js';

const USER_EMAIL = 'bertrand.darieux@lfb.fr';

const readMails = (page) => page.evaluate(() => window.__cnMockNotifications || []);

const readSubmittedProject = async (page) => {
  const state = await readStoredState(page);
  return state.projects?.find((entry) => String(entry?.id || '').startsWith('project-') && entry.status === 'submitted') || null;
};

test.describe('Réunion avec les experts internes', () => {
  test('un expert demande une réunion, le porteur l’organise par un fichier Outlook', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await gotoHome(page);
    await grantSelfComplianceExpertAndCommitteeAccess(page);
    await createAndSubmitProject(page);
    // Le comité par défaut n'a aucun critère : on le déclenche sur ce projet, comme le ferait un
    // expert qui l'y réintègre.
    await patchStateOnBoot(page, (stored) => {
      (stored?.projects || []).forEach((project) => {
        if (project?.status === 'submitted' && String(project.id || '').startsWith('project-')) {
          const comments = project.answers.__compliance_team_comments__ || {};
          comments.forcedCommitteeIds = ['committee-default'];
          project.answers.__compliance_team_comments__ = comments;
        }
      });
      return stored;
    });
    await page.reload();
    await expect(page.getByRole('button', { name: 'Ouvrir' }).first()).toBeVisible();
    await openTriggeredProjectAndExpandTeam(page, 'Contrôle pub');

    const panel = page.getByTestId('meeting-request-panel');
    await expect(panel).toBeVisible();
    await panel.getByTestId('meeting-request-button').click();

    await expect
      .poll(async () => (await readSubmittedProject(page))?.answers?.__meeting_requests__?.responses?.[USER_EMAIL]?.answer || '')
      .toBe('yes');
    await expect(panel.getByTestId('meeting-requested-badge')).toBeVisible();
    await expect(page.getByTestId('team-meeting-badge-controle_pub')).toBeVisible();

    const project = await readSubmittedProject(page);
    const notified = project.answers.__meeting_requests__.notified || [];
    const mails = await readMails(page);
    const meetingMails = mails.filter((mail) => /meetingResponse=yes/.test(mail.body || ''));
    expect(meetingMails.flatMap((mail) => mail.to).sort()).toEqual([...notified].sort());
    meetingMails.forEach((mail) => {
      expect(mail.body).toContain('meetingResponse=no');
      expect(mail.to).not.toContain(USER_EMAIL);
    });
    // Les membres du comité déclenché sont informés aussi, au titre du comité.
    const committeeMails = meetingMails.filter((mail) => /meetingCommittee=/.test(mail.body || ''));
    expect(committeeMails.length).toBeGreaterThan(0);
    committeeMails.forEach((mail) => expect(mail.body).not.toContain('meetingTeam='));
    expect(committeeMails.flatMap((mail) => mail.to).sort())
      .toEqual(['comite.validation@company.com', 'secretariat.validation@company.com']);

    await panel.getByTestId('meeting-organize-button').click();
    await expect(panel.getByTestId('meeting-attendees')).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await panel.getByTestId('meeting-download-ics').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.ics$/);

    const ics = await page.evaluate(() => window.__cnLastMeetingInvitation || '');
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics.replace(/\r\n /g, '')).toContain(`projectId=${project.id}`);
    notified.forEach((email) => expect(ics.replace(/\r\n /g, '')).toContain(`OPT-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${email}`));

    await expect
      .poll(async () => Boolean((await readSubmittedProject(page))?.answers?.__meeting_requests__?.organizedAt))
      .toBe(true);
    await expect(panel.getByTestId('meeting-organized')).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('Projet en standby, annulé ou sans nouvelles', () => {
  test('le porteur met son projet en standby : experts prévenus, projet sorti de la file, réactivable', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await gotoHome(page);
    await grantSelfComplianceExpertAndCommitteeAccess(page);
    await createAndSubmitProject(page);

    await page.getByTestId('project-standby-button').click();
    const dialog = page.getByTestId('confirm-dialog');
    await dialog.getByRole('textbox').fill('Budget gelé');
    await confirmInAppDialog(page);

    await expect(page.getByTestId('project-hold-banner')).toHaveAttribute('data-hold-state', 'standby');
    await expect.poll(async () => (await readSubmittedProject(page))?.answers?.__project_hold__?.state || '').toBe('standby');
    const project = await readSubmittedProject(page);
    expect(project.answers.__project_hold__).toMatchObject({ state: 'standby', by: USER_EMAIL, note: 'Budget gelé' });
    const holdMails = (await readMails(page)).filter((mail) => /standby/i.test(mail.subject || ''));
    expect(holdMails.length).toBeGreaterThan(0);
    holdMails.forEach((mail) => expect(mail.to).not.toContain(USER_EMAIL));

    await goToProjectsHome(page);
    await expect(page.getByTestId(`project-lifecycle-badge-${project.id}`).first()).toHaveAttribute('data-lifecycle', 'standby');
    await page.getByRole('button', { name: /Abandonnés \/ en standby/ }).click();
    await expect(page.locator(`#compliance-project-${project.id}`)).toBeVisible();

    await page.locator(`#compliance-project-${project.id}`).getByRole('button', { name: 'Ouvrir' }).click();
    await page.getByTestId('project-resume-button').click();
    await expect(page.getByTestId('project-hold-banner')).toHaveCount(0);
    await expect(page.getByTestId('project-hold-actions')).toBeVisible();
    await expect.poll(async () => (await readSubmittedProject(page))?.answers?.__project_hold__?.state || '').toBe('');
    expect(errors).toEqual([]);
  });

  test('30 jours sans action : relance au porteur, confirmation d’un clic depuis le lien du mail', async ({ page }) => {
    const errors = collectConsoleErrors(page);
    await gotoHome(page);
    await grantSelfComplianceExpertAndCommitteeAccess(page);
    await createAndSubmitProject(page);
    await goToProjectsHome(page);

    // Vieillit le projet de 40 jours : toute date d'action des marqueurs et la date d'envoi.
    await patchStateOnBoot(page, (stored) => {
      const shift = 40 * 24 * 60 * 60 * 1000;
      const age = (value, depth = 0) => {
        if (depth > 10 || !value || typeof value !== 'object') {
          return;
        }
        Object.keys(value).forEach((key) => {
          const entry = value[key];
          if (typeof entry === 'string' && /At$/.test(key) && !Number.isNaN(Date.parse(entry))) {
            value[key] = new Date(Date.parse(entry) - shift).toISOString();
          } else {
            age(entry, depth + 1);
          }
        });
      };
      (stored?.projects || []).forEach((project) => {
        if (project?.status === 'submitted' && !project.__aged) {
          project.__aged = true;
          project.submittedAt = new Date(Date.parse(project.submittedAt) - shift).toISOString();
          age(project.answers);
        }
      });
      return stored;
    });
    await page.reload();

    await expect.poll(async () => (await readSubmittedProject(page))?.answers?.__activity_check__?.reminderSentAt || '').not.toBe('');
    const project = await readSubmittedProject(page);
    await expect(page.getByTestId(`project-activity-awaited-${project.id}`)).toBeVisible();

    const reminder = (await readMails(page)).find((mail) => /projectActivity=active/.test(mail.body || ''));
    expect(reminder?.to).toContain(USER_EMAIL);
    const link = reminder.body.match(/<a href="([^"]*projectActivity=active[^"]*)"/)[1].replace(/&amp;/g, '&');
    const url = new URL(link);
    await page.goto(`/index.html${url.search}`);

    await expect(page.getByText('Merci : votre projet est confirmé comme toujours en cours.')).toBeVisible();
    await expect.poll(async () => (await readSubmittedProject(page))?.answers?.__activity_check__?.confirmedBy || '').toBe(USER_EMAIL);
    await expect(page.getByTestId('project-activity-banner')).toHaveCount(0);
    expect(page.url()).not.toContain('projectActivity');
    expect(errors).toEqual([]);
  });
});
