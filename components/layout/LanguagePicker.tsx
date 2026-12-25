"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Globe } from "lucide-react";
import { useLanguage } from "@/components/context/LanguageContext";

// The phone's or browser's own list opens over the label, so the header keeps its exact size.
export function LanguagePicker({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  const { language, setLanguage } = useLanguage();
  const [langs, setLangs] = useState<Record<string, string>>({ en: "English" });

  useEffect(() => {
    if (window.siteI18n) setLangs(window.siteI18n.langs);
  }, []);

  return (
    <label translate="no" className={`relative flex items-center gap-1 cursor-pointer ${className}`}>
      <Globe className="w-4 h-4" />
      <span>{compact ? language.toUpperCase() : langs[language] ?? "English"}</span>
      <ChevronDown className="w-3 h-3" />
      <select
        aria-label="Language"
        value={language}
        onChange={(e) => setLanguage(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0 text-base text-gray-900"
      >
        {Object.entries(langs).map(([code, name]) => (
          <option key={code} value={code}>{name}</option>
        ))}
      </select>
    </label>
  );
}
