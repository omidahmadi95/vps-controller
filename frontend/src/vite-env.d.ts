/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of a Portainer instance; unset means container incidents show no log link. */
  readonly VITE_PORTAINER_URL?: string
  /** Hosting provider panel for this VPS; unset means the system view shows no link. */
  readonly VITE_HOSTINGER_URL?: string
}