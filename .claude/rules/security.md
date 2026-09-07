## `.claude/rules/security.md`

````markdown
# Security Engineering Rules

## Purpose

These rules define security standards for ADCMS.

Security must be enforced by the backend and should follow a defense-in-depth approach.

---

## 1. Security Principles

Prioritize:

1. Authentication
2. Authorization
3. Input validation
4. Data protection
5. Secure configuration
6. Least privilege
7. Safe error handling
8. Auditability of sensitive operations

Never rely on frontend restrictions as a security boundary.

---

## 2. Authentication

Authentication must be handled by the backend.

For every protected request:

1. Identify the authenticated user.
2. Validate the authentication mechanism.
3. Establish the user's identity.
4. Pass the authenticated identity to authorization logic.

Do not trust user identity information supplied directly by the client.

---

## 3. Authorization

Authorization must be enforced server-side.

Before accessing or modifying protected resources, verify that the authenticated user has permission to perform the operation.

Examples:

```text
Student
  ↓
Request another student's project
  ↓
Backend authorization check
  ↓
Reject
````

Never rely on:

* Hidden UI controls
* Disabled buttons
* Client-side route protection
* Client-provided role values

---

## 4. Role-Based Access

Supported roles are:

```text
Student
Teacher
Administrator
```

Permissions must be explicitly enforced.

Students must not access administrative or teacher-only functionality.

Users must not be able to elevate their own role through request manipulation.

---

## 5. Resource Ownership

For student-owned resources, verify ownership before returning or modifying data.

Examples include:

* Projects
* Repository submissions
* Project settings
* Project-specific operations

Never trust a client-provided `studentId` or ownership field without verifying it against the authenticated user.

---

## 6. Input Validation

Treat all client input as untrusted.

Validate:

* Request bodies
* Query parameters
* Route parameters
* IDs
* URLs
* Project types
* Status values
* External integration parameters

Reject malformed or unexpected input.

Validation must happen on the backend even when frontend validation exists.

---

## 7. Injection Prevention

Use safe database and API query mechanisms.

Do not construct queries by blindly concatenating user input.

Avoid unsafe dynamic execution of user-provided content.

Never execute arbitrary code received from users.

---

## 8. Secrets

Never hardcode secrets.

Sensitive configuration must use environment variables or secure secret storage.

Examples:

```text
MONGODB_URI
GITHUB_TOKEN
GOOGLE credentials
authentication secrets
```

Never commit real credentials to Git.

Never place secrets in:

* Frontend code
* API responses
* Logs
* Screenshots
* Documentation
* `.env.example`

Use placeholder values in example configuration files.

---

## 9. Frontend Security

Never place privileged credentials in frontend code.

The frontend must never directly receive:

* Database credentials
* GitHub private tokens
* Google service credentials
* Backend signing secrets
* Other privileged credentials

Assume everything shipped to the browser is publicly accessible.

---

## 10. API Security

Protected API endpoints must enforce appropriate authentication and authorization.

Validate:

* HTTP method
* Request parameters
* Request body
* User permissions
* Resource ownership

Do not expose internal endpoints unnecessarily.

Return appropriate HTTP status codes.

---

## 11. Error Handling

Never expose sensitive internal details to clients.

Do not return:

* Stack traces
* Database connection details
* Environment variables
* Authentication internals
* API tokens
* Internal service configuration

Prefer safe messages such as:

```text
Unable to process the request.
```

Detailed diagnostic information should remain in secure server logs.

---

## 12. Logging

Logs must never contain secrets.

Never log:

* Passwords
* Access tokens
* API keys
* Authentication secrets
* Private credentials

Logs may contain useful operational information such as:

```text
Authentication failure
Authorization failure
Repository synchronization failure
Unexpected server error
```

Avoid logging unnecessary personal or sensitive information.

---

## 13. GitHub Security

GitHub credentials must remain on the backend.

Students must not be able to:

* Access the application's GitHub credentials.
* Trigger unauthorized repository operations.
* Modify captured commit history.
* Create fake timeline records.

Validate repository ownership/access where required by the product.

---

## 14. Google Sheets Security

Google Sheets credentials must remain on the backend.

The frontend must never directly access protected Google Sheets resources.

Students must not be able to:

* Modify viva marks through the application.
* Modify problem statement source data through unauthorized APIs.
* Access Google service credentials.

---

## 15. Historical Data Integrity

Captured commits are official evaluation evidence.

Treat them as immutable.

Students must never be allowed to:

```text
Edit commit
Delete commit
Change commit date
Change commit message
Change commit author
Create fake timeline entry
```

The backend must enforce this regardless of frontend behavior.

---

## 16. Database Security

Database access must remain server-side.

Never expose database connection strings or credentials.

Use appropriate database authorization and least-privilege access where supported.

Validate database inputs before executing queries.

---

## 17. Sensitive Data

Collect and store only information required by the product.

Do not unnecessarily store:

* Credentials
* Tokens
* Sensitive personal information
* Private external API data

When sensitive data must be stored, protect it appropriately.

---

## 18. Environment Configuration

Use environment-specific configuration.

Required secrets should be documented through placeholders:

```text
.env.example
```

Example:

```text
MONGODB_URI=
GITHUB_TOKEN=
GOOGLE_CREDENTIALS=
```

Never place actual values in the repository.

---

## 19. Dependency Security

Before adding a dependency:

1. Confirm it is necessary.
2. Prefer established packages.
3. Avoid abandoned or suspicious packages.
4. Check whether existing dependencies already solve the problem.

Do not add security-sensitive libraries without understanding their role.

---

## 20. Rate Limiting

Login is the one endpoint where volume is itself an attack. Both `POST /api/auth/login` and `POST /api/admin/auth/login` are throttled, and they are **separate paths** — covering only one leaves the other as the soft target.

The reason is doubled here. Passwords for every account sit in plaintext in a spreadsheet, so guessing is worth attempting; and every attempt reads that sheet live, so an unthrottled run exhausts the Google Sheets quota and denies login to everyone. The throttle is checked *before* the credential read, so a locked account costs no quota at all.

Three constraints are not negotiable:

* **Key on the account, never the IP.** The whole cohort shares a campus egress IP, so IP-based locking would lock everyone out on exam day. `trust proxy` is also unset, so `req.ip` is the proxy's address rather than the client's.
* **Persist the counter.** The API is one serverless function scaled to many instances with no shared memory (see [ADR 0002](../../docs/architecture-decision-record/0002-stateless-jwt-cookie-auth.md)), so an in-memory counter is bypassed by reaching a parallel instance and reset on every recycle. `login_attempts` follows `sync_failures`, using a TTL index so records clear themselves rather than needing a job.
* **Reveal nothing.** The counter is keyed on the *submitted* username whether or not the account exists, and a locked real account and a locked invented one must respond identically. A throttle that answers faster for unknown usernames is a username oracle.

Locking is not a substitute for authorization, validation or the other rules here — it only makes guessing expensive.

---

## 21. Authentication and Authorization Testing

Security-sensitive functionality should be tested for:

* Unauthenticated access
* Unauthorized role access
* Cross-user resource access
* Invalid IDs
* Manipulated request bodies
* Invalid tokens
* Expired authentication
* Privilege escalation attempts

Test the backend security boundary, not only the UI.

---

## 22. Security Changes

When modifying authentication, authorization, credentials, or sensitive data handling:

1. Inspect all affected code paths.
2. Identify possible privilege escalation.
3. Check existing access controls.
4. Test authorized and unauthorized cases.
5. Avoid weakening existing protections.

Security-related changes should be treated as high-impact changes.

---

## 23. Least Privilege

Users and services should have only the permissions they need.

Examples:

* Students receive student capabilities.
* Teachers receive evaluation capabilities.
* Administrators receive administrative capabilities.
* Integration credentials receive only required external permissions.

Do not grant broad permissions for convenience.

---

## 23. Security Completion Checklist

Before completing security-sensitive work, verify:

* Authentication is enforced where required.
* Authorization is enforced server-side.
* Resource ownership is verified.
* User input is validated.
* Secrets are protected.
* No credentials are exposed to the frontend.
* Errors do not leak internal information.
* Logs do not contain secrets.
* External integrations are protected.
* Historical commits remain immutable.
* Privilege escalation is prevented.
* Relevant security tests/checks pass.

```
```
