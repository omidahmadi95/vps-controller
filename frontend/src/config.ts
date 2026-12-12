/** Build-time configuration. Nothing here may carry a real host name into the repository. */

/**
 * Portainer base including the environment, e.g. `https://portainer.example.org/#!/1/docker` (Portainer 2.x
 * routes every container page under an environment id; the 1.x `#!/containers/…` route no longer resolves).
 * Container incidents link to it. Unset means no link at all: a dead link is worse than none.
 * Set at image build time (`VITE_PORTAINER_URL`), never committed with a real value.
 */
export const PORTAINER_URL: string | undefined = import.meta.env.VITE_PORTAINER_URL?.replace(/\/+$/, '') || undefined

/** Hosting panel of the VPS (e.g. hPanel). Same rule: build-time only, unset means no link. */
export const HOSTINGER_URL: string | undefined = import.meta.env.VITE_HOSTINGER_URL || undefined

/** Deep link to one container's logs, or null when no Portainer is configured. */
export const portainerContainerUrl = (name: string): string | null =>
  PORTAINER_URL ? `${PORTAINER_URL}/containers/${encodeURIComponent(name)}/logs` : null