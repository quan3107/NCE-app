<!-- deploy/storage/cors.md describes the R2 dashboard CORS template and browser checks. -->
# Check direct browser access to the private rehearsal bucket

The [dashboard JSON](cors.json) uses a reserved example origin. After
installing the locked frontend dependencies and Playwright Chromium,
run `node --test frontend/e2e/storage-cors.mjs` from the repository root.
It checks the template, substitutes a loopback origin and exercises real
Chromium preflights and XHR against a local fixture. It cannot verify
R2, a signature, TLS or the deployed frontend.

## Approved hosted check

1. Require the approved private rehearsal target, gated frontend and
   explicit permission to change bucket CORS and use synthetic objects.
   Record the current rules privately for recovery. In the bucket's
   [CORS settings](https://developers.cloudflare.com/r2/buckets/cors/)
   substitute only the exact primary HTTPS frontend origin with no path
   or trailing slash. Use the one rule as the entire policy. No extra
   origins, wildcard headers, Pages aliases or development hosts.
   Verify the saved policy. Stop if unrelated users depend on this bucket.
2. From a clean approved browser session upload a small synthetic file
   through the app. Inspect the browser's OPTIONS to the private S3
   endpoint for the app origin, PUT and Content-Type. Require success,
   the exact origin grant, the requested method and header. Confirm a
   successful direct PUT with no application cookies or bearer header.
   Check the ETag is readable. Complete the upload through the API.
3. Request a fresh signed GET as the owner. Verify exact bytes and readable
   ETag, Content-Length and Content-Type. Verify HEAD independently using
   a separately authorized, short-lived HEAD signature for the same
   object. [Presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/)
   are method-specific. Do not reuse the GET signature for HEAD. Simple
   GET and HEAD may skip OPTIONS. Require the correct grants on actual
   responses. Use no storage credentials in the browser.
4. Verify a controlled unapproved origin cannot read the object response
   or pass PUT preflight. Use a separate synthetic target and never hand a
   live signed URL to an untrusted party. Require rejection of an extra
   header and DELETE preflight. CORS cannot prevent direct non-browser
   requests or a simple read reaching the bucket. Check unsigned denial
   separately. Keep the bucket private throughout.

Keep #224 open until the live check passes. Retain only revision, time,
origin labels, methods, statuses, sizes and outcomes. Never retain signed
URLs, tokens, browser traces or raw network logs. Stop on unexpected grants,
disable uploads and restore the previous safe policy with approval.
