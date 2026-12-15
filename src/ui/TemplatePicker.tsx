import { t, tf as trf } from "../i18n";
// The template object is also called `t` inside the list; the translator gets
// a name that cannot be shadowed there.
const translate = t;
import { effect, Scroll, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import { loadTemplates } from "../live";
import { CATEGORY_ORDER, categoryOf, fillVariables, isApproved, type TemplateSummary } from "../templates";
import { palette } from "../theme";
import { appears, enter } from "../motion";
import { TemplateMessage } from "./Template";

const query = signal("");
const filterCat = signal<string | null>(null);
const list = signal<TemplateSummary[]>([]);
const loading = signal(true);
const error = signal("");
const pickedId = signal<string | null>(null);
const values = signal<Record<string, string>>({});
const busy = signal(false);

/** Pick a template, fill its variables, send it. */
export function TemplatePicker(props: {
  onClose: () => void;
  onSend: (template: TemplateSummary, values: Record<string, string>) => Promise<void>;
}) {
  const p = palette();
  const shown = appears();

  effect(() => {
    let cancelled = false;
    (async () => {
      loading.set(true);
      error.set("");
      try {
        const templates = await loadTemplates();
        if (!cancelled) list.set(templates);
      } catch (e) {
        if (!cancelled) error.set(e instanceof Error ? e.message : t("template.loadFailed"));
      } finally {
        if (!cancelled) loading.set(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  });

  const categories = () => {
    const seen: string[] = [];
    for (const template of list()) {
      const category = categoryOf(template);
      if (!seen.includes(category)) seen.push(category);
    }
    return seen.sort((a, b) => CATEGORY_ORDER.indexOf(a) - CATEGORY_ORDER.indexOf(b));
  };

  const visible = () => {
    const q = query().trim().toLowerCase();
    const category = filterCat();
    return list()
      .filter(
        (t) =>
          (!category || categoryOf(t) === category) &&
          (!q || t.name.toLowerCase().includes(q) || t.body.toLowerCase().includes(q)),
      )
      .sort(
        (a, b) =>
          Number(isApproved(b)) - Number(isApproved(a)) ||
          CATEGORY_ORDER.indexOf(categoryOf(a)) - CATEGORY_ORDER.indexOf(categoryOf(b)) ||
          a.name.localeCompare(b.name),
      );
  };

  async function send(): Promise<void> {
    const template = current();
    if (!template || busy()) return;
    busy.set(true);
    error.set("");
    try {
      await props.onSend(template, values());
      props.onClose();
    } catch (e) {
      error.set(e instanceof Error ? e.message : t("template.failed"));
    } finally {
      busy.set(false);
    }
  }

  const current = () => list().find((t) => t.id === pickedId()) ?? null;

  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        ...enter(shown(), 14),
        backgroundColor: p.surface,
        padding: 12,
        gap: 8,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        {current() ? (
          <View
            onPress={() => {
              pickedId.set(null);
              values.set({});
            }}
            style={{ cursor: "pointer", paddingRight: 8 }}
          >
            <Text style={{ fontSize: 12, color: p.sub }}>‹</Text>
          </View>
        ) : null}
        <Text style={{ flex: 1, fontSize: 13, fontWeight: "600", color: p.text }}>
          {current() ? current()!.name : t("template.title")}
        </Text>
        <View onPress={props.onClose} style={{ cursor: "pointer", padding: 4 }}>
          <Text style={{ fontSize: 12, color: p.faint }}>✕</Text>
        </View>
      </View>

      {current() ? (
        <Scroll style={{ flex: 1 }} scrollbar={false} contentStyle={{ gap: 10, paddingBottom: 8 }}>
          <TemplateMessage
            template={{
              ...current()!.template,
              body: fillVariables(current()!.template.body ?? "", values()),
            }}
            mine={false}
          />

          {current()!.variables.length > 0 ? (
            <View style={{ gap: 6 }}>
              {current()!.variables.map((name) => (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    backgroundColor: p.chip,
                    borderRadius: 9,
                    paddingHorizontal: 9,
                    paddingVertical: 5,
                  }}
                >
                  <Text style={{ fontSize: 10.5, color: p.faint, width: 44 }}>{`{{${name}}}`}</Text>
                  <Input
                    value={values()[name] ?? ""}
                    onChange={(e) => values.update((v) => ({ ...v, [name]: e.value }))}
                    placeholder={t("template.vars")}
                    style={{ flex: 1, fontSize: 12, color: p.text }}
                  />
                </View>
              ))}
            </View>
          ) : (
            <Text style={{ fontSize: 10.5, color: p.faint }}>{t("template.noVariables")}</Text>
          )}
        </Scroll>
      ) : (
        <>
          <View style={{ backgroundColor: p.chip, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 5 }}>
            <Input
              value={query()}
              onChange={(e) => query.set(e.value)}
              placeholder={t("template.search")}
              style={{ fontSize: 12, color: p.text }}
            />
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {[null, ...categories()].map((category) => {
              const active = filterCat() === category;
              return (
                <View
                  onPress={() => filterCat.set(category)}
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: 7,
                    backgroundColor: active ? p.accentSoft : p.chip,
                    cursor: "pointer",
                  }}
                >
                  <Text style={{ fontSize: 10, color: active ? p.accent : p.sub }}>
                    {category ? categoryLabel(category) : t("template.all")}
                  </Text>
                </View>
              );
            })}
          </View>

          <Scroll style={{ flex: 1 }} scrollbar={false}>
            {loading() ? (
              <Text style={{ fontSize: 11, color: p.faint, padding: 8 }}>{t("common.loading")}</Text>
            ) : visible().length === 0 ? (
              <Text style={{ fontSize: 11, color: p.faint, padding: 8 }}>{t("template.noMatch")}</Text>
            ) : (
              visible().map((t) => (
                <View
                  onPress={() => {
                    pickedId.set(t.id);
                    values.set({});
                  }}
                  style={{ paddingHorizontal: 10, paddingVertical: 8, cursor: "pointer" }}
                  hoverStyle={{ backgroundColor: p.chip }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text style={{ flex: 1, fontSize: 12.5, fontWeight: "600", color: p.text }}>
                      {t.name}
                    </Text>
                    <Text style={{ fontSize: 9, color: p.faint }}>{categoryLabel(categoryOf(t))}</Text>
                    {isApproved(t) ? null : (
                      <Text style={{ fontSize: 9, color: p.warn }}>{translate("template.notApproved")}</Text>
                    )}
                    {t.variables.length > 0 ? (
                      <Text style={{ fontSize: 9, color: p.faint }}>{trf("template.variableCount", { n: t.variables.length })}</Text>
                    ) : null}
                  </View>
                  <Text style={{ marginTop: 2, fontSize: 11, lineHeight: 15, color: p.sub }}>
                    {t.body.length > 90 ? `${t.body.slice(0, 90)}…` : t.body}
                  </Text>
                </View>
              ))
            )}
          </Scroll>
        </>
      )}

      {error() ? <Text style={{ fontSize: 10.5, color: p.danger }}>{error()}</Text> : null}

      {current() ? (
        <View
          onPress={() => send()}
          style={{
            height: 34,
            borderRadius: 10,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: busy() ? p.chip : p.accent,
            cursor: busy() ? "default" : "pointer",
          }}
        >
          <Text style={{ fontSize: 12.5, fontWeight: "600", color: busy() ? p.faint : "#FFFFFF" }}>
            {busy() ? t("template.sending") : t("template.title")}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function categoryLabel(category: string): string {
  switch (category) {
    case "MARKETING":
      return t("template.marketing");
    case "UTILITY":
      return t("template.utility");
    case "AUTHENTICATION":
      return t("template.auth");
    default:
      return t("template.other");
  }
}
