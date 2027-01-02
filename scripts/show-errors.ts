import { errorLogFile, groupFaults, readErrorLog } from '../server/error-log.ts';

const groups = groupFaults(readErrorLog(errorLogFile(Number(process.env.LERNPILOT_API_PORT ?? '8787'))));
const kinds: Record<string, string> = { request: 'Server', process: 'Server abgestürzt', render: 'Seite abgestürzt', script: 'Fehler auf der Seite', promise: 'Fehler auf der Seite' };
process.stdout.write(groups.length
  ? groups.map(group => `${group.count}x ${kinds[group.kind]}: ${group.name} bei ${group.area}, zuletzt ${new Date(group.last).toLocaleString('de-DE')}\n${group.places.map(place => `     ${place}\n`).join('')}`).join('')
  : 'Keine Fehler in den letzten 14 Tagen.\n');
