// Browser side. Supply noVNC's RFB constructor and an authenticated, fresh
// session from your own backend. Keep the CasperLab API token on the server.
export function connectConsole(RFB, container, session) {
  if (!session?.ws_url || !session.password) throw new Error('VNC proxy unavailable')
  if (new URL(session.ws_url).protocol !== 'wss:') throw new Error('Secure WebSocket required')
  const rfb = new RFB(container, session.ws_url, { credentials: { password: session.password } })
  rfb.scaleViewport = true
  rfb.resizeSession = false
  return rfb // Call rfb.disconnect() when leaving the console.
}
