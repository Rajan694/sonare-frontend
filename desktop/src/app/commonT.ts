import i18n from '../i18n';

// App's toasts come from effects and callbacks that live as long as the app: a fixed `t` with no
// language looks the language up at each call, so they follow a language change.
export const t = i18n.getFixedT(null, 'common');
