// The inbox filters the server understands (`ConversationFilterType`). The
// numbers are the wire values; the labels are what the panel shows.

export interface InboxFilter {
  id: number;
  label: string;
}

export const FILTERS: InboxFilter[] = [
  { id: 0, label: "全部" },
  { id: 3, label: "我的" },
  { id: 1, label: "未分配" },
  { id: 13, label: "未读" },
  { id: 8, label: "待处理" },
  { id: 9, label: "已解决" },
];
