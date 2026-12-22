// Hattrick HQ service worker: shows browser push alerts and opens the right page on click.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "Hattrick HQ", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    (async () => {
      // With Hattrick HQ open and in view, the in-app pop-up already shows it.
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (data.tag !== "test" && windows.some((w) => w.visibilityState === "visible" && w.focused)) return;
      await self.registration.showNotification(data.title || "Hattrick HQ", {
        body: data.body || "",
        icon: "/api/branding/app-icon?size=192",
        badge: "/icon-192.png",
        tag: data.tag,
        data: { url: data.url || "/" },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of windows) {
        if (new URL(w.url).origin === self.location.origin && "navigate" in w) {
          await w.focus();
          return w.navigate(url);
        }
      }
      return self.clients.openWindow(url);
    })(),
  );
});
