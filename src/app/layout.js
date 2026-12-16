import { SpeedInsights } from '@vercel/speed-insights/next';

import "./globals.css";

export const metadata = { title: 'Haile Lakew · Senior Software Engineer' }

export default function RootLayout({ children }) {
  return (
    <html lang="en" style={{ background: '#0E0E0E' }}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&family=Space+Mono:wght@400;700&display=swap" />
        {/* The model and its decoder are only requested once the three.js chunks have downloaded and run.
            Start them with the page so they download alongside the scripts. crossOrigin makes these match
            the fetch() three.js issues, so the response is reused rather than downloaded twice. */}
        <link rel="preload" href="/assets/RenderUnwrappedDraco.glb" as="fetch" crossOrigin="anonymous" />
        <link rel="preload" href="/draco/draco_wasm_wrapper.js" as="fetch" crossOrigin="anonymous" />
        <link rel="preload" href="/draco/draco_decoder.wasm" as="fetch" crossOrigin="anonymous" />
      </head>
      <body>
        {children}
        <SpeedInsights />
      </body>
    </html>
  );
}
