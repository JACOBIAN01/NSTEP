# 0004 - Single Vercel Project, One Serverless Function

Status: Accepted

## Context
The client (React/Vite SPA) and server (Express API) could deploy as two separate services — e.g. the static site on one host and the API on another. That path introduces cross-origin requests (CORS configuration, cookie `SameSite`/`secure` interactions across domains) and two deployments to keep in sync, for an app with no requirement to scale the frontend and backend independently.

## Decision
Deploy both from one Vercel project via a single root `vercel.json`:
- `server/api/index.js` wraps the Express `app` as one Vercel serverless function (`@vercel/node`), lazily connecting to MongoDB on first invocation and memoizing the connection promise across warm invocations.
- `client/` builds as a static site (`@vercel/static-build`) into `client/dist`.
- Routes: `/api/(.*)` → the function, everything else → the static build.

Locally, Vite's dev-server proxy (`server.proxy['/api'] → http://localhost:3001`) mirrors this exact routing, so the app behaves identically in dev and production — no environment-specific API base URL, no CORS handling in either environment.

## Consequences
- One deployment, one domain, no CORS code needed anywhere in the app.
- The API's cold start affects the whole app's first request after inactivity, but this is a course-scale tool (weekend booking windows, not a high-traffic consumer product), so cold-start latency is an acceptable trade-off against the operational simplicity of one project.
- The client and server are versioned and deployed together — a client build always talks to its matching API build, with no independent-rollout capability. Acceptable since this project has no multi-team or multi-release-cadence requirement.
