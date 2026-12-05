import "./globals.css";
import { Inter, Outfit } from "next/font/google";
import AuthProvider from "../components/AuthProvider";
import NavigationProgress from "../components/NavigationProgress";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", display: "swap" });

export const viewport = {
  themeColor: "#080808",
  // Layout viewport shrinks with the on-screen keyboard (Chrome Android), so
  // 100dvh surfaces (compose sheet, reader) keep their footers reachable.
  interactiveWidget: "resizes-content",
};

export const metadata = {
  title: "Linear Mail",
  description: "Linear Mail — a premium, private Gmail client for the Linear Ventures mailboxes.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Linear Mail",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${inter.variable} ${outfit.variable}`}>
      <body>
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem('theme')==='light')document.body.classList.add('light-mode')}catch(e){}` }} />
        <NavigationProgress />
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
