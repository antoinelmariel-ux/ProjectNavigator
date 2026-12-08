import { formatCommitteeSessionWindow } from './committeeSessions.js';

// Description d'une séance dans les e-mails du calendrier des comités (en anglais, comme tous les
// e-mails de notification). Ni lien Teams ni salle, délibérément : un mail se transfère et son
// texte est conservé dans CN_NotificationsQueue. Le « comment rejoindre » ne vit que dans
// l'invitation Outlook (étapes 2 et 3) et dans l'application.
export const describeCommitteeSessionForEmail = (session, { withJoinHint = true } = {}) => {
  const slot = formatCommitteeSessionWindow(session);
  if (!slot) {
    return '';
  }
  const hint = withJoinHint ? ' How to join is in your Outlook invitation for this session, and in Project Navigator.' : '';
  return `Session: ${slot}.${hint}`;
};
