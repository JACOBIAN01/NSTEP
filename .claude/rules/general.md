
# General Engineering Rules

## Top Priority Rule
All The work must commit using small meaningfull commits . there must not be huge work in single commit. 

## Purpose

These rules define the general engineering standards for ADCMS.

Follow these rules for all frontend, backend, database, integration, and configuration work.

---

## 1. Understand Before Changing

Before modifying code:

1. Inspect the relevant files.
2. Understand the existing implementation.
3. Identify existing patterns and conventions.
4. Check related components, services, routes, and utilities.
5. Read the applicable project documentation and rules.
6. Make the smallest appropriate change.

Do not modify code based only on assumptions.

---

## 2. Prefer Existing Solutions

Before creating something new:

- Search the existing codebase.
- Check whether similar functionality already exists.
- Reuse existing utilities, components, services, hooks, middleware, and patterns when appropriate.

Do not create duplicate implementations of existing functionality.

---

## 3. Keep Code Simple

Prefer:

- Simple control flow
- Small focused functions
- Clear naming
- Explicit behavior
- Minimal abstraction
- Reusable code where reuse is meaningful

Avoid:

- Premature abstraction
- Over-engineering
- Deeply nested logic
- Unnecessary design patterns
- Clever code that is difficult to understand

Code should be understandable to a developer who did not write it.

---

## 4. Single Responsibility

Each module should have a clear responsibility.

Avoid placing unrelated responsibilities inside:

- Components
- Services
- Controllers
- Routes
- Utilities
- Database modules

When a file becomes difficult to understand, consider whether responsibilities should be separated.

Do not split files merely to reduce line count.

---

## 5. Naming

Use descriptive names.

Prefer:

```text
getProjectById()
validateRepositoryUrl()
syncProjectCommits()
ProjectDashboard
CommitTimeline
````

Avoid vague names such as:

```text
doStuff()
handleData()
process()
helper()
temp()
data()
```

Names should communicate intent.

---

## 6. Error Handling

Handle errors at the appropriate boundary.

Errors should:

* Be predictable
* Be meaningful
* Provide useful context
* Not expose sensitive information
* Not silently fail

Do not use empty catch blocks.

Do not expose raw stack traces, credentials, database errors, or internal implementation details to users.

---

## 7. Validation

Validate data at system boundaries.

Important boundaries include:

* API requests
* User input
* External API responses
* Repository URLs
* Database operations
* Configuration values

Do not assume frontend validation is sufficient.

Backend validation is authoritative for business-critical data.

---

## 8. Security by Default

Treat all external input as untrusted.

Always consider:

* Authentication
* Authorization
* Input validation
* Resource ownership
* Credential protection
* Sensitive data exposure

Never hardcode secrets.

Never commit credentials.

Never expose private configuration to the frontend.

---

## 9. Dependencies

Before adding a dependency:

1. Check whether the project already provides the required functionality.
2. Check whether an existing dependency can solve the problem.
3. Consider whether the dependency is necessary.
4. Prefer established and lightweight dependencies when a dependency is justified.

Do not add dependencies for trivial functionality.

---

## 10. Configuration

Keep environment-specific configuration outside source code.

Use environment variables for sensitive or environment-specific values.

Provide safe examples through:

```text
.env.example
```

Never place real credentials in:

* Source code
* Documentation
* Example files
* Git commits

---

## 11. Comments

Prefer readable code over excessive comments.

Add comments when they explain:

* Why something exists
* Why a non-obvious decision was made
* Important constraints
* Complex business logic

Do not add comments that simply restate the code.

Bad:

```text
// Increment count
count++;
```

Good:

```text
// Captured commits are immutable because they represent official evaluation evidence.
```

---

## 12. Refactoring

Do not perform unrelated refactoring while implementing a feature.

If refactoring is necessary:

* Keep the scope focused.
* Preserve existing behavior.
* Verify affected functionality.
* Explain significant architectural changes.

Avoid rewriting working code simply because another implementation is preferred.

---

## 13. API and Data Changes

When changing an API, database model, or shared data structure:

Check all affected consumers before modifying it.

Consider:

* Frontend usage
* Backend usage
* Database operations
* External integrations
* Validation
* Error handling
* Documentation
* Tests

Do not make breaking changes casually.

---

## 14. Documentation

Documentation should describe actual behavior.

Do not document functionality that does not exist.

When a meaningful implementation change changes documented behavior, update the relevant documentation.

Keep documentation concise and useful.

---

## 15. Testing and Verification

After meaningful changes:

1. Run relevant tests.
2. Run relevant type checks or lint checks if configured.
3. Verify the changed behavior.
4. Check for regressions.
5. Fix discovered issues.

Do not assume code works because it compiles.

---

## 16. Scope Control

Stay focused on the requested task.

Do not:

* Add unrelated features
* Redesign unrelated screens
* Rewrite unrelated modules
* Add unnecessary infrastructure
* Introduce speculative functionality

If additional problems are discovered, mention them separately unless they are necessary to complete the requested task.

---

## 17. Product Alignment

All implementation decisions must remain aligned with:

```text
docs/product-requirements.md
```

The product requirements define what the system should do.

Engineering rules define how the system should be implemented.

Do not introduce functionality that conflicts with documented product behavior.

---

## 18. Completion Standard

A task is not complete merely because code was written.

Before considering the task complete, verify:

* Requested functionality works.
* Existing functionality still works.
* Errors are handled appropriately.
* Security requirements remain satisfied.
* No unnecessary dependencies were added.
* No unrelated changes were introduced.
* Relevant documentation remains accurate.

---

## 19. Decision Principle

When multiple technically valid solutions exist:

Prefer the solution that is:

1. Correct
2. Simple
3. Consistent with the existing codebase
4. Secure
5. Maintainable
6. Easy for another developer to understand

Do not choose complexity merely because it appears more sophisticated.
