import { createFeedbackStore, feedbackFolder } from '../server/feedback-store.ts';

const store = createFeedbackStore(feedbackFolder(Number(process.env.LERNPILOT_API_PORT ?? '8787')));
const [command, id] = process.argv.slice(2);
// Somebody else wrote the text: no control characters may reach the terminal.
const plain = (text: string) => text.replace(/[\p{Cc}\p{Cf}]+/gu, ' ');
if (command === 'delete' && id) {
  const done = store.remove(id);
  process.stdout.write(done ? 'Gelöscht.\n' : 'Diese Nachricht gibt es nicht.\n');
  process.exitCode = done ? 0 : 1;
} else if (command) {
  process.stderr.write('Möglich sind: ohne Zusatz anzeigen, oder delete ID\n');
  process.exitCode = 1;
} else {
  store.prune();
  const messages = store.list();
  process.stdout.write(messages.length ? messages.map(message =>
    `${message.id}  ${message.kind === 'problem' ? 'Problem' : 'Idee'} auf „${message.page}“, ${new Date(message.at).toLocaleString('de-DE')}\n  ${plain(message.text)}\n${message.image ? `  Bild: ${message.image}\n` : ''}`).join('\n')
    : 'Keine Nachrichten.\n');
}
