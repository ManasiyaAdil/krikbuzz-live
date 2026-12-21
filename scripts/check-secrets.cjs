/**
 * Safe secret scanner for local pre-commit checks and GitHub Actions CI.
 * NEVER prints secret values — reports only file path, line number, and rule name.
 */
const fs = require('node:fs');
const cp = require('node:child_process');

const FORBIDDEN_TRACKED_FILE_RE = /(^|\/)\.env($|\.(?!example$))/i;

const RULES = [
  { name: 'GOOGLE_API_KEY', regex: /AIza[0-9A-Za-z\-_]{25,}/ },
  { name: 'GEMINI_OAUTH_OR_KEY', regex: /GEMINI_API_KEY=(?!\s*$)[^\s#]{15,}/ },
  { name: 'LIVE_DATABASE_URL', regex: /DATABASE_URL=postgres(?:ql)?:\/\/(?!.*(?:localhost|127\.0\.0\.1|krikbuzz:krikbuzz|USER:PASSWORD|change_me))[^\s#]{20,}/i },
  { name: 'PRIVATE_KEY_BLOCK', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ }
];

function getTrackedFiles() {
  const out = cp.execFileSync('git', ['ls-files'], { encoding: 'utf8' });
  return out.split(/\r?\n/).filter(Boolean);
}

const files = getTrackedFiles();
const findings = [];

for (const file of files) {
  if (FORBIDDEN_TRACKED_FILE_RE.test(file)) {
    findings.push({ file, line: 0, rule: 'FORBIDDEN_TRACKED_ENV_FILE' });
    continue;
  }
  if (!fs.existsSync(file)) continue;
  const stat = fs.statSync(file);
  if (stat.size > 2 * 1024 * 1024) continue;
  // Skip binary files
  if (/\.(png|jpg|jpeg|gif|webp|ico|mp4|woff2?|ttf|pdf)$/i.test(file)) continue;
  if (file === 'scripts/check-secrets.cjs') continue;

  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const rule of RULES) {
      if (rule.regex.test(line)) {
        findings.push({ file, line: i + 1, rule: rule.name });
      }
    }
  }
}

if (findings.length > 0) {
  console.error('SECRET SCAN FAILED (values redacted):');
  for (const f of findings) {
    console.error(`  - ${f.file}:${f.line} [${f.rule}]`);
  }
  process.exit(1);
}

console.log(`Secret scan passed (${files.length} tracked files checked, 0 leaks).`);
