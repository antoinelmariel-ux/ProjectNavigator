import { isSharePointMode } from '../config/sharepointConfig.js';
import { getRepository } from './listRepository.js';
import { loadPersistedMockMap, savePersistedMockMap } from './mockProviderPersistence.js';
import { normalizeClaim, normalizeClaimHistory } from './projectClaims.js';
import { normalizePerimeterFollowers } from './perimeterFollowers.js';
import { getStatusHistory } from './perimeterReview.js';
import { getAdminProxy, normalizeAdminProxy } from './adminProxyOpinion.js';

// La prise en charge d'un périmètre (voir projectClaims.js) voyage avec la ligne racine :
// `AssigneeEmail` reste lisible dans les vues SharePoint natives, `ClaimJson` porte le détail
// (date, auteur de l'attribution, motif, relance envoyée) et l'historique. Les personnes ajoutées
// au suivi du périmètre (perimeterFollowers.js) y voyagent aussi, sans colonne dédiée.
// La date de l'avis aussi (`review`) : `UpdatedAt` est réécrit à chaque écriture de la ligne
// racine — réponse dans le fil, prise en charge, relance — et ne dit donc pas quand l'avis a
// été rendu. Sans elle, la version de l'avis (« à ré-examiner ») et la confirmation du round
// final disparaissaient aussi au rechargement depuis SharePoint.
const REVIEW_FIELDS = ['statusUpdatedAt', 'reviewedAt', 'reviewedVersion', 'needsReviewSince', 'confirmation', 'sessionId', 'sessionOutcomes', 'statusHistory'];
const OBJECT_REVIEW_FIELDS = ['confirmation', 'sessionOutcomes'];

const toReviewPayload = (entry) => {
  const review = {};
  REVIEW_FIELDS.forEach((key) => {
    const value = entry?.[key];
    if (typeof value === 'string' && value.length > 0) {
      review[key] = value;
    } else if (Number.isInteger(value) && value > 0) {
      review[key] = value;
    } else if (key === 'statusHistory') {
      const history = getStatusHistory(entry);
      if (history.length > 0) {
        review[key] = history;
      }
    } else if (OBJECT_REVIEW_FIELDS.includes(key) && value && typeof value === 'object' && !Array.isArray(value)) {
      review[key] = value;
    }
  });
  return Object.keys(review).length > 0 ? review : null;
};

const fromReviewPayload = (payload) => {
  const review = payload?.review && typeof payload.review === 'object' && !Array.isArray(payload.review)
    ? payload.review
    : {};
  return toReviewPayload(review) || {};
};

const toClaimColumns = (entry) => {
  const claim = normalizeClaim(entry?.claim);
  const history = normalizeClaimHistory(entry?.claimHistory);
  const followers = normalizePerimeterFollowers(entry?.followers);
  const adminProxy = getAdminProxy(entry);
  const review = toReviewPayload(entry);

  if (!claim && history.length === 0 && followers.length === 0 && !adminProxy && !review) {
    return { AssigneeEmail: '', ClaimJson: {} };
  }

  return {
    AssigneeEmail: claim?.assigneeEmail || '',
    ClaimJson: {
      claim: claim || null,
      history,
      ...(followers.length > 0 ? { followers } : {}),
      ...(adminProxy ? { adminProxy } : {}),
      ...(review ? { review } : {})
    }
  };
};

const fromClaimColumns = (row) => {
  const payload = row?.ClaimJson && typeof row.ClaimJson === 'object' ? row.ClaimJson : {};
  const claim = normalizeClaim(payload.claim || (row?.AssigneeEmail ? { assigneeEmail: row.AssigneeEmail } : null));
  const claimHistory = normalizeClaimHistory(payload.history);
  const followers = normalizePerimeterFollowers(payload.followers);
  const adminProxy = normalizeAdminProxy(payload.adminProxy);
  return {
    ...(claim ? { claim } : {}),
    ...(claimHistory.length > 0 ? { claimHistory } : {}),
    ...(followers.length > 0 ? { followers } : {}),
    ...(adminProxy ? { adminProxy } : {}),
    ...fromReviewPayload(payload)
  };
};

