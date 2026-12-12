"use client";

import { UnikitThemeProvider, Button, useUnikitTheme } from "@unikit-bridge/ui";
import type { ReactNode } from "react";

const COLOR_SCHEME_STORAGE_KEY = "rustra-color-scheme";

export function SiteThemeProvider({ children }: { children: ReactNode }) {
  return (
    <UnikitThemeProvider storageKey={COLOR_SCHEME_STORAGE_KEY}>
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
      {colorScheme === "light" ? (ko ? "다크" : "Dark") : (ko ? "라이트" : "Light")}
    </Button>
  );
}
