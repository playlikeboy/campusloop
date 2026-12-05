import { redirect } from "next/navigation";

/**
 * Stories have no page of their own: they live in the row at the top of the
 * feed (/stories/new creates one, /story/<id> opens one). Old links and
 * guessed URLs land on the feed instead of a soft 404.
 */
export default function StoriesIndexPage() {
  redirect("/feeds");
}
