import React from "react";
import { Sparkles } from "lucide-react";

export const EXTENSION_URL = "https://ko-fi.com/s/443060ea79";

/**
 * Site-wide footer. The decoder is free; the browser extension is the paid product,
 * so every page repeats the same terms instead of implying a subscription.
 */
export function SiteFooter() {
  return (
    <footer className="relative z-10 py-12 px-6 border-t border-white/5 text-center text-slate-600 text-sm">
      <div className="flex items-center justify-center gap-2 mb-4">
        <Sparkles className="w-4 h-4 opacity-40" />
        <span className="font-bold tracking-tighter uppercase text-slate-500">Wassup Decoder</span>
      </div>
      <p>
        &copy; 2026 Wassup. The decoder is free in the browser. The Chrome, Brave and Edge
        extension is a one-time payment that keeps working: no subscription, no renewal, no
        expiry.
      </p>
      <p className="mt-3 text-xs">
        <a
          href={EXTENSION_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-amber-400 hover:text-amber-300 transition-colors"
        >
          Get the extension on Ko-fi
        </a>
      </p>
    </footer>
  );
}
