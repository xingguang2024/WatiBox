import { Clipboard, signal, Text, View } from "nsh";
import { trailingSpaces } from "../format";
import { t } from "../i18n";
import { openExternal } from "../media";
import { palette } from "../theme";

function webLink(raw: string): string | undefined {
  if (!/^https?:\/\/[^/\\\s]/i.test(raw) || /[\x00-\x1f\\]/.test(raw)) return;
  try {
    const url = new URL(raw);
    if (url.hostname && !url.username && !url.password) return url.href;
  } catch {
    // Keep malformed links readable as plain text.
  }
}

function inline(text: string, size = 13, strong = false) {
  const p = palette();
  const base = { fontSize: size, lineHeight: size + 6, color: p.text, maxWidth: "100%", flexShrink: 1,
    fontWeight: strong ? "600" : "400" } as const;
  const tokens = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)]+)\)|\bhttps?:\/\/[^\s<>`]+/gi;
  const parts = [];
  let start = 0;
  for (const match of text.matchAll(tokens)) {
    const [raw, code, bold, label, target] = match;
    const value = code || bold || label || raw.replace(/[.,!?;:)]+$/, "");
    const url = code || bold ? undefined : webLink(target || value);
    // Native Text discards trailing spaces when laying out adjacent spans.
    const prefix = text.slice(start, match.index);
    if (prefix) parts.push(<Text style={base}>{prefix}</Text>);
    const span = { ...base, marginLeft: trailingSpaces(prefix) * size * 0.26 };
    parts.push(url ? (
      <Text onPress={() => { openExternal(url); }} style={{ ...span, color: p.onBubbleOut, textDecorationLine: "underline", cursor: "pointer" }}>{value}</Text>
    ) : (
      <Text style={{ ...span, fontWeight: bold ? "700" : base.fontWeight,
        ...(code ? { fontFamily: "monospace", backgroundColor: p.chip } : {}) }}>{label ? raw : value}</Text>
    ));
    start = match.index! + (code || bold || label ? raw.length : value.length);
  }
  if (!parts.length) return <Text style={base}>{text}</Text>;
  if (start < text.length) parts.push(<Text style={base}>{text.slice(start)}</Text>);
  return <View style={{ flexDirection: "row", flexWrap: "wrap", minWidth: 0 }}>{parts}</View>;
}

function cells(line: string) {
  return line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
}

function blocks(text: string) {
  const p = palette();
  const lines = text.split(/\r?\n/);
  const result = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line.startsWith("```")) {
      const start = ++i;
      while (i < lines.length && !lines[i].trim().startsWith("```")) i++;
      result.push(<Text style={{ fontFamily: "monospace", fontSize: 12, lineHeight: 18, color: p.text,
        backgroundColor: p.chip, padding: 6, borderRadius: 5 }}>{lines.slice(start, i).join("\n")}</Text>);
      continue;
    }
    if (line.includes("|") && lines[i + 1]?.includes("|") && cells(lines[i + 1]).every((s) => /^:?-{3,}:?$/.test(s))) {
      const header = cells(line);
      const rows = [header];
      i++;
      while (lines[i + 1]?.includes("|")) rows.push(cells(lines[++i]));
      const wide = header.length > 4;
      for (const [index, row] of rows.entries()) {
        if (wide && !index && rows.length > 1) continue;
        result.push(
          <View style={{ flexDirection: wide ? "column" : "row", borderBottomWidth: 1, borderColor: p.hair, paddingBottom: 4, gap: 4 }}>
            {row.map((cell, col) => (
              <View style={{ minWidth: 0, ...(wide ? {} : { flex: 1 }) }}>
                {inline(wide && index ? `${header[col] || ""}  ${cell}` : cell, 12, !index)}
              </View>
            ))}
          </View>
        );
      }
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)/.exec(line);
    const item = /^([-+*]|\d+[.)])\s+(.+)/.exec(line);
    if (heading) result.push(inline(heading[2], heading[1].length === 1 ? 17 : 15, true));
    else if (item) result.push(
      <View style={{ flexDirection: "row", gap: 6 }}>
        <Text style={{ fontSize: 13, lineHeight: 19, color: p.sub }}>{item[1].length === 1 ? "•" : item[1]}</Text>
        <View style={{ flex: 1, minWidth: 0 }}>{inline(item[2])}</View>
      </View>
    );
    else result.push(inline(line));
  }
  return result;
}

export function AIAnswer(props: { text: string }) {
  const p = palette();
  const copied = signal(false);
  async function copy() {
    try {
      await Clipboard.writeText(props.text);
      copied.set(true);
      setTimeout(() => copied.set(false), 1600);
    } catch {
      copied.set(false);
    }
  }
  return (
    <View style={{ gap: 5, minWidth: 0 }}>
      {blocks(props.text)}
      <View onPress={() => void copy()} hoverStyle={{ backgroundColor: p.chip }}
        style={{ alignSelf: "flex-start", borderRadius: 6, padding: 4, cursor: "pointer" }}>
        <Text style={{ fontSize: 11, color: p.sub }}>{copied() ? t("template.copied") : t("ai.copy")}</Text>
      </View>
    </View>
  );
}
