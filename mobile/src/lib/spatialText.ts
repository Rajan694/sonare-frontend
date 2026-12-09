import i18n from '../i18n';
import { directionLabel, distanceLabel, type SpatialPresetGroup, type SpatialPresetId } from '../../../shared/spatial';

/** Shared spatial data stays English; these turn it into the reader's language. */
export const presetText = (id: SpatialPresetId): { label: string; description: string } => {
  switch (id) {
    case 'concert':
      return {
        label: i18n.t('player:equalizer.spatialPreset.concert.label'),
        description: i18n.t('player:equalizer.spatialPreset.concert.description'),
      };
    case 'cafe':
      return {
        label: i18n.t('player:equalizer.spatialPreset.cafe.label'),
        description: i18n.t('player:equalizer.spatialPreset.cafe.description'),
      };
    case 'hall':
      return {
        label: i18n.t('player:equalizer.spatialPreset.hall.label'),
        description: i18n.t('player:equalizer.spatialPreset.hall.description'),
      };
    case 'myRoom':
      return {
        label: i18n.t('player:equalizer.spatialPreset.myRoom.label'),
        description: i18n.t('player:equalizer.spatialPreset.myRoom.description'),
      };
    case 'livingRoom':
      return {
        label: i18n.t('player:equalizer.spatialPreset.livingRoom.label'),
        description: i18n.t('player:equalizer.spatialPreset.livingRoom.description'),
      };
    case 'bgmCafe':
      return {
        label: i18n.t('player:equalizer.spatialPreset.bgmCafe.label'),
        description: i18n.t('player:equalizer.spatialPreset.bgmCafe.description'),
      };
  }
};

export const presetGroupText = (id: SpatialPresetGroup['id']): { label: string; hint?: string } => {
  switch (id) {
    case 'stage':
      return { label: i18n.t('player:equalizer.spatialPreset.stage') };
    case 'background':
      return {
        label: i18n.t('player:equalizer.spatialPreset.backgroundMusic'),
        hint: i18n.t('player:equalizer.spatialPreset.backgroundHint'),
      };
  }
};

export const directionText = (azimuthRad: number): string => {
  switch (directionLabel(azimuthRad)) {
    case 'Front-right':
      return i18n.t('player:equalizer.spatial.direction.frontright');
    case 'Right':
      return i18n.t('player:equalizer.spatial.direction.right');
    case 'Back-right':
      return i18n.t('player:equalizer.spatial.direction.backright');
    case 'Back':
      return i18n.t('player:equalizer.spatial.direction.back');
    case 'Back-left':
      return i18n.t('player:equalizer.spatial.direction.backleft');
    case 'Left':
      return i18n.t('player:equalizer.spatial.direction.left');
    case 'Front-left':
      return i18n.t('player:equalizer.spatial.direction.frontleft');
    default:
      return i18n.t('player:equalizer.spatial.direction.front');
  }
};

export const distanceText = (distance: number): string => {
  switch (distanceLabel(distance)) {
    case 'Close':
      return i18n.t('player:equalizer.spatial.distanceLabels.close');
    case 'Near':
      return i18n.t('player:equalizer.spatial.distanceLabels.near');
    case 'Mid':
      return i18n.t('player:equalizer.spatial.distanceLabels.mid');
    case 'Far':
      return i18n.t('player:equalizer.spatial.distanceLabels.far');
  }
};
