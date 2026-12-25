interface SiteI18n {
  langs: Record<string, string>;
  get(): string;
  set(code: string): void;
  follow(code: string): void;
  start(): Promise<void>;
}

interface Window {
  siteI18n?: SiteI18n;
}
