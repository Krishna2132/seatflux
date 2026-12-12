import 'dotenv/config';
import readline from 'node:readline';
import { Writable } from 'node:stream';
import { closePool } from '../src/config/database';
import { loadEnv } from '../src/config/env';
import { provisionAdmin } from '../src/services/admin.service';

function promptVisible(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    let muted = false;
    const mutableStdout = new Writable({
      write(chunk, encoding, callback) {
        if (!muted) {
          process.stdout.write(chunk, encoding);
        }
        callback();
      },
    });

    const rl = readline.createInterface({
      input: process.stdin,
      output: mutableStdout,
      terminal: true,
    });

    process.stdout.write(question);
    muted = true;
    rl.question('', (answer) => {
      muted = false;
      process.stdout.write('\n');
      rl.close();
      resolve(answer);
    });
  });
}

async function resolveAdminCredentials(): Promise<{
  name: string;
  email: string;
  password: string;
}> {
  if (process.argv.length > 2) {
    throw new Error(
      'Command-line arguments are disabled for security. Supply ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD via environment variables or interactive prompts.',
    );
  }

  let name = process.env.ADMIN_NAME?.trim() ?? '';
  let email = process.env.ADMIN_EMAIL?.trim() ?? '';
  let password = process.env.ADMIN_PASSWORD ?? '';

  if ((!name || !email || !password) && !process.stdin.isTTY) {
    throw new Error(
      'Missing ADMIN_NAME, ADMIN_EMAIL, or ADMIN_PASSWORD environment variables in non-interactive mode.',
    );
  }

  if (!name) {
    name = await promptVisible('Admin name: ');
  }
  if (!email) {
    email = await promptVisible('Admin email: ');
  }
  if (!password) {
    password = await promptHidden('Admin password: ');
  }

  return { name, email, password };
}

async function main(): Promise<void> {
  const config = loadEnv();
  const credentials = await resolveAdminCredentials();

  console.log(`Provisioning SeatFlux administrator (${config.nodeEnv})...`);
  const admin = await provisionAdmin(credentials);
  console.log(`Administrator created: ${admin.email} (id: ${admin.id}, role: ${admin.role})`);
}

main()
  .catch((error: unknown) => {
    const rawMessage = error instanceof Error ? error.message : 'Unknown error';
    const safeMessage = rawMessage.replace(/postgres(ql)?:\/\/[^\s]+/gi, '[REDACTED_DATABASE_URL]');
    console.error(`Admin creation failed: ${safeMessage}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
