import { isSharePointMode } from '../config/sharepointConfig.js';
import { getRepository } from './listRepository.js';
import { ConflictError } from './errors.js';
import { getProjectActivityFingerprint } from './projectActivitySync.js';

const MAX_ATTEMPTS = 3;

const splitEmails = (value) => String(value || '')
  .split(/[;,]/)
  .map((entry) => entry.trim().toLowerCase())
  .filter(Boolean);

const fromRecord = (record) => ({
  projectId: record.ProjectId || '',
  projectName: record.Title || '',
  isTracked: record.IsTracked === true,
  lastActivityAt: record.LastActivityAt || '',
  toEmails: splitEmails(record.ToEmails),
  ccEmails: splitEmails(record.CcEmails),
  reminderSentAt: record.ReminderSentAt || ''
});

// Colonnes écrites par l'application uniquement ; `ReminderSentAt` appartient au flux.
const toAppFields = (row, { userEmail }) => ({
  Title: row.projectName || row.projectId,
  ProjectId: row.projectId,
  IsTracked: row.isTracked,
  LastActivityAt: row.lastActivityAt || null,
  ToEmails: row.toEmails.join(';'),
  CcEmails: row.ccEmails.join(';'),
  Subject: row.subject,
  Body: row.body,
  NotificationType: row.notificationType,
  UpdatedByEmail: userEmail || '',
  UpdatedAt: new Date().toISOString()
});

export class SharePointProjectActivityProvider {
  constructor() {
    this.repository = getRepository('projectActivity');
  }

  async listAll() {
    const records = await this.repository.getAll();
    return records.map(fromRecord);
  }

  async syncRow(row, { userEmail } = {}) {
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const found = await this.repository.findRawByKey(row.projectId);
      const existing = found ? fromRecord(found.row) : null;
      if (!existing && !row.isTracked) {
        return { written: false, record: null };
      }
      if (existing && getProjectActivityFingerprint(existing) === getProjectActivityFingerprint(row)) {
        return { written: false, record: existing };
      }
      try {
        if (!found) {
          await this.repository.create(toAppFields(row, { userEmail }));
        } else {
          await this.repository.update(found.row.Id, toAppFields(row, { userEmail }), found.etag);
        }
        return { written: true, record: { ...(existing || {}), ...row, reminderSentAt: existing?.reminderSentAt || '' } };
      } catch (error) {
        if (!(error instanceof ConflictError) || attempt === MAX_ATTEMPTS) {
          throw error;
        }
      }
    }
    return { written: false, record: null };
  }
}

export const projectActivityProvider = isSharePointMode() ? new SharePointProjectActivityProvider() : null;
