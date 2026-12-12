// Helpers shared by the project pages (new project, settings, members).

// The message the API sent with an { errorCode, message } error, or the fallback.
export const apiErrorMessage = (error, fallback) => {
  const data = error?.response?.data;
  if (data?.errorCode && typeof data.message === 'string') return data.message;
  if (error?.response?.status === 422) return 'Check the fields and try again.';
  return fallback;
};

// Letters that lose their meaning when accents are simply stripped (as in the API).
const TRANSLITERATIONS = {
  ı: 'i', İ: 'i', ß: 'ss', æ: 'ae', ø: 'o', đ: 'd', ł: 'l'
};

// The URL name the API makes from a project name: lower-case words joined by hyphens,
// with accented letters turned into plain ones ("Ürün Analizi" → "urun-analizi").
// The API adds a number when it is taken (shop-2).
export const slugFromName = name => Array.from(String(name || ''))
  .map(char => TRANSLITERATIONS[char] ?? char)
  .join('')
  .normalize('NFKD')
  .replace(/\p{M}/gu, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 48)
  .replace(/-+$/g, '');

export const PROJECT_NAME_MIN_LENGTH = 3;

// Why a project name cannot be used, or '' when it can.
export const projectNameProblem = name => {
  const trimmed = String(name || '').trim();
  if (!trimmed) return 'Enter a project name.';
  if (trimmed.length < PROJECT_NAME_MIN_LENGTH) return 'Use at least 3 characters for the project name.';
  if (slugFromName(trimmed).length < 3) return 'Use at least 3 letters or digits in the project name.';
  return '';
};

// `scheme://host[:port]` of an http(s) address, or '' when it is not one.
export const toOrigin = value => {
  try {
    const url = new URL(String(value || '').trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : '';
  } catch (error) {
    return '';
  }
};

// One origin per line (or comma separated) → { origins, invalid }.
export const parseOrigins = text => {
  const origins = [];
  const invalid = [];
  String(text || '').split(/[\n,]+/).map(line => line.trim()).filter(Boolean)
    .forEach(line => {
      const origin = toOrigin(line);
      if (!origin) invalid.push(line);
      else if (!origins.includes(origin)) origins.push(origin);
    });
  return { origins, invalid };
};

export const copyText = async text => {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  return false;
};

export const initialsOf = name => String(name || '')
  .trim()
  .split(/\s+/u)
  .filter(Boolean)
  .slice(0, 2)
  .map(part => Array.from(part)[0].toLocaleUpperCase())
  .join('');

// The projects whose name or slug contains the query, ignoring case.
export const filterProjects = (projects, query) => {
  const term = String(query || '').trim().toLowerCase();
  if (!term) return projects;
  return projects.filter(project => (
    project.name.toLowerCase().includes(term) || project.slug.toLowerCase().includes(term)
  ));
};
