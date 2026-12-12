// Page-level fixtures may pause individual local reads. Leave normal delivery
// to Playwright so the context never explicitly continues those requests.
export async function restrictBrowserOrigins(context, origin) {
  await context.route(
    url => url.origin !== origin && !["data:", "blob:"].includes(url.protocol),
    route => route.abort(),
  );
}
