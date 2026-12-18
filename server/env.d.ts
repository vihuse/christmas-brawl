/** Vite sets this in the page. On the server it is missing. */
interface ImportMeta {
  readonly env?: { readonly BASE_URL?: string };
}
