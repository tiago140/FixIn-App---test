// FixIn Conecta: só avisos no computador. Não guarda página nem conversa: a tela é sempre a versão atual do sistema.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil((async () => {
    if (self.navigator.setAppBadge && d.n) await self.navigator.setAppBadge(d.n).catch(() => {});
    await self.registration.showNotification(d.titulo || 'FixIn Conecta', { body: d.corpo || 'Mensagem nova', tag: 'conecta', icon: '/icons/foto-192.png' });
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const l = await self.clients.matchAll({ type: 'window' });
    return l.length ? l[0].focus() : self.clients.openWindow('/master/atendimento');
  })());
});
