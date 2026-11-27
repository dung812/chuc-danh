import { Header } from "./components/Header";
import { PrintRoot } from "./components/PrintRoot";
import { cx, Toast } from "./components/ui";
import { EditorScreen } from "./screens/EditorScreen";
import { ExportScreen } from "./screens/ExportScreen";
import { ImportScreen } from "./screens/ImportScreen";
import { useStore } from "./store";

export default function App() {
  const screen = useStore((s) => s.screen);
  return (
    <>
      <div
        id="app-root"
        className={cx(
          "flex min-h-screen flex-col bg-page",
          screen === "editor" &&
            "min-[960px]:h-dvh min-[960px]:min-h-0 min-[960px]:overflow-hidden",
        )}
      >
        <Header />
        {screen === "editor" && <EditorScreen />}
        {screen === "import" && <ImportScreen />}
        {screen === "export" && <ExportScreen />}
        <Toast />
      </div>
      <PrintRoot />
    </>
  );
}
