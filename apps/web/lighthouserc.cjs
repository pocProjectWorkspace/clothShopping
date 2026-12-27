/**
 * Web performance budgets (T6.7b). `pnpm --filter web perf` runs Lighthouse against a built web
 * app on :3000 backed by the API on :4000, with Lighthouse's default mobile profile: a mid-range
 * Android (4x CPU slowdown) on simulated slow 4G, which is the device the NFRs name.
 *
 * Budgets are transfer sizes per page. Scripts are the whole first-party bundle a page loads;
 * images include the product photos above the fold.
 */
const base = process.env['LHCI_BASE_URL'] || 'http://localhost:3000';

module.exports = {
  ci: {
    collect: {
      numberOfRuns: 3,
      url: [`${base}/`, `${base}/c/kurtis`, `${base}/p/mustard-embroidered-cotton-kurta-set`],
      settings: {
        // Pages render for a signed-out shopper; nothing to log in to.
        skipAudits: ['uses-http2', 'is-on-https', 'redirects-http'],
      },
    },
    assert: {
      assertions: {
        'largest-contentful-paint': [
          'error',
          { maxNumericValue: 2500, aggregationMethod: 'median' },
        ],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1, aggregationMethod: 'median' }],
        'total-blocking-time': ['warn', { maxNumericValue: 300, aggregationMethod: 'median' }],
        'resource-summary:script:size': ['error', { maxNumericValue: 350 * 1024 }],
        'resource-summary:image:size': ['error', { maxNumericValue: 500 * 1024 }],
        'resource-summary:total:size': ['error', { maxNumericValue: 1200 * 1024 }],
        'resource-summary:third-party:count': ['error', { maxNumericValue: 0 }],
      },
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci/report' },
  },
};
