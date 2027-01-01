import { getStore } from "@netlify/blobs";
import { cycle } from "../../lib/cycle.mjs";
import { R, newBook, stats } from "../../lib/squad.mjs";

export default async () => {
  const store = getStore({ name: `squad-${R.VERSION}`, consistency: "strong" });
  const now = Date.now() / 1000;
  const book = (await store.get("state", { type: "json" })) ?? newBook(now);
  // Once judged and flat there is nothing left to do: stop spending credits.
  if (stats(book).verdict !== "IN CORSO" && !Object.keys(book.open).length) return;
  const journal = await cycle(book, now);
  await store.setJSON("state", book);
  if (journal.length) await store.setJSON(`journal/${new Date(now * 1000).toISOString()}`, journal);
  console.log(JSON.stringify({ seen: book.seen, open: Object.keys(book.open).length, closed: book.closed.length, errors: book.errors }));
};

export const config = { schedule: "*/5 * * * *" };
