# Security Policy

## Supported Versions

| Version | Supported |
| --- | --- |
| `1.1.x` | Yes |
| `1.0.x` | Upgrade to `1.1.x` |

## Security Design

- Pure Vanilla ES Modules (zero third-party runtime npm dependencies).
- Strict URL validation (`normalizeUrl` permits only `http:` and `https:` protocols — rejects `javascript:` and `data:` schemes).
- HTML output escaping (`esc()`) on all user-entered task titles, tags, and links.
- Least-privilege Manifest V3 permissions (`storage`, `alarms`, `notifications`, `tabs` — no host permissions `<all_urls>`, no remote code execution).
- Every release package includes a SHA-256 checksum (`taskpulse-extension.zip.sha256`).

## Reporting a Vulnerability

Please open a private security advisory on GitHub or report via the repository's **Issues** tab (without posting sensitive data).
