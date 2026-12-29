"use client";

import { UnikitThemeProvider, Button, useUnikitTheme } from "@unikit-bridge/ui";
import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { Moon, Sun } from "lucide-react";

const COLOR_SCHEME_STORAGE_KEY = "rustra-color-scheme";

function InitialScheme() {
  const { setColorScheme } = useUnikitTheme();
  useLayoutEffect(() => {
    if (document.documentElement.classList.contains("dark")) setColorScheme("dark");
  }, [setColorScheme]);
  return null;
}

export function SiteThemeProvider({ children }: { children: ReactNode }) {
  const [storageKey, setStorageKey] = useState<string>();
  useEffect(() => setStorageKey(COLOR_SCHEME_STORAGE_KEY), []);
  return (
    <UnikitThemeProvider storageKey={storageKey}>
      {!storageKey && <InitialScheme />}
      {children}
    </UnikitThemeProvider>
  );
}

export function ThemeToggle({ ko = true }: { ko?: boolean }) {
  const { colorScheme, toggleColorScheme } = useUnikitTheme();
  return (
    <Button
      variant="outline"
      size="sm"
      onPress={toggleColorScheme}
      accessibilityLabel={ko ? "색 테마 전환" : "Toggle color scheme"}
      className="site-focusable"
    >
      {colorScheme === "light" ? <Moon aria-hidden size={16} /> : <Sun aria-hidden size={16} />}
    </Button>
  );
}
