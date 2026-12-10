/**
 * Tab, with or without Shift. The Linux window's WebKitGTK reports Shift+Tab (ISO_Left_Tab)
 * as key "Unidentified"; its code is still "Tab".
 */
export const isTabKey = (e: { key: string; code?: string }): boolean => e.key === 'Tab' || e.code === 'Tab';
