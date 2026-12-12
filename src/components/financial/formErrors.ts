/** Moves focus to a field once the error state has rendered; focusing also scrolls it into view. */
export function focusField(id: string): void {
  window.setTimeout(() => document.getElementById(id)?.focus(), 0);
}

/** Joins the ids that describe a field, skipping any that aren't showing. */
export function describedBy(...ids: (string | false | null | undefined)[]): string | undefined {
  return ids.filter(Boolean).join(" ") || undefined;
}
