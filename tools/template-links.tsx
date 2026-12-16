import { Text, View, mount, signal } from "nsh";
import { TemplateMessage } from "../src/ui/Template";

const opened = signal("none");

function App() {
  return (
    <View style={{ flex: 1, padding: 10, gap: 8 }}>
      <TemplateMessage
        mine={false}
        template={{
          header: { typeString: "text", text: "Fale com a loja" },
          body: "Veja https://wati.io/precos ou ligue +55 11 99812-4471",
          footer: "Dúvidas: ajuda@wati.io",
          buttons: [{ text: "Ligar", subType: "CALL", phoneNumber: "+1 415 555 0100" }],
        }}
        onOpenLink={(url) => opened.set(url)}
      />
      <Text testID="opened">{opened()}</Text>
    </View>
  );
}

mount(() => <App />);
