/**
 * Google Play rozeti (yalnızca web sitesinde; Android uygulamasının içinde gösterilmez).
 * Uygulama Play'de yayına girince PLAY_LIVE = true yapın: rozet "Çok yakında" bildirimi yerine mağaza sayfasını açar.
 */
import { isNativeApp } from './nativeAuth';

export const PLAY_LIVE = false;
export const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.tuvaletimnerede.app';

export const showPlayBadge = (): boolean => !isNativeApp();
