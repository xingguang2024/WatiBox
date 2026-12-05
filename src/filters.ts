// The inbox filters the server understands (`ConversationFilterType`). The
// numbers are the wire values; the labels come from i18n at draw time.

import type { Key } from "./i18n";

export interface InboxFilter {
  id: number;
  labelKey: Key;
}

export const FILTERS: InboxFilter[] = [
  { id: 0, labelKey: "filter.all" },
  { id: 3, labelKey: "filter.mine" },
  { id: 1, labelKey: "filter.unassigned" },
  { id: 13, labelKey: "filter.unread" },
  { id: 8, labelKey: "filter.pending" },
  { id: 9, labelKey: "filter.solved" },
];
