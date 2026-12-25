import { readFileSync, writeFileSync } from 'node:fs';

const env = process.env;
const config = JSON.parse(readFileSync(new URL('../wrangler.example.jsonc', import.meta.url), 'utf8'));
const origin = URL.parse(env.PUBLIC_ORIGIN ?? '');
const issuer = env.ACCESS_ISSUER ?? '';
const audience = env.ACCESS_AUD ?? '';
const databaseId = env.D1_DATABASE_ID ?? '';
const passwordAuth = env.GAGCARD_ADMIN_AUTH === 'password';

if (!origin || origin.protocol !== 'https:' || origin.origin !== env.PUBLIC_ORIGIN || origin.port) {
  throw new Error('Set PUBLIC_ORIGIN to the permanent HTTPS origin without a path.');
}
if (!passwordAuth && !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer)) {
  throw new Error('Set ACCESS_ISSUER to the Cloudflare Access team origin.');
}
if (!passwordAuth && !/^[a-f0-9]{64}$/i.test(audience)) {
  throw new Error('Set ACCESS_AUD to the Access application audience.');
}
if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(databaseId)
  || databaseId === config.d1_databases[0].database_id) {
  throw new Error('Set D1_DATABASE_ID to the Gagcard D1 database ID.');
}

config.routes[0].pattern = origin.hostname;
config.vars = { PUBLIC_ORIGIN: origin.origin };
if (!passwordAuth) {
  config.vars.ACCESS_ISSUER = issuer;
  config.vars.ACCESS_AUD = audience;
}
config.d1_databases[0].database_id = databaseId;
writeFileSync(new URL('../wrangler.build.jsonc', import.meta.url), JSON.stringify(config, null, 2) + '\n');
