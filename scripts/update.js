// Sends the current code to the installed dev app, without a new install: `npm run update:dev`.
// The production app gets its updates from a push to main (.eas/workflows/deploy-main.yml).
// APP_VARIANT is set here so an update for the dev app is never published with the production app's config.
const { execSync } = require('child_process');

if (process.argv[2] !== 'dev') {
  console.error('Usage: node scripts/update.js dev');
  process.exit(1);
}

try {
  execSync('npx eas-cli@latest update --channel dev --environment development --platform android', {
    stdio: 'inherit',
    env: { ...process.env, APP_VARIANT: 'development' },
  });
} catch (e) {
  process.exit(e.status || 1); // eas has already printed what went wrong
}
