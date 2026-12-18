// The static site's service worker (`just site`). GitHub Pages sends no
// headers of a site's choosing, and the stage needs cross-origin isolation:
// its threads share memory (SharedArrayBuffer), which a browser gives only to
// a page served with these two. So this worker serves every response of the
// site's own origin again, with them added. The page registers it, and loads
// once more under it (vite.config.ts, mode "site").
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request).then((response) => {
      if (response.status === 0) return response;
      const headers = new Headers(response.headers);
      headers.set("Cross-Origin-Opener-Policy", "same-origin");
      headers.set("Cross-Origin-Embedder-Policy", "require-corp");
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }),
  );
});
