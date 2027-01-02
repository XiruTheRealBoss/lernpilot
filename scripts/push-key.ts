import { newPushKey } from '../server/reminders.ts';

// One line for .env.local: node scripts/push-key.ts >> .env.local
process.stdout.write(`LERNPILOT_PUSH_KEY=${newPushKey()}\n`);
