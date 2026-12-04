// Description déclarative des colonnes SharePoint, partagée par tous les dépôts de listes.
// `json` liste les colonnes « texte multiligne » qui transportent du JSON : côté SharePoint ce
// sont des chaînes, côté application des objets — c’est la seule vraie divergence avec les mocks.

const OBJECT = 'object';
const ARRAY = 'array';

export const LIST_SCHEMAS = {
  projects: {
    keyField: 'ProjectId',
    columns: [
      'Title',
      'ProjectId',
      'Status',
      'OwnerEmail',
      'CurrentEditorEmail',
      'AnswersJson',
      'AnalysisJson',
      'ProgressAnswered',
      'ProgressTotal',
      'SubmissionDate',
      'CancelledDate',
      'LastAutosaveAt',
      'RowVersion',
      'CreatedByEmail',
      'UpdatedByEmail'
    ],
    json: { AnswersJson: OBJECT, AnalysisJson: OBJECT },
    numbers: ['ProgressAnswered', 'ProgressTotal', 'RowVersion'],
    booleans: [],
    // Colonne native de toute liste SharePoint (date de création de l'élément) : lue, jamais
    // écrite, et absente du script de création puisque SharePoint la fournit lui-même.
    readOnlyColumns: ['Created']
  },
  inspirations: {
    keyField: 'InspirationId',
    columns: [
      'Title',
      'InspirationId',
      'Visibility',
      'InspirationJson',
      'RowVersion',
      'CreatedByEmail',
      'UpdatedByEmail',
      'UpdatedAt'
    ],
    json: { InspirationJson: OBJECT },
    numbers: ['RowVersion'],
    booleans: []
  },
  complianceComments: {
    keyField: 'CommentId',
    columns: [
      'CommentId',
      'ProjectId',
      'SectionKey',
      'Message',
      'CommentType',
      'ThreadId',
      'Status',
      'AttachmentsJson',
      'Resolved',
      'AssigneeEmail',
      'ClaimJson',
      'RowVersion',
      'CreatedByEmail',
      'UpdatedByEmail',
      'UpdatedAt'
    ],
    json: { AttachmentsJson: ARRAY, ClaimJson: OBJECT },
    numbers: ['RowVersion'],
    booleans: ['Resolved']
  },
  projectMembers: {
    keyField: 'EntryId',
    columns: ['EntryId', 'ProjectId', 'MemberEmail', 'Role', 'CanSubmit'],
    json: {},
    numbers: [],
    booleans: ['CanSubmit']
  },
  showcaseStickyNotes: {
    keyField: 'StickyId',
    columns: [
      'StickyId',
      'ProjectId',
      'ShowcaseSection',
      'AnchorJson',
      'Content',
      'Color',
      'RepliesJson',
      'AttachmentsJson',
      'Resolved',
      'RowVersion',
      'CreatedByEmail',
      'UpdatedByEmail',
      'UpdatedAt'
    ],
    json: { AnchorJson: OBJECT, RepliesJson: ARRAY, AttachmentsJson: ARRAY },
    numbers: ['RowVersion'],
    booleans: ['Resolved']
  },
  filesIndex: {
    keyField: 'FileId',
    columns: [
      'FileId',
      'EntityType',
      'EntityId',
      'Path',
      'UploadedBy',
      'UploadedAt',
      'Checksum'
    ],
    json: {},
    numbers: [],
    booleans: []
  },
  notificationsQueue: {
    keyField: null,
    columns: [
      'Title',
      'NotificationType',
      'ToEmails',
      'CcEmails',
      'Body',
      'ProjectId',
      'Status',
      'SentAt',
      'ErrorMessage',
      // Regroupement des mails de message écrits coup sur coup (notificationGrouping.js) : une
      // ligne en attente reçoit les messages suivants de même clé, le flux attend avant d'envoyer.
      'GroupKey',
      'MessagesJson'
    ],
    json: { MessagesJson: ARRAY },
    numbers: [],
    booleans: []
  },
  // File d'attente consommée par un flux Power Automate qui ajoute la personne visée comme
  // membre du site (droits que la session de l'utilisateur courant n'a presque jamais) — voir
  // src/utils/siteAccessQueue.js et docs/migration-v2/MODE-OPERATOIRE-POWER-AUTOMATE.md.
  siteAccessRequests: {
    keyField: null,
    columns: [
      'Title',
      'TargetEmail',
      'DisplayName',
      'RequestedByEmail',
      'Context',
      'Status',
      'ProcessedAt',
      'ErrorMessage'
    ],
    json: {},
    numbers: [],
    booleans: []
  },
  userProfiles: {
    keyField: 'UserEmail',
    columns: [
      'UserEmail',
      'ActivityScopeJson',
      'PreferredLanguage',
      'HasCompletedOnboarding',
      'TeamPreferencesJson',
      'AbsenceJson',
      'UpdatedAt'
    ],
    json: { ActivityScopeJson: ARRAY, TeamPreferencesJson: OBJECT, AbsenceJson: OBJECT },
    numbers: [],
    booleans: ['HasCompletedOnboarding']
  },
  // Une ligne par projet type du banc d'essai (onglet « Revue Compliance ») : un jeu de réponses
  // nommé, partagé par l'équipe conformité, qui sert à tester les règles et à en créer de
  // nouvelles. `AnswersJson` porte les réponses telles que le questionnaire les produit — même
  // forme que `AnswersJson` de CN_Projects, mais ce n'est jamais un projet réel : rien ici n'est
  // soumis, notifié ni scoré en production. `SortOrder` fixe l'ordre d'affichage de la liste
  // déroulante, comme pour CN_Rules/CN_Teams (aucun glisser-déposer côté application).
  sampleProjects: {
    keyField: 'SampleId',
    columns: [
      'Title',
      'SampleId',
      'AnswersJson',
      'SortOrder',
      'RowVersion',
      'CreatedByEmail',
      'UpdatedByEmail',
      'UpdatedAt'
    ],
    json: { AnswersJson: OBJECT },
    numbers: ['SortOrder', 'RowVersion'],
    booleans: []
  },
  // Une ligne par question de la FAQ affichée dans la fenêtre d'aide. `QuestionJson`/`AnswerJson`
  // transportent le texte traduit {en, fr, de, es} (la réponse en texte riche limité, nettoyé par
  // richText.js à l'affichage) ; `Title` reste une chaîne simple dérivée (question en langue par
  // défaut) pour que la liste soit lisible telle quelle dans SharePoint. `IsPublished` masque une
  // entrée sans la supprimer ; `CategoryJson` (facultatif, traduit) regroupe les questions sous un
  // même intitulé, deux questions étant dans la même catégorie quand leur libellé est identique ; `SortOrder` fixe l'ordre d'affichage (aucun glisser-déposer).
  faq: {
    keyField: 'FaqId',
    columns: [
      'Title',
      'FaqId',
      'QuestionJson',
      'AnswerJson',
      'CategoryJson',
      'IsPublished',
      'SortOrder',
      'RowVersion',
      'CreatedByEmail',
      'UpdatedByEmail',
      'UpdatedAt'
    ],
    json: { QuestionJson: OBJECT, AnswerJson: OBJECT, CategoryJson: OBJECT },
    numbers: ['SortOrder', 'RowVersion'],
    booleans: ['IsPublished']
  },
  // Une ligne par séance de comité (committeeSessions.js). L'ordre du jour entier voyage dans
  // `AgendaJson` sur la ligne de la séance : c'est ce qui permet de départager deux inscriptions
  // simultanées sur le temps restant de la séance (écriture verrouillée par etag, relue et
  // rejouée en cas de conflit — voir committeeSessionsProvider.js).
  committeeSessions: {
    keyField: 'SessionId',
    columns: [
      'Title',
      'SessionId',
      'CommitteeId',
      'StartAt',
      'DurationMinutes',
      'Location',
      'Status',
      'AgendaJson',
      'AttendanceJson',
      'PlanningReminderSentAt',
      'OutlookEventId',
      'RowVersion',
      'CreatedByEmail',
      'UpdatedByEmail',
      'UpdatedAt'
    ],
    json: { AgendaJson: ARRAY, AttendanceJson: OBJECT },
    numbers: ['DurationMinutes', 'RowVersion'],
    booleans: []
  },
  // Une ligne par invitation Outlook d'un chef de projet à une séance de comité
  // (committeeInvitations.js) : l'invitation telle qu'elle doit être. L'application écrit les
  // colonnes de description et incrémente `Revision` ; le flux Power Automate n'écrit que
  // `OutlookEventId`, `OnlineMeetingUrl`, `ProcessedRevision`, `SyncState`, `ErrorMessage` et
  // `ProcessedAt`. `Kind` distingue l'invitation d'un passage de celle des membres. Les deux
  // n'écrivent jamais la même colonne, et le flux ne se redéclenche pas sur sa propre écriture
  // (condition de déclenchement Revision ≠ ProcessedRevision).
  committeeInvitations: {
    keyField: 'InvitationId',
    columns: [
      'Title',
      'InvitationId',
      'SessionId',
      'PassageId',
      'ProjectId',
      'CommitteeId',
      'Kind',
      'Status',
      'Subject',
      'BodyHtml',
      'StartAt',
      'EndAt',
      'Location',
      'Attendees',
      'Revision',
      'ProcessedRevision',
      'OutlookEventId',
      'OnlineMeetingUrl',
      'SyncState',
      'ErrorMessage',
      'ProcessedAt',
      'UpdatedByEmail',
      'UpdatedAt'
    ],
    json: {},
    numbers: ['Revision', 'ProcessedRevision'],
    booleans: []
  },
  // Relance d'inactivité (projectActivitySync.js) : une ligne par projet envoyé. L'application
  // écrit tout sauf `ReminderSentAt`, que seul le flux planifié écrit après avoir déposé la
  // relance dans CN_NotificationsQueue.
  projectActivity: {
    keyField: 'ProjectId',
    columns: [
      'Title',
      'ProjectId',
      'IsTracked',
      'LastActivityAt',
      'ToEmails',
      'CcEmails',
      'Subject',
      'Body',
      'NotificationType',
      'ReminderSentAt',
      'UpdatedByEmail',
      'UpdatedAt'
    ],
    json: {},
    numbers: [],
    booleans: ['IsTracked']
  },
  // Une ligne par règle : la structure (conditions imbriquées, questions par équipe, risques
  // i18n) est trop profonde pour un mapping colonne par colonne, donc l'objet entier voyage
  // dans PayloadJson — RuleId/Title n'existent que pour l'indexation et la lecture dans SharePoint.
  rules: {
    keyField: 'RuleId',
    columns: [
      'Title',
      'RuleId',
      'PayloadJson',
      'SortOrder',
      'RowVersion',
      'CreatedByEmail',
      'UpdatedByEmail',
      'UpdatedAt'
    ],
    json: { PayloadJson: OBJECT },
    numbers: ['SortOrder', 'RowVersion'],
    booleans: []
  },
  // Une ligne par équipe : forme plate (id/name/contacts/expertise), donc colonnes explicites
  // plutôt qu'un blob JSON. `Title` reste une chaîne simple dérivée (lisible telle quelle dans
  // les vues SharePoint natives) ; `NameJson`/`Expertise` transportent le nom et le domaine
  // d'expertise traduits {en, fr, de, es}. `AcceptedLanguagesJson` liste les langues (parmi les 4
  // supportées) dans lesquelles l'équipe peut échanger avec les porteurs de projet ; un tableau
  // vide signifie « toutes les langues acceptées » (voir isLanguageAcceptedBy/translationAudit.js).
  teams: {
    keyField: 'TeamId',
    columns: [
      'Title',
      'TeamId',
      'ContactsJson',
      'NameJson',
      'Expertise',
      'AcceptedLanguagesJson',
      'MemberRulesJson',
      'ClaimStaleDays',
      'ClaimReminderDays',
      'SortOrder',
      'RowVersion',
      'CreatedByEmail',
      'UpdatedByEmail',
      'UpdatedAt'
    ],
    json: {
      ContactsJson: ARRAY,
      NameJson: OBJECT,
      Expertise: OBJECT,
      AcceptedLanguagesJson: ARRAY,
      MemberRulesJson: ARRAY
    },
    numbers: ['ClaimStaleDays', 'ClaimReminderDays', 'SortOrder', 'RowVersion'],
    booleans: []
  },
  // Une ligne par comité de validation : déclencheurs et conditions imbriqués, donc l'objet
  // entier voyage dans PayloadJson (comme pour rules). `Title` (nom) reste lisible dans les vues
  // SharePoint natives. L'interrupteur global « suivi par comité » n'est PAS ici : il concerne
  // tous les comités et vit dans settings.json (`validationCommitteesEnabled`).
  committees: {
    keyField: 'CommitteeId',
    columns: [
      'Title',
      'CommitteeId',
      'PayloadJson',
      'SortOrder',
      'RowVersion',
      'CreatedByEmail',
      'UpdatedByEmail',
      'UpdatedAt'
    ],
    json: { PayloadJson: OBJECT },
    numbers: ['SortOrder', 'RowVersion'],
    booleans: []
  }
};

