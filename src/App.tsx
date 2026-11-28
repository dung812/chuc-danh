import { lazy, Suspense } from "react";
import { Header } from "./components/Header";
import { PrintRoot } from "./components/PrintRoot";
import { UpdateBanner } from "./components/UpdateBanner";
import { cx, Toast } from "./components/ui";
import { EditorScreen } from "./screens/EditorScreen";
import { useStore } from "./store";

// The first screen is the editor; the other two are loaded when they are opened (smaller first download, faster start).
// After the first visit all of them are in the offline cache.
const ImportScreen = lazy(() => import("./screens/ImportScreen").then((m) => ({ default: m.ImportScreen })));
const ExportScreen = lazy(() => import("./screens/ExportScreen").then((m) => ({ default: m.ExportScreen })));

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
        <Suspense fallback={<div className="flex-1" aria-busy="true" />}>
          {screen === "import" && <ImportScreen />}
          {screen === "export" && <ExportScreen />}
        </Suspense>
        <Toast />
        <UpdateBanner />
      </div>
      <PrintRoot />
    </>
  );
}
