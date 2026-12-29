/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_ENABLE_DEMO_LOGIN?: string;
  readonly VITE_DEMO_ADMIN_PASSWORD?: string;
  readonly VITE_DEMO_ENTRY_PASSWORD?: string;
  readonly VITE_DEMO_EXIT_PASSWORD?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
