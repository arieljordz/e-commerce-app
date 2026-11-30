// Creates the first (or another) admin account.
//
//   npm run admin:create -w server -- --email owner@example.com --name "Store Owner"
//   npm run admin:create -w server -- --email someone@example.com --promote
//
// The password is asked for interactively (input hidden). For non-interactive use,
// set ADMIN_PASSWORD in the environment for that one command.
import { parseArgs } from 'node:util';
import readline from 'node:readline';
import { z } from 'zod';
import { loadEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { connectDatabase, disconnectDatabase } from '../src/database/connect.js';
import { createAuditLogService } from '../src/modules/audit-logs/auditLogs.service.js';
import { createUsersService } from '../src/modules/users/users.service.js';
import { emailSchema, nameSchema, passwordSchema } from '../src/modules/auth/auth.schemas.js';

function promptHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    let muted = false;
    // Echo the question, but not the characters typed afterwards.
    rl._writeToOutput = (text) => {
      if (!muted) process.stdout.write(text);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}

async function readPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  if (!process.stdin.isTTY) {
    throw new Error('No terminal for a password prompt. Set ADMIN_PASSWORD for this command.');
  }
  const first = await promptHidden('Admin password (min 8 characters): ');
  const second = await promptHidden('Repeat password: ');
  if (first !== second) throw new Error('Passwords do not match.');
  return first;
}

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      name: { type: 'string' },
      promote: { type: 'boolean', default: false },
    },
  });

  const email = emailSchema.parse(values.email ?? '');
  const promote = values.promote;
  let name;
  let password;
  if (!promote) {
    name = nameSchema.parse(values.name ?? '');
    const parsed = passwordSchema.safeParse(await readPassword());
    if (!parsed.success) throw new Error(parsed.error.issues[0].message);
    password = parsed.data;
  }

  const config = loadEnv();
  const logger = createLogger({ level: 'warn' });
  await connectDatabase({ uri: config.mongodbUri, isProduction: config.isProduction, logger });
  try {
    const usersService = createUsersService({
      auditLogs: createAuditLogService({ ipHashSecret: config.ipHashSecret }),
    });
    const { user, promoted } = await usersService.createAdmin(
      { name, email, password },
      { actor: { type: 'cli' }, promote },
    );
    console.log(promoted ? `Promoted ${user.email} to admin.` : `Created admin ${user.email}.`);
  } finally {
    await disconnectDatabase();
  }
}

main().catch((err) => {
  const message =
    err instanceof z.ZodError ? err.issues.map((i) => i.message).join('; ') : err.message;
  console.error(`Could not create admin: ${message}`);
  process.exit(1);
});
