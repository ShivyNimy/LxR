export const presets = ['Very Low', 'Low', 'Medium', 'High', 'Ultra'] as const;
export const defaultPreferences = {
  quality: 'Medium' as (typeof presets)[number],
  fps: 60,
  adaptive: true,
  buttons: 100,
  leftHanded: false,
  sensitivity: 1,
  showTouch: false,
  allowMessages: true,
  allowInvites: true,
  showActivity: true,
  gameChat: true,
};
export type Preferences = typeof defaultPreferences;
