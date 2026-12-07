// Invitation Outlook (.ics) de la « réunion avec les experts internes ». L'application
// n'envoie aucun mail ni aucune invitation : elle prépare un fichier que le porteur ouvre dans
// Outlook, où il garde la main (date, salle, réunion Teams) avant d'envoyer lui-même.
// Participants obligatoires et facultatifs : ROLE=REQ-PARTICIPANT / OPT-PARTICIPANT (RFC 5545).

const CRLF = '\r\n';

const pad = (value) => String(value).padStart(2, '0');

export const formatIcsUtc = (date) => {
  const value = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(value.getTime())) {
    return '';
  }
  return `${value.getUTCFullYear()}${pad(value.getUTCMonth() + 1)}${pad(value.getUTCDate())}T`
    + `${pad(value.getUTCHours())}${pad(value.getUTCMinutes())}${pad(value.getUTCSeconds())}Z`;
};

export const escapeIcsText = (value) => String(value ?? '')
  .replace(/\\/g, '\\\\')
  .replace(/;/g, '\\;')
  .replace(/,/g, '\\,')
  .replace(/\r?\n/g, '\\n');

// Les lignes d'un fichier iCalendar ne dépassent pas 75 octets : au-delà, la suite repart sur
// une ligne commençant par une espace. On coupe sur des caractères entiers (jamais au milieu
// d'une séquence UTF-8).
export const foldIcsLine = (line) => {
  const encoder = new TextEncoder();
  const parts = [];
  let current = '';
  let currentBytes = 0;
  let limit = 75;
  for (const char of String(line)) {
    const bytes = encoder.encode(char).length;
    if (currentBytes + bytes > limit) {
      parts.push(current);
      current = char;
      currentBytes = bytes;
      limit = 74;
    } else {
      current += char;
      currentBytes += bytes;
    }
  }
  parts.push(current);
  return parts.join(`${CRLF} `);
};

const isEmail = (value) => typeof value === 'string' && /^[^\s@]+@[^\s@]+$/.test(value.trim());

const attendeeLine = (email, role) =>
  `ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=${role};PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${email.trim().toLowerCase()}`;

export const buildMeetingIcs = ({
  uid,
  organizerEmail = '',
  organizerName = '',
  required = [],
  optional = [],
  subject = '',
  description = '',
  htmlDescription = '',
  url = '',
  start,
  durationMinutes = 60,
  now = new Date()
} = {}) => {
  const startDate = start instanceof Date ? start : new Date(start);
  if (Number.isNaN(startDate.getTime())) {
    return '';
  }
  const endDate = new Date(startDate.getTime() + Math.max(1, Number(durationMinutes) || 60) * 60000);
  const requiredList = Array.from(new Set(required.filter(isEmail).map((email) => email.trim().toLowerCase())));
  const optionalList = Array.from(new Set(optional.filter(isEmail).map((email) => email.trim().toLowerCase())))
    .filter((email) => !requiredList.includes(email));
  const organizer = isEmail(organizerEmail) ? organizerEmail.trim().toLowerCase() : '';

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Project Navigator//Expert meeting//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(uid || `${formatIcsUtc(now)}-${Math.random().toString(36).slice(2)}@project-navigator`)}`,
    `DTSTAMP:${formatIcsUtc(now)}`,
    `DTSTART:${formatIcsUtc(startDate)}`,
    `DTEND:${formatIcsUtc(endDate)}`,
    `SUMMARY:${escapeIcsText(subject)}`,
    `DESCRIPTION:${escapeIcsText(description)}`
  ];
  if (htmlDescription) {
    lines.push(`X-ALT-DESC;FMTTYPE=text/html:${escapeIcsText(htmlDescription)}`);
  }
  if (url && /^https?:\/\//i.test(url)) {
    lines.push(`URL:${url}`);
  }
  if (organizer) {
    lines.push(organizerName
      ? `ORGANIZER;CN="${String(organizerName).replace(/["\r\n]/g, '')}":mailto:${organizer}`
      : `ORGANIZER:mailto:${organizer}`);
  }
  requiredList.forEach((email) => lines.push(attendeeLine(email, 'REQ-PARTICIPANT')));
  optionalList.forEach((email) => lines.push(attendeeLine(email, 'OPT-PARTICIPANT')));
  lines.push('STATUS:CONFIRMED', 'SEQUENCE:0', 'TRANSP:OPAQUE', 'END:VEVENT', 'END:VCALENDAR');

  return lines.map(foldIcsLine).join(CRLF) + CRLF;
};

// Prochain jour ouvré à 10 h (heure locale) : la proposition par défaut du formulaire.
export const getDefaultMeetingStart = (from = new Date()) => {
  const date = new Date(from.getTime());
  date.setDate(date.getDate() + 1);
  while (date.getDay() === 0 || date.getDay() === 6) {
    date.setDate(date.getDate() + 1);
  }
  date.setHours(10, 0, 0, 0);
  return date;
};
