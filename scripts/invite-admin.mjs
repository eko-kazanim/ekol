// Creates a SYSTEM_ADMIN invitation and prints its link. Run on the server by the operator:
//   pnpm admin:invite <email> "<Full Name>"
// The admin then sets their own password through the normal invitation page, so no password
// passes through the terminal. Kept in plain JS with raw SQL so it runs with bare Node.
import { createHash, randomBytes } from "node:crypto";
import pg from "pg";

const [email, name] = process.argv.slice(2);
if (!email || !name) {
  console.error('Usage: pnpm admin:invite <email> "<Full Name>"');
  process.exit(1);
}

const TTL_MS = 72 * 60 * 60 * 1000; // keep in sync with INVITATION_TTL_MS
const token = randomBytes(32).toString("base64url");
const tokenHash = createHash("sha256").update(token).digest("hex");
const normalized = email.trim().toLowerCase();

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query("begin");
  const existing = await client.query('select 1 from "user" where email = $1', [normalized]);
  if (existing.rowCount) throw new Error(`A user with ${normalized} already exists.`);
  await client.query(
    "update invitation set status = 'REVOKED' where email = $1 and status = 'PENDING'",
    [normalized],
  );
  const { rows } = await client.query(
    `insert into invitation (email, name, role, token_hash, expires_at)
     values ($1, $2, 'SYSTEM_ADMIN', $3, $4) returning id`,
    [normalized, name.trim(), tokenHash, new Date(Date.now() + TTL_MS)],
  );
  await client.query(
    `insert into audit_log (action, entity_type, entity_id, after, reason)
     values ('invitation.create', 'invitation', $1, $2, 'scripts/invite-admin.mjs')`,
    [rows[0].id, { email: normalized, role: "SYSTEM_ADMIN" }],
  );
  await client.query("commit");
  console.log(`Invitation link (valid 72 hours, single use):\n${process.env.BETTER_AUTH_URL}/invite/${token}`);
} catch (error) {
  await client.query("rollback");
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
