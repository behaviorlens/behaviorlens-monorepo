// Planted usability defects, all off by default. Turn one on by opening any page
// with ?defect=<name> (several: ?defect=a,b). The choice lasts for the browser
// tab, so it survives navigation; ?defect=none clears it.
//
// Each defect has a known effect, which gives the evaluator golden set and the
// RQ2 study a ground truth to measure against. `checkedBy` says how to tell that a
// fix worked:
//   generated-test  a scripted test fails with the defect and passes without it
//   repeated-runs   only people or personas are affected, so compare how often they fail
//   both            either way shows it
export const DEFECTS = {
  'hidden-checkout': {
    effect: 'The cart\'s checkout button is low-contrast, small and placed below a long note, so it is easy to miss.',
    // The button keeps its test id and still works, so a scripted test finds it.
    checkedBy: 'repeated-runs'
  },
  'silent-search': {
    effect: 'Search is case-sensitive and shows an empty page with no "no results" message.',
    checkedBy: 'both'
  }
};

const STORAGE_KEY = 'demo-site:defects';

const readStored = () => {
  try {
    return JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) || '[]');
  } catch (error) {
    return [];
  }
};

const store = list => {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch (error) {
    // Storage blocked: the flag then only applies to this page load.
  }
};

export const initDefects = (search = window.location.search) => {
  const param = new URLSearchParams(search).get('defect');
  let active = readStored();
  if (param !== null) {
    active = param === 'none'
      ? []
      : param.split(',').map(name => name.trim()).filter(name => name in DEFECTS);
    store(active);
  }
  window.__DEMO_SITE_DEFECTS__ = active;
  return active;
};

// Tells BehaviorLens which version of the shop this visitor has, so attempts can be
// compared between versions. The recorder may load before or after the shop does.
export const reportVariant = () => {
  const variant = [...(window.__DEMO_SITE_DEFECTS__ || [])].sort().join(',');
  if (!variant) return;
  const report = () => window.BehaviorLens?.setVariant?.(variant);
  if (window.BehaviorLens) report();
  else window.addEventListener('behaviorlens:ready', report, { once: true });
};

export const hasDefect = name => (window.__DEMO_SITE_DEFECTS__ || []).includes(name);
