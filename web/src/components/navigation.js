export const primaryNavigation = [
  { path: 'index.html', page: 'home', label: 'Home', icon: 'home' },
  { path: 'virtual-football.html', page: 'virtual-football', label: 'Virtual football', icon: 'virtual' },
  { path: 'football.html', page: 'football', label: 'Football', icon: 'football' },
  { path: 'predictions.html', page: 'predictions', label: '49ja', icon: 'casino' },
  { path: 'time-analysis.html', page: 'time-analysis', label: 'Time analysis', icon: 'analytics' },
  { path: 'gap-analysis.html', page: 'gap-analysis', label: 'Gap analysis', icon: 'analytics' },
  { path: 'history.html', page: 'history', label: 'Results', icon: 'history' },
  { path: 'virtual-results.html', page: 'virtual-results', label: 'Virtual results', icon: 'history' },
  { path: 'record.html', page: 'record', label: 'Our record', icon: 'analytics' },
  { path: 'predictions.html#analysis', page: 'predictions', hash: 'analysis', label: 'Prediction analysis', icon: 'analytics' },
  { path: 'journal.html', page: 'journal', label: 'Betting journal', icon: 'journal' },
  { path: 'account.html', page: 'account', label: 'Account', icon: 'account' },
  { path: 'automation.html', page: 'automation', label: 'Automation', icon: 'settings' },
];

export const moreNavigation = [
  { path: 'free-trial.html', page: 'free-trial', label: '49ja free trial' },
  { path: 'pricing.html', page: 'pricing', label: 'Pricing' },
  { path: 'guide.html', page: 'guide', label: 'Prediction guide' },
  { path: 'calculator.html', page: 'calculator', label: 'Martingale calculator' },
  { path: 'suggestions.html', page: 'suggestions', label: 'Strategy suggestions' },
  { path: 'videos.html', page: 'videos', label: 'Video library' },
  { path: 'about.html', page: 'about', label: 'About' },
  { path: 'contact.html', page: 'contact', label: 'Contact support' },
  { path: 'privacy.html', page: 'privacy', label: 'Privacy policy' },
  { path: 'terms.html', page: 'terms', label: 'Terms of service' },
];

export const adminNavigation = [
  { path: 'automation-monitor.html', page: 'automation-monitor', label: 'Automation monitor', icon: 'monitor' },
  { path: 'virtual-monitor.html', page: 'virtual-monitor', label: 'Virtual football monitor', icon: 'virtual' },
  { path: 'pick-videos.html', page: 'pick-videos', label: 'Pick videos', icon: 'football' },
  { path: 'statistics-analysis.html', page: 'statistics-analysis', label: 'Statistics analysis', icon: 'analytics' },
];

const pageTitles = {
  about: 'About',
  account: 'Account',
  analysis: 'Prediction analysis',
  automation: 'Automation & Settings',
  'automation-monitor': 'Automation Monitor',
  'virtual-monitor': 'Virtual Football Monitor',
  'pick-videos': 'Pick Videos',
  'statistics-analysis': 'Statistics Analysis',
  calculator: 'Martingale Calculator',
  contact: 'Contact',
  football: 'Football predictions',
  'free-trial': '49ja Free Trial',
  guide: 'Prediction Guide',
  history: 'Prediction History',
  journal: 'Betting Journal',
  'gap-analysis': 'Gap Analysis',
  'time-analysis': 'Historical Time Analysis',
  home: 'Home',
  login: 'Log in',
  pricing: 'Pricing',
  record: 'Our Record',
  predictions: window.location.hash === '#analysis' ? 'Prediction analysis' : '49ja predictions',
  privacy: 'Privacy Policy',
  signup: 'Create account',
  suggestions: 'Strategy Suggestions',
  terms: 'Terms of Service',
  'verify-email': 'Verify email',
  'virtual-football': 'Virtual Football',
  'virtual-results': 'Virtual football results',
  'virtual-automation': 'Virtual automation',
  testimonials: 'How we work',
  videos: 'Video Library',
};

export function isNavigationItemActive(item, page) {
  if (item.hash) return page === item.page && window.location.hash === `#${item.hash}`;
  if (page === 'predictions' && item.page === 'predictions') return window.location.hash !== '#analysis';
  return page === item.page;
}

export function getPageTitle(page) {
  return pageTitles[page] || 'Emmy-Bet';
}
