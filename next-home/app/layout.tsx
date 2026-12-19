import type { ReactNode } from 'react';
import { Lato, Noto_Serif } from 'next/font/google';
import './globals.css';

const lato = Lato({
  subsets: ['latin'],
  weight: ['300', '400', '700', '900'],
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-lato',
});

const notoSerif = Noto_Serif({
  subsets: ['latin'],
  weight: ['200', '300', '400', '600', '700'],
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--font-noto-serif',
});

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${lato.variable} ${notoSerif.variable}`}>
      <head>
        <link rel="icon" type="image/png" href="/favicon-96x96.png" sizes="96x96" />
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
        <link rel="shortcut icon" href="/favicon.ico" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
        <meta name="apple-mobile-web-app-title" content="TAC Singapore" />
        <link rel="manifest" href="/site.webmanifest" />
        <meta name="theme-color" content="#001E62" />
      </head>
      <body>{children}</body>
    </html>
  );
}
