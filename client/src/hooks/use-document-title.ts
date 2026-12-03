import { useEffect } from "react";

/** A page sets its own title once its data loads (a racket, a city), matching what the server sent. */
export function useDocumentTitle(title: string | null | undefined) {
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);
}
