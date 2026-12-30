// Sends the code in this folder to installed apps, without a new install:
//   npm run update:dev    the dev app
//   npm run update:main   the real app; only from the main branch, and only if an installed build can run this code
// A push to main already does the second one by itself (.eas/workflows/deploy-main.yml).
// APP_VARIANT is set here so an update for one app is never published with the other app's config.
const { execSync } = require('child_process');

const variants = { dev: 'development', main: 'production' }; // channel: variant, the same pairs as in eas.json
const channel = process.argv[2];
const variant = variants[channel];

const stop = (message) => {
  console.error(message);
  process.exit(1);
};
if (!variant) stop(`Usage: node scripts/update.js <${Object.keys(variants).join('|')}>`);

const env = { ...process.env, APP_VARIANT: variant };
const run = (command) => execSync(command, { stdio: 'inherit', env });
const read = (command) => execSync(command, { stdio: ['inherit', 'pipe', 'inherit'], env, encoding: 'utf8' }).trim();

try {
  if (channel === 'main') {
    const branch = read('git branch --show-current');
    if (branch !== 'main') stop(`This is the "${branch}" branch. The real app is updated from main: git switch main`);

    // An update for a runtime version that no build has would be published, but no app would ever get it.
    const { runtimeVersion } = JSON.parse(read('npx expo-updates runtimeversion:resolve --platform android'));
    const builds = JSON.parse(
      read(
        `npx eas-cli@latest build:list --platform android --channel main --status finished --runtime-version ${runtimeVersion} --limit 1 --json --non-interactive`
      )
    );
    if (!builds.length) {
      stop(
        `No finished production build can run this code (runtime version ${runtimeVersion}), so nothing was sent.\n` +
          'Something native changed, or this PC works out a different runtime version than Expo. Push to main instead:\n' +
          'Expo then sends the update or makes a new build itself.'
      );
    }
    console.log(`This update reaches apps with runtime version ${runtimeVersion}, such as build ${builds[0].id}.`);
  }
  run(`npx eas-cli@latest update --channel ${channel} --environment ${variant} --platform android`);
} catch (e) {
  process.exit(e.status || 1); // the command has already printed what went wrong
}
