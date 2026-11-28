// Turns a password into the STATS_PASSWORD_HASH that /stats checks against.
// The password itself is never stored anywhere.
//
//   npm run stats-password            asks for it (typing is hidden)
//   printf %s 'pw' | npm run stats-password --silent
//
// Put the printed line in Railway as STATS_PASSWORD_HASH. Changing it signs
// out every open session.
import crypto from 'node:crypto';
import readline from 'node:readline';

async function ask() {
  if (!process.stdin.isTTY) {
    let s = '';
    for await (const c of process.stdin) s += c;
    return s.replace(/\r?\n$/, '');
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = (s) => {
    if (s.startsWith('Password')) process.stdout.write(s);
  };
  const pw = await new Promise((resolve) => rl.question('Password: ', resolve));
  rl.close();
  process.stdout.write('\n');
  return pw;
}

const pw = await ask();
if (!pw) {
  console.error('No password given.');
  process.exit(1);
}
const salt = crypto.randomBytes(16);
const hash = crypto.scryptSync(pw.normalize('NFKC'), salt, 32);
console.log(`scrypt:${salt.toString('base64url')}:${hash.toString('base64url')}`);
