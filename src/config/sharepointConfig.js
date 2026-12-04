const APP_FOLDER_SEGMENT = '/CN-App/';
const SITE_PATH_PATTERN = /^(\/(?:sites|teams)\/[^/]+)/i;

export const sharepointConfig = {
  lists: {
    projects: 'CN_Projects',
    inspirations: 'CN_Inspirations',
    complianceComments: 'CN_ComplianceComments',
    projectMembers: 'CN_ProjectMembers',
    showcaseStickyNotes: 'CN_ShowcaseStickyNotes',
    filesIndex: 'CN_FilesIndex',
    notificationsQueue: 'CN_NotificationsQueue',
    siteAccessRequests: 'CN_SiteAccessRequests',
    userProfiles: 'CN_UserProfiles',
    rules: 'CN_Rules',
    teams: 'CN_Teams',
    committees: 'CN_Committees',
    sampleProjects: 'CN_SampleProjects',
    faq: 'CN_Faq',
    committeeSessions: 'CN_CommitteeSessions',
    committeeInvitations: 'CN_CommitteeInvitations',
    projectActivity: 'CN_ProjectActivity'
  },
  libraries: {
    app: 'CN-App',
    config: 'CN-Config',
    documents: 'CN-Documents'
  }
};

const stripTrailingSlashes = (value) => String(value || '').replace(/\/+$/, '');

// `_api` n’est exposé qu’à la racine du web SharePoint : depuis /sites/X/CN-App/index.aspx
// il faut remonter à /sites/X, sinon toutes les requêtes tombent en 404.
const deriveWebUrl = (origin, pathname) => {
  const appIndex = pathname.indexOf(APP_FOLDER_SEGMENT);
  if (appIndex !== -1) {
    return origin + pathname.slice(0, appIndex);
  }
  const sitePath = pathname.match(SITE_PATH_PATTERN);
  return sitePath ? origin + sitePath[1] : origin;
};

// Contexte transmis par le web part SPFx (pageContext.web.absoluteUrl). Il prime sur toute
// déduction depuis l'URL de la page, qui ne reste qu'un repli (harnais de dev, tests).
let injectedWebUrl = '';

export const configureSharePointContext = ({ webAbsoluteUrl } = {}) => {
  injectedWebUrl = typeof webAbsoluteUrl === 'string' ? stripTrailingSlashes(webAbsoluteUrl.trim()) : '';
};

export const resetSharePointContextConfig = () => {
  injectedWebUrl = '';
};

export const getWebUrl = () => {
  if (injectedWebUrl) {
    return injectedWebUrl;
  }
  if (typeof window === 'undefined') {
    return '';
  }
  if (typeof window.__CN_WEB_URL__ === 'string' && window.__CN_WEB_URL__) {
    return stripTrailingSlashes(window.__CN_WEB_URL__);
  }
  const location = window.location;
  if (!location || !location.origin) {
    return '';
  }
  return stripTrailingSlashes(deriveWebUrl(location.origin, location.pathname || ''));
};

// L'origine seule (protocole + hôte), sans le chemin du site : nécessaire pour construire un
// lien de fichier direct (bibliothèque de documents), distinct de `getWebUrl()` qui inclut déjà
// le chemin du site et sert de base aux appels `_api`.
export const getOrigin = () => {
  const webUrl = getWebUrl();
  const match = webUrl.match(/^https?:\/\/[^/]+/i);
  return match ? match[0] : webUrl;
};

export const getSiteRelativeUrl = () => {
  const webUrl = getWebUrl();
  if (!webUrl) {
    return '';
  }
  const withoutProtocol = webUrl.replace(/^https?:\/\/[^/]+/i, '');
  return withoutProtocol || '/';
};

export const getLibraryServerRelativeUrl = (libraryKey) => {
  const libraryName = sharepointConfig.libraries[libraryKey];
  if (!libraryName) {
    throw new Error(`Bibliothèque inconnue : ${libraryKey}`);
  }
  const sitePath = getSiteRelativeUrl();
  return `${sitePath === '/' ? '' : sitePath}/${libraryName}`;
};

export const isSharePointMode = () => {
  if (injectedWebUrl) {
    return true;
  }
  if (typeof window === 'undefined' || !window.location) {
    return false;
  }
  const { protocol, hostname } = window.location;
  return protocol === 'https:' && /\.sharepoint\.com$/i.test(hostname || '');
};

export const WEBVIEW_ENV_PARAM = 'env';
export const WEBVIEW_ENV_VALUE = 'WebView';

export const withWebViewEnv = (href) => {
  if (typeof href !== 'string' || !href || !isSharePointMode()) {
    return href;
  }
  try {
    const url = new URL(href);
    url.searchParams.set(WEBVIEW_ENV_PARAM, WEBVIEW_ENV_VALUE);
    return url.toString();
  } catch {
    return href;
  }
};
