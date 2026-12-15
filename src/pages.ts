import { lazyPage } from './lazyPage'

// Pages that are not part of the first screen. The landing page (Login) and the
// returning user's Home (Dashboard) stay in the main bundle so neither waits on
// a second request.
export const Onboarding = lazyPage(() => import('./pages/Onboarding'))
export const CheckIn = lazyPage(() => import('./pages/CheckIn'))
export const Progress = lazyPage(() => import('./pages/Progress'))
export const GuidePage = lazyPage(() => import('./pages/Guide'))
export const Journal = lazyPage(() => import('./pages/Journal'))
export const ProfilePage = lazyPage(() => import('./pages/Profile'))
export const PrivacyPolicy = lazyPage(() => import('./pages/PrivacyPolicy'))
export const Terms = lazyPage(() => import('./pages/Terms'))

/** The tabs a returning user can open from Home. */
export const TAB_PAGES = [CheckIn, Progress, GuidePage, Journal, ProfilePage]
