# Security policy

Please report vulnerabilities privately through GitHub's "Report a vulnerability" button on this repository's Security tab, not in public issues.

## Secrets

- The API key lives only in a local `.env` file (git-ignored) and in the repository's encrypted Actions secret `API_FOOTBALL_KEY`.
- If the key is ever exposed: regenerate it in the API-Football dashboard, update the Actions secret, and update local `.env`. No code changes are needed.
