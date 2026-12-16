/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_STELLAR_NETWORK: string;
  readonly VITE_STELLAR_RPC: string;
  readonly VITE_CONTRACT_ID: string;
  readonly VITE_READ_ACCOUNT: string;
}

interface ImportMeta { readonly env: ImportMetaEnv }