// Un commentaire racine (team:<id> ou committee:<id>) a un id déterministe : le republier
// met à jour la même ligne au lieu d’en créer une nouvelle à chaque édition.
const buildSectionKey = (targetType, targetId) => `${targetType === 'committee' ? 'committee' : 'team'}:${targetId}`;
const buildRootId = (projectId, sectionKey) => `${projectId}::${sectionKey}`;

// Seul « pending_information » signale un échange encore ouvert : validated,
// validated_with_conditions, rejected et not_concerned sont tous des statuts finaux.
const isResolvedStatus = (status) => typeof status === 'string' && status !== '' && status !== 'pending_information';

const toRootFields = (projectId, sectionKey, entry, userEmail) => {
  const rootId = buildRootId(projectId, sectionKey);
  return {
    CommentId: rootId,
    ProjectId: projectId,
    SectionKey: sectionKey,
    Message: typeof entry.comment === 'string' ? entry.comment : '',
    CommentType: 'root',
    ThreadId: rootId,
    Status: typeof entry.status === 'string' ? entry.status : '',
    Resolved: isResolvedStatus(entry.status),
    AttachmentsJson: Array.isArray(entry.attachments) ? entry.attachments : [],
    ...toClaimColumns(entry),
    CreatedByEmail: userEmail || '',
    UpdatedByEmail: userEmail || '',
    UpdatedAt: new Date().toISOString()
  };
};

const toReplyFields = (projectId, sectionKey, rootId, reply, userEmail) => ({
  CommentId: reply.id,
  ProjectId: projectId,
  SectionKey: sectionKey,
  Message: typeof reply.message === 'string' ? reply.message : '',
  CommentType: 'reply',
  ThreadId: rootId,
  Status: '',
  Resolved: false,
  AttachmentsJson: Array.isArray(reply.attachments) ? reply.attachments : [],
  // La date de modification (threadReplyEdit.js) voyage dans ClaimJson, inutilisé sur une
  // ligne de réponse : pas de nouvelle colonne à créer.
  ClaimJson: typeof reply.editedAt === 'string' && reply.editedAt ? { editedAt: reply.editedAt } : {},
  CreatedByEmail: reply.authorEmail || userEmail || '',
  UpdatedByEmail: reply.authorEmail || userEmail || '',
  // Pas de colonne dédiée à la date de création d’une réponse : UpdatedAt en tient lieu, et
  // une modification le garde (c’est aussi la clé de tri du fil).
  UpdatedAt: reply.createdAt || new Date().toISOString()
});

// Regroupe les lignes plates d’un projet en la forme {teams, committees} attendue par
// normalizeComplianceComments côté UI.
const reconstructFromRows = (rows) => {
  const teams = {};
  const committees = {};
  const roots = new Map();

  rows
    .filter((row) => row.CommentType !== 'reply')
    .forEach((row) => {
      const [kind, id] = String(row.SectionKey || '').split(':');
      // Une ligne écrite avant que la date de l'avis voyage dans ClaimJson n'a que UpdatedAt.
      const entry = {
        comment: row.Message || '',
        status: row.Status || '',
        statusUpdatedAt: row.UpdatedAt || '',
        attachments: Array.isArray(row.AttachmentsJson) ? row.AttachmentsJson : [],
        replies: [],
        ...fromClaimColumns(row)
      };
      roots.set(row.ThreadId || row.CommentId, entry);
      if (kind === 'committee' && id) {
        committees[id] = entry;
      } else if (kind === 'team' && id) {
        teams[id] = entry;
      }
    });

  rows
    .filter((row) => row.CommentType === 'reply')
    .sort((a, b) => String(a.UpdatedAt || '').localeCompare(String(b.UpdatedAt || '')))
    .forEach((row) => {
      const rootEntry = roots.get(row.ThreadId);
      if (!rootEntry) {
        return;
      }
      rootEntry.replies.push({
        id: row.CommentId,
        message: row.Message || '',
        authorName: row.CreatedByEmail || '',
        authorEmail: row.CreatedByEmail || '',
        createdAt: row.UpdatedAt || '',
        ...(typeof row.ClaimJson?.editedAt === 'string' && row.ClaimJson.editedAt
          ? { editedAt: row.ClaimJson.editedAt }
          : {}),
        attachments: Array.isArray(row.AttachmentsJson) ? row.AttachmentsJson : []
      });
    });

  return { teams, committees };
};

