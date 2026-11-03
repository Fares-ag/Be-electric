/** Legal pages live on the main Be Electric site (no duplicate legal routes in Super Admin). */
export const LEGAL_SITE_ORIGIN = 'https://www.be-maintain.com';

export const LEGAL_URLS = {
  privacy: `${LEGAL_SITE_ORIGIN}/privacy`,
  terms: `${LEGAL_SITE_ORIGIN}/terms`,
  support: `${LEGAL_SITE_ORIGIN}/support`,
  accountDeletion: `${LEGAL_SITE_ORIGIN}/account-deletion`,
} as const;

export const LEGAL_SUPPORT_EMAIL = 'support@be-maintain.com';
