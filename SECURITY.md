# Security Policy

## Reporting

Please report security issues privately to the repository owner instead of opening a public issue with exploit details or secrets.

## Secrets

Never commit `.env` files, API keys, access tokens, database passwords, private keys, production logs, or private policy data. Use local environment files or a deployment secret manager.

If a credential is accidentally committed:

1. Revoke or rotate the credential immediately.
2. Remove it from the current tree.
3. Rewrite repository history before making the affected repository public.
4. Re-scan the repository before pushing again.
