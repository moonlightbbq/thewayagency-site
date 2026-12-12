'use strict';
/**
 * Build environment (lead-measurement 3.3.2, CONV-11).
 *
 * A Cloudflare Pages preview build must never feed the live analytics or
 * session recordings:
 *   - it loads GTM only through the "Preview builds" GTM environment (the
 *     query string GTM_ENV_QS, set as a Pages Preview variable), and loads no
 *     GTM at all when that is unset or malformed;
 *   - it loads no Microsoft Clarity;
 *   - it sets window.TWA_ENV = "preview", which makes every form and chat post
 *     carry test_mode:true (SAGE also forces test mode for preview origins).
 * A production build is unchanged except for the page-context script.
 *
 * Pure: reads only the env object it is given. Dependency-free.
 */

// Same test as scripts/generate-blog.js PREVIEW_BRANCH (a Pages build on a
// branch other than main), plus an explicit TWA_BUILD_ENV=preview for a local
// preview build.
function isPreview(env) {
  return env.TWA_BUILD_ENV === 'preview'
    || (env.CF_PAGES === '1' && !!env.CF_PAGES_BRANCH && env.CF_PAGES_BRANCH !== 'main');
}

// GTM's "Get Environment Snippet" appends &gtm_auth=...&gtm_preview=env-N and,
// optionally, &gtm_cookies_win=x. Only that exact shape is accepted: the value
// lands inside an inline script and an iframe URL.
const GTM_ENV_QS = /^(&gtm_(auth|preview|cookies_win)=[A-Za-z0-9_-]+){2,3}$/;
// The GA4 stream's cookie suffix: _ga_<MEASUREMENT-ID without "G-">.
const GA4_SUFFIX = /^[A-Z0-9]{4,20}$/;

/**
 * @param {object} [env] process.env
 * @returns {{preview: boolean, gtmEnvQs: string, ga4CookieSuffix: string}}
 */
function buildEnv(env = process.env) {
  const preview = isPreview(env);
  const qs = String(env.GTM_ENV_QS || '');
  return {
    preview,
    gtmEnvQs: preview && GTM_ENV_QS.test(qs) ? qs : '',
    ga4CookieSuffix: GA4_SUFFIX.test(String(env.GA4_COOKIE_SUFFIX || '')) ? env.GA4_COOKIE_SUFFIX : '',
  };
}

module.exports = { buildEnv, isPreview, GTM_ENV_QS, GA4_SUFFIX };
