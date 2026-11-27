import { createAuthClient } from "better-auth/react";

// Sign-in goes through the HTTP endpoint (not a server action) so Better Auth's rate limit applies;
// rate limiting is skipped for server-side auth.api calls.
export const authClient = createAuthClient();
