import {Inter} from "next/font/google"
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import Header from "@/components/header";
import { ClerkProvider } from "@clerk/nextjs";
import { dark } from "@clerk/themes";
import { Toaster } from "sonner";
import { isClerkEnabled } from "@/lib/clerk";


const inter= Inter({subsets: ["latin"]});

export const metadata = {
  title: "Sarthi",
  description: "Your only companion in your career journey",
};

export default function RootLayout({ children }) {
  const content = (
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem
      disableTransitionOnChange
    >
      {/*header*/}
      <Header />
      <main className="min-h-screen">{children}</main>

      <Toaster richColors />
    </ThemeProvider>
  );

  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.className}`}>
        {isClerkEnabled() ? (
          <ClerkProvider
            appearance={{
              baseTheme: dark,
            }}
          >
            {content}
          </ClerkProvider>
        ) : (
          content
        )}
      </body>
    </html>
  );
}
