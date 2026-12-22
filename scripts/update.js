// Sends the current code to installed apps, without a new install: `npm run update:dev` or `npm run update:main`.
// APP_VARIANT is set here so an update for the production app is never published with the dev app's config.
const { execSync } = require('child_process');

const variants = { dev: 'development', main: 'production' }; // channel: variant, the same pairs as in eas.json
const channel = process.argv[2];
const variant = variants[channel];
if (!variant) {
  console.error(`Usage: node scripts/update.js <${Object.keys(variants).join('|')}>`);
  process.exit(1);
}

try {
  execSync(`npx eas-cli@latest update --channel ${channel} --environment ${variant} --platform android`, {
    stdio: 'inherit',
    env: { ...process.env, APP_VARIANT: variant },
  });
} catch (e) {
  process.exit(e.status || 1); // eas has already printed what went wrong
}
