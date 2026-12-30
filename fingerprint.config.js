// The fingerprint decides whether a push needs a new build (see .eas/workflows/deploy-main.yml).
// The first six skips are Expo's defaults, which this list replaces. The last two keep an edit to an npm script or to
// .gitignore from causing a new build.
/** @type {import('expo/fingerprint').Config} */
module.exports = {
  sourceSkips: [
    'PackageJsonAndroidAndIosScriptsIfNotContainRun',
    'ExpoConfigVersions',
    'ExpoConfigRuntimeVersionIfString',
    'EasJson',
    'Easignore',
    'AutolinkingConfigPaths',
    'PackageJsonScriptsAll',
    'GitIgnore',
  ],
};
