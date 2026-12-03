const { readFileSync } = require('node:fs');

// Secrets hors du dépôt : `.env.prod` (ignoré par git), une ligne CLE=valeur.
function loadEnvFile(file) {
  const values = {};
  try {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const match = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
      if (match) values[match[1]] = match[2];
    }
  } catch {
    /* absent : le serveur refusera de démarrer sans LINK_SECRET */
  }
  return values;
}

const secrets = loadEnvFile(__dirname + '/.env.prod');

module.exports = {
  apps: [{
    name: 'matudrill',
    cwd: __dirname + '/app/server',
    script: 'dist/index.js',
    env: {
      NODE_ENV: 'production',
      HOST: '10.66.66.1',
      PORT: '3230',
      DATA_DIR: __dirname + '/data-live',
      PUBLIC_URL: 'https://matudrill.thearabicmonster.mywire.org',
      LINK_SECRET: secrets.LINK_SECRET,
    },
    max_memory_restart: '300M',
  }],
};
