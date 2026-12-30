// app.json describes the production app. This file turns it into the dev app, which has its own Android package,
// name, icon and splash so both can be on one phone. Only builds with APP_VARIANT=production (see eas.json) are
// production; every local command gives the dev app.
const IS_PROD = process.env.APP_VARIANT === 'production';

const devImage = (name) => `./assets/images/dev/${name}.png`;

module.exports = ({ config }) => {
  // The generated exp+ link scheme opens the dev server, so only the dev app may claim it.
  const plugins = [...config.plugins, ['expo-dev-client', { addGeneratedScheme: !IS_PROD }]];
  if (IS_PROD) return { ...config, plugins };

  return {
    ...config,
    name: 'Dev Poultry',
    scheme: `${config.scheme}-dev`,
    runtimeVersion: { policy: 'appVersion' }, // matches the local android/ folder
    icon: devImage('icon'),
    android: {
      ...config.android,
      package: `${config.android.package}.dev`,
      adaptiveIcon: {
        backgroundColor: '#F5A524',
        foregroundImage: devImage('android-icon-foreground'),
        backgroundImage: devImage('android-icon-background'),
        monochromeImage: devImage('android-icon-monochrome'),
      },
    },
    plugins: plugins.map((plugin) =>
      plugin[0] === 'expo-splash-screen' ? [plugin[0], { ...plugin[1], image: devImage('splash-icon') }] : plugin
    ),
  };
};
