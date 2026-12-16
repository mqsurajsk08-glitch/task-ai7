const fs = require('fs');
const path = require('path');

const bundledEntry = path.join(__dirname, '..', '_backend', 'dist', 'serverless.js');
const { getNestExpressApp } = fs.existsSync(bundledEntry)
  ? require('../_backend/dist/serverless')
  : require(path.join(__dirname, '..', '..', 'backend', 'dist', 'serverless'));

module.exports = async (req, res) => {
  process.env.VERCEL = process.env.VERCEL || '1';
  if (req.url && req.url.startsWith('/api/index')) {
    const u = new URL(req.url, 'http://localhost');
    const rest = u.searchParams.get('__path');
    if (rest !== null) {
      u.searchParams.delete('__path');
      const qs = u.searchParams.toString();
      req.url = `/api/v1/${rest}${qs ? `?${qs}` : ''}`;
    }
  }
  const app = await getNestExpressApp();
  return app(req, res);
};
