import { effect, Image, Text, View } from "nsh";
import { t } from "../i18n";
import { ensure, fileUri, isMissing, missingReason, retryMedia, uriOf } from "../media";
import { palette } from "../theme";

/** Why the bytes did not come, when they did not: a 404 and a timeout read differently. */
function reasonSuffix(name: string | undefined): string {
  const reason = missingReason(name);
  return reason ? ` (${reason})` : "";
}

/** A picture or sticker in the thread; pressing it opens the lightbox. */
export function ImageBubble(props: {
  mine: boolean;
  /** A bundled asset or a `file:` URL, when the bytes are already here. */
  uri?: string;
  /** The server's name for them, fetched (and cached) on first open. */
  fileName?: string;
  /** The other name the same bytes answer to, when the row has both. */
  alt?: string;
  onOpen: (uri: string) => void;
  onError?: (message: string) => void;
}) {
  const p = palette();

  // A picture is worth showing without a press first: ask for the bytes a beat
  // after the bubble appears, and the signal below redraws it when they land.
  // The abort on cleanup is what keeps a fast scroll through a long thread from
  // queueing a download for every image it passed.
  effect(() => {
    const name = props.fileName;
    if (!name || props.uri) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void ensure(name, props.alt, { signal: controller.signal }).catch(() => {});
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });

  /** Reads the media signal, so it refreshes when the bytes land. */
  function source(): string | undefined {
    return props.uri ?? uriOf(props.fileName);
  }

  function press(): void {
    const ready = source();
    if (ready) {
      props.onOpen(ready);
      return;
    }
    if (!props.fileName) {
      props.onError?.(t("chat.mediaUnavailable"));
      return;
    }
    // A press is a promise the user is waiting on: a failed attempt is tried again.
    retryMedia(props.fileName);
    void ensure(props.fileName, props.alt)
      .then((path) => {
        if (!path) {
          props.onError?.(t("chat.mediaUnavailable"));
          return;
        }
        props.onOpen(fileUri(path));
      })
      .catch(() => props.onError?.(t("chat.mediaUnavailable")));
  }

  return (
    <View
      testID="image-bubble"
      onPress={press}
      style={{
        maxWidth: 240,
        borderRadius: 16,
        overflow: "hidden",
        backgroundColor: props.mine ? p.bubbleOut : p.bubbleIn,
        borderWidth: props.mine ? 0 : 1,
        borderColor: p.hair,
        cursor: "pointer",
      }}
      hoverStyle={{ opacity: 0.94 }}
    >
      {source() ? (
        <Image src={source()} style={{ width: 236, height: 168, objectFit: "cover" }} />
      ) : (
        <View
          style={{
            width: 236,
            height: 168,
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
            backgroundColor: props.mine ? "rgba(255,255,255,0.12)" : p.chip,
          }}
        >
          <Text style={{ fontSize: 11, color: props.mine ? p.onBubbleOut : p.sub }}>{t("chat.image")}</Text>
          {isMissing(props.fileName) ? (
            <Text style={{ fontSize: 9.5, color: p.faint }}>
              {`${t("chat.mediaUnavailable")}${reasonSuffix(props.fileName)}`}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}
