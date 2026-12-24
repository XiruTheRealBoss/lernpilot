import { fixtureAdmin, localDatabaseConfig } from '../tests/database/local-fixtures.ts';
import { fictionalOptions, fictionalReport } from '../tests/fixtures/lyceum-report.ts';
import { translateLyceumReport } from '../server/grading/lyceum-format.ts';

// Stores an invented report card for one local test account, as a real connection would deliver it later.
// Usage: npm run portal:fixture -- <account>@example.test [1|2]   (2 = the corrected second reading)
const [email, reading = '1'] = process.argv.slice(2);
if (!email?.endsWith('@example.test') || !['1', '2'].includes(reading)) {
  throw new Error('Give one local @example.test account and the reading 1 or 2.');
}
const admin = fixtureAdmin(localDatabaseConfig());
let owner: string | undefined;
for (let page = 1; page <= 100 && !owner; page++) {
  const result = await admin.auth.admin.listUsers({ page, perPage: 100 });
  if (result.error) throw new Error('Local account lookup failed.');
  owner = result.data.users.find(user => user.email === email)?.id;
  if (result.data.users.length < 100) break;
}
if (!owner) throw new Error('This local test account does not exist.');
const { batch, notices } = translateLyceumReport(fictionalReport(reading === '2'), fictionalOptions(Number(reading)));
const { data, error } = await admin.rpc('deliver_portal_batch', { p_owner: owner, p_batch: batch, p_notices: notices });
if (error) throw new Error('The fictional reading could not be stored.');
console.info(data ? `Fictional reading ${reading} stored: ${batch.grades.length} grades.` : 'This or a newer reading is already stored.');