const emptyValueFor = (kind) => (kind === ARRAY ? [] : {});

const parseJsonColumn = (value, kind) => {
  if (value === null || value === undefined || value === '') {
    return emptyValueFor(kind);
  }
  if (typeof value === 'object') {
    return value;
  }
  try {
    const parsed = JSON.parse(value);
    if (parsed === null || typeof parsed !== 'object') {
      return emptyValueFor(kind);
    }
    if (kind === ARRAY && !Array.isArray(parsed)) {
      return emptyValueFor(kind);
    }
    return parsed;
  } catch {
    return emptyValueFor(kind);
  }
};

export const rowToRecord = (schema, row) => {
  if (!row || typeof row !== 'object') {
    return null;
  }

  const record = { spItemId: row.Id ?? null };

  schema.columns.forEach((column) => {
    const value = row[column];
    if (schema.json[column]) {
      record[column] = parseJsonColumn(value, schema.json[column]);
      return;
    }
    if (schema.numbers.includes(column)) {
      record[column] = value === null || value === undefined || value === '' ? null : Number(value);
      return;
    }
    if (schema.booleans.includes(column)) {
      record[column] = value === null || value === undefined ? null : Boolean(value);
      return;
    }
    record[column] = value === undefined ? null : value;
  });

  (schema.readOnlyColumns || []).forEach((column) => {
    record[column] = row[column] === undefined ? null : row[column];
  });

  return record;
};

export const recordToFields = (schema, record) => {
  const fields = {};
  if (!record || typeof record !== 'object') {
    return fields;
  }

  schema.columns.forEach((column) => {
    const value = record[column];
    if (value === undefined) {
      return;
    }
    if (schema.json[column]) {
      fields[column] = JSON.stringify(value ?? emptyValueFor(schema.json[column]));
      return;
    }
    if (schema.booleans.includes(column)) {
      fields[column] = value === null ? null : Boolean(value);
      return;
    }
    fields[column] = value;
  });

  return fields;
};

export const selectColumns = (schema) => ['Id', ...schema.columns, ...(schema.readOnlyColumns || [])].join(',');
