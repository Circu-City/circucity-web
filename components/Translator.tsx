"use client";

import { useEffect } from "react";
import { useLanguage } from "@/components/context/LanguageContext";

export default function Translator() {
  const { language } = useLanguage();

  useEffect(() => {
    document.documentElement.lang = language === "SE" ? "sv" : "en";
  }, [language]);

  return null;
}
