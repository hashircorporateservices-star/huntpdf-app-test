import type { CapacitorConfig } from "@capacitor/cli";
const config: CapacitorConfig = {
  appId: "com.huntpdf.app",
  appName: "HuntPDF",
  webDir: "dist",
  backgroundColor: "#ffffff",
  android: { allowMixedContent: false },
  ios: { contentInset: "never" },
  plugins: {
    SystemBars: { insetsHandling: "css", initialViewportFitValueHint: "cover", style: "DARK" },
    SplashScreen: { launchAutoHide: true, launchShowDuration: 600, backgroundColor: "#0b1e4a", showSpinner: false },
  },
};
export default config;
