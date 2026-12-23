import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App";
import "./styles.css";

function Root() {
  const [ready, setReady] = useState<(() => void) | null>(null);
  useEffect(() => {
    const apply = registerSW({
      onNeedRefresh: () => setReady(() => () => void apply(true)),
      // iOS のホーム画面アプリは更新確認が遅いので、前面に戻るたびに確認する。
      onRegisteredSW(_url, reg) {
        const check = () => { if (reg && document.visibilityState === "visible") reg.update().catch(() => {}); };
        check();
        document.addEventListener("visibilitychange", check);
      },
    });
  }, []);
  return <App updateReady={ready} />;
}
ReactDOM.createRoot(document.getElementById("root")!).render(<React.StrictMode><Root /></React.StrictMode>);
