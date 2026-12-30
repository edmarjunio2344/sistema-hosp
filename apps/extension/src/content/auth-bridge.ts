/**
 * Ponte enxuta entre o Painel Web (Gestão & Qualidade) e o Service Worker da Extensão.
 * Não lê DOM, formulários ou senhas de nenhuma página — apenas escuta eventos
 * explícitos de sincronização de sessão (source === 'RDT_WEB_APP') emitidos pelo próprio painel.
 */
(function initRdtAuthBridge() {
  if (typeof window === 'undefined' || typeof chrome === 'undefined' || !chrome?.runtime?.sendMessage) {
    return;
  }

  const postToPage = (payload: Record<string, unknown>) => {
    try {
      window.postMessage(
        {
          source: 'RDT_EXTENSION',
          ...payload,
        },
        window.location.origin,
      );
    } catch {
      // ignora em origens opacas (ex.: sandbox)
    }
  };

  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || typeof data !== 'object' || data.source !== 'RDT_WEB_APP') return;

    if (data.type === 'PING') {
      chrome.runtime.sendMessage({ type: 'GET_SYNC_STATUS' }, (res: any) => {
        if (chrome.runtime.lastError) return;
        postToPage({
          type: 'PONG',
          userId: res?.userId || null,
          webBaseUrl: res?.webBaseUrl || null,
          hasToken: Boolean(res?.hasToken),
        });
      });
      return;
    }

    if (data.type === 'SYNC_SESSION') {
      chrome.runtime.sendMessage(
        {
          type: 'SYNC_WEB_SESSION',
          apiBaseUrl: data.apiBaseUrl,
          webBaseUrl: data.webBaseUrl,
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          user: data.user,
        },
        (res: any) => {
          if (chrome.runtime.lastError) return;
          postToPage({
            type: 'SYNC_ACK',
            ok: Boolean(res?.ok),
          });
        },
      );
      return;
    }
  });

  // Anuncia presença para o Painel Web caso já tenha carregado antes do content script
  postToPage({ type: 'READY' });
})();
