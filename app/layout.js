import "./globals.css";
import { Inter, Outfit } from "next/font/google";
import AuthProvider from "../components/AuthProvider";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", display: "swap" });

export const viewport = {
  themeColor: "#080808",
};

export const metadata = {
  title: "Linear Mail",
  description: "A premium, custom email client and organizer.",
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
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
