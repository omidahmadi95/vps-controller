/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of a Portainer instance; unset means container incidents show no log link. */
  readonly VITE_PORTAINER_URL?: string
}
