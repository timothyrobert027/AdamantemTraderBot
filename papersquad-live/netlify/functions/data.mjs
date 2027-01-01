import { getStore } from "@netlify/blobs";
import { R, newBook, view } from "../../lib/squad.mjs";

export default async () => {
  const store = getStore({ name: `squad-${R.VERSION}`, consistency: "strong" });
  const book = (await store.get("state", { type: "json" })) ?? newBook(Date.now() / 1000);
  return Response.json(view(book), {
    headers: { "Cache-Control": "no-cache", "Netlify-CDN-Cache-Control": "public, max-age=45" },
  });
};

export const config = { path: "/data" };
