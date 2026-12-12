import { afterEach, describe, expect, it, vi } from 'vitest'

/** config.ts reads the env at import time, so each case re-imports it after stubbing. */
async function load(base?: string) {
  vi.resetModules()
  if (base === undefined) vi.stubEnv('VITE_PORTAINER_URL', '')
  else vi.stubEnv('VITE_PORTAINER_URL', base)
  return await import('./config')
}

describe('portainerContainerUrl', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('is null without a configured base, so no dead link is shown', async () => {
    expect((await load()).portainerContainerUrl('edge-proxy-1')).toBeNull()
  })

  it('deep-links one container and survives a trailing slash', async () => {
    const { portainerContainerUrl } = await load('https://portainer.example.org/#!/1/docker/')
    expect(portainerContainerUrl('edge-proxy-1')).toBe('https://portainer.example.org/#!/1/docker/containers/edge-proxy-1/logs')
    expect(portainerContainerUrl('weird name')).toContain('weird%20name')
  })
})