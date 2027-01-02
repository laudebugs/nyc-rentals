/** Everything about accounts is optional, so the site runs without them until the owner adds each part. */
export interface AccountsEnv {
  ACCOUNTS_DB?: D1Database;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Signs the session cookies. */
  BETTER_AUTH_SECRET?: string;
  EMAIL?: SendEmail;
  /** The address that the alerts come from. Emails are off without it. */
  ALERTS_EMAIL_FROM?: string;
}

export interface SignInKeys {
  db: D1Database;
  googleClientId: string;
  googleClientSecret: string;
  secret: string;
}

/** Null while accounts are closed. */
export function readSignInKeys(env: AccountsEnv): SignInKeys | null {
  const { ACCOUNTS_DB, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, BETTER_AUTH_SECRET } = env;
  if (!ACCOUNTS_DB || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !BETTER_AUTH_SECRET) return null;
  return {
    db: ACCOUNTS_DB,
    googleClientId: GOOGLE_CLIENT_ID,
    googleClientSecret: GOOGLE_CLIENT_SECRET,
    secret: BETTER_AUTH_SECRET,
  };
}

export interface Mailer {
  send: SendEmail;
  from: string;
}

export function readMailer({ EMAIL, ALERTS_EMAIL_FROM }: AccountsEnv): Mailer | null {
  return EMAIL && ALERTS_EMAIL_FROM ? { send: EMAIL, from: ALERTS_EMAIL_FROM } : null;
}
