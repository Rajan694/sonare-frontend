/**
 * @format
 */

import './src/youtube/polyfills';
import './src/lib/intlPolyfills';
import { togglePseudoLocale } from './src/i18n';
import { AppRegistry, DevSettings, LogBox } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import { installErrorReporting } from './src/lib/errorReporting';
import { initInstallId } from './src/data/installId';

// Library noise, not app code: NativeWind's interop touches the deprecated SafeAreaView and
// ImageBackground exports, and Moti passes deps to Reanimated hooks. The LogBox toast they
// raise sits on top of the tab bar in dev. The deep import is errorReporting's, on purpose
// (React Native exports no other way to its dev rejection warning); it warns as soon as
// installErrorReporting runs, so this list goes first.
LogBox.ignoreLogs([
  'SafeAreaView has been deprecated',
  'ImageBackground is deprecated',
  '[Reanimated] Dependencies should only be used on the web',
  "Deep imports from the 'react-native' package are deprecated ('react-native/Libraries/promiseRejectionTrackingOptions')",
]);

// Before anything else runs, so errors during startup are reported too.
installErrorReporting();
// Read the anonymous install id from storage as early as possible.
initInstallId();

// Dev builds: the dev menu turns the pseudo-locale on and off, to find text that skipped i18n.
if (__DEV__) DevSettings.addMenuItem('Pseudo-locale on/off', togglePseudoLocale);

AppRegistry.registerComponent(appName, () => App);