// Regroupe des lignes de plusieurs projets en { [projectId]: {teams, committees} },
// pour un chargement en un seul appel (voir listAllComments).
const groupRowsByProject = (rows) => {
  const byProject = new Map();
  rows.forEach((row) => {
    const projectId = row?.ProjectId;
    if (!projectId) {
      return;
    }
    if (!byProject.has(projectId)) {
      byProject.set(projectId, []);
    }
    byProject.get(projectId).push(row);
  });

  const result = {};
  byProject.forEach((projectRows, projectId) => {
    result[projectId] = reconstructFromRows(projectRows);
  });
  return result;
};

const MOCK_COMMENTS_STORAGE_KEY = 'complianceNavigatorMockComplianceComments';

class MockComplianceCommentsProvider {
  constructor() {
    this.rows = loadPersistedMockMap(MOCK_COMMENTS_STORAGE_KEY);
  }

  async listComments(projectId) {
    const rows = Array.from(this.rows.values()).filter((row) => row.ProjectId === projectId);
    return reconstructFromRows(rows);
  }

  async listAllComments() {
    return groupRowsByProject(Array.from(this.rows.values()));
  }

  async upsertComment(projectId, targetType, targetId, entry, { userEmail } = {}) {
    const sectionKey = buildSectionKey(targetType, targetId);
    const rootId = buildRootId(projectId, sectionKey);

    this.rows.set(rootId, toRootFields(projectId, sectionKey, entry, userEmail));
    (Array.isArray(entry.replies) ? entry.replies : []).forEach((reply) => {
      const fields = toReplyFields(projectId, sectionKey, rootId, reply, userEmail);
      this.rows.set(fields.CommentId, fields);
    });
    savePersistedMockMap(MOCK_COMMENTS_STORAGE_KEY, this.rows);
  }

  async removeAllForProject(projectId) {
    Array.from(this.rows.entries())
      .filter(([, row]) => row.ProjectId === projectId)
      .forEach(([commentId]) => this.rows.delete(commentId));
    savePersistedMockMap(MOCK_COMMENTS_STORAGE_KEY, this.rows);
  }
}

export class SharePointComplianceCommentsProvider {
  constructor() {
    this.repository = getRepository('complianceComments');
  }

  async listComments(projectId) {
    const records = await this.repository.findBy('ProjectId', projectId);
    return reconstructFromRows(records);
  }

  async listAllComments() {
    const records = await this.repository.getAll();
    return groupRowsByProject(records);
  }

  async upsertComment(projectId, targetType, targetId, entry, { userEmail } = {}) {
    const sectionKey = buildSectionKey(targetType, targetId);
    const rootId = buildRootId(projectId, sectionKey);

    await this.repository.upsertByKey(toRootFields(projectId, sectionKey, entry, userEmail));

    const replies = Array.isArray(entry.replies) ? entry.replies : [];
    // Séquentiel : upsertByKey relit la ligne avant d’écrire ; un Promise.all n’apporterait
    // qu’un risque de course sur le digest partagé pour un gain négligeable (peu de réponses).
    for (const reply of replies) {
      await this.repository.upsertByKey(toReplyFields(projectId, sectionKey, rootId, reply, userEmail));
    }
  }

  async removeAllForProject(projectId) {
    const records = await this.repository.findBy('ProjectId', projectId);
    await Promise.all(
      records
        .filter((record) => record.spItemId != null)
        .map((record) => this.repository.remove(record.spItemId))
    );
  }
}

export const complianceCommentsProvider = isSharePointMode()
  ? new SharePointComplianceCommentsProvider()
  : new MockComplianceCommentsProvider();
