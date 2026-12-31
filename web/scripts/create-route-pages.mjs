import { copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const outputDirectory = fileURLToPath(new URL('../dist/', import.meta.url));
const indexFile = path.join(outputDirectory, 'index.html');
const pageFiles = [
  'privacy.html',
  'terms.html',
  'automation.html', 'football.html', 'basketball.html', 'virtual-football.html', 'virtual-results.html', 'virtual-automation.html', 'record.html',
  'account.html', 'journal.html',
  'analysis.html',
  'statistics-analysis.html', 'automation-monitor.html', 'virtual-monitor.html', 'pick-videos.html',
  'about.html',
  'pricing.html',
  'predictions.html',
  'history.html',
  'gap-analysis.html',
  'time-analysis.html',
  'guide.html',
  'calculator.html',
  'testimonials.html',
  'suggestions.html',
  'videos.html',
  'contact.html',
  'free-trial.html',
  'login.html',
  'signup.html', 'verify-email.html', 'reset-password.html'
];

await Promise.all(pageFiles.map(page => copyFile(indexFile, path.join(outputDirectory, page))));
console.log(`[Build] Created ${pageFiles.length} static page entry points.`);
