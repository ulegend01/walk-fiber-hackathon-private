# Website hosting

The approved static site lives in backend/public/site. The Cloudflare Pages worker in this directory forwards only explicitly allowed shared-product routes to the HTTPS API. It redirects Android downloads to the public Google Drive release. Fiber RPC and administrative routes are never proxied.

## Local verification

Use Node.js 22 or newer from the repository root.

~~~sh
node hosting/cloudflare-pages/build.mjs
node hosting/cloudflare-pages/test.mjs
node hosting/cloudflare-pages/preview.mjs
~~~

The build creates an allowlisted dist directory. The test exercises asset equality, routing, private-path rejection, request limits and simulated API downtime. Preview is local only.

## Deployment and rollback

In the Cloudflare Pages project, use the repository root with build command “node hosting/cloudflare-pages/build.mjs” and output directory “hosting/cloudflare-pages/dist”. Review the worker API origin and download URL before any authorized deployment. The existing public site is https://walk-fitness.pages.dev/.

Check the deployed site with “node hosting/cloudflare-pages/verify-live.mjs” after building locally. The live check performs read-only requests. To roll back, select a previously verified deployment in the Pages dashboard. Keep the Android API endpoint unchanged unless a separately validated migration is approved.