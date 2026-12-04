// Portfolio Studio + API are served by the Render origin; the public portfolio
// stays on Vercel's static output. Preview deployments connect to a separate
// preview/test API and never to production.
const isPreview = process.env.VERCEL_ENV === 'preview';
const origin = isPreview
  ? process.env.PREVIEW_API_ORIGIN
  : process.env.RENDER_API_ORIGIN;

// Validate origin format based on deployment environment.
// Production: only Render service URLs. Preview: any HTTPS origin (test API).
if (origin) {
  const allowedPattern = isPreview
    ? /^https:\/\//
    : /^https:\/\/[a-z0-9-]+\.onrender\.com$/;
  if (!allowedPattern.test(origin)) {
    throw new Error(
      `Invalid API origin for ${process.env.VERCEL_ENV || 'development'}: ${origin}`
    );
  }
}

const proxy = (src) => ({
  src,
  dest: `${origin}${src.replace('(.*)', '$1')}`,
  // Vercel substitutes the deployment secret server-side and replaces any client value.
  transforms: [
    {
      type: 'request.headers',
      op: 'set',
      target: { key: 'x-origin-secret' },
      args: '$ORIGIN_SECRET',
      env: ['ORIGIN_SECRET'],
    },
  ],
});

// Every project URL renders the same shell; it fetches the published project by slug.
// The negative lookahead leaves the shell file itself untouched.
const projectShell = {
  src: '/work/((?!_project(?:/|$))[^/]+)/?',
  dest: '/work/_project/index.html',
};

const routes = [projectShell];
if (origin) routes.push(proxy('/api/(.*)'), proxy('/admin'), proxy('/admin/(.*)'));

export const config = {
  framework: null,
  outputDirectory: 'dist',
  routes,
};
