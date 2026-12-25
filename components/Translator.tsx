"use client";

import { useEffect } from "react";

// Words are swapped only after React has taken over the page (see public/site-i18n.js).
export default function Translator() {
  useEffect(() => {
    window.siteI18n?.start();
  }, []);

  return null;
}
