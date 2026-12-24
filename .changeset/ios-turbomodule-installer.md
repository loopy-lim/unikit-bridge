---
'@unikit-bridge/rustra': patch
---

Use the calling JavaScript runtime and its CallInvoker to install the iOS JSI bridge under React Native's New Architecture. This fixes startup on React Native 0.88, where the legacy global bridge is no longer available.
