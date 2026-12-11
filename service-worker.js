/* ARENA RUSH — service-worker.js
 *
 * O que ele faz:
 *  - INSTALAÇÃO: baixa TODOS os arquivos do jogo para um cache com a versão no nome ("arenarush-2.0.0").
 *    Se qualquer arquivo obrigatório falhar, a instalação é cancelada (nunca existe uma versão pela metade)
 *    e o jogo continua funcionando online normalmente.
 *  - ATIVAÇÃO: apaga os caches de versões antigas e assume o controle das páginas abertas.
 *  - ABRIR/JOGAR: a página (index.html) e os arquivos do jogo vêm do cache da MESMA versão, então
 *    HTML, CSS e JS nunca ficam misturados entre versões. Sem internet, o jogo abre e funciona do mesmo jeito.
 *  - NOVA VERSÃO: o novo service worker instala em segundo plano e fica "waiting". A página mostra o aviso
 *    "Nova versão disponível"; ao tocar em ATUALIZAR ela envia SKIP_WAITING e recarrega. Nunca no meio de uma partida.
 *  - Só guarda respostas válidas (status 200 da própria origem). Erros, respostas parciais (206) e opacas não entram no cache.
 *  - Não mexe em nada de outras origens (o jogo não usa nenhuma).
 *
 * Todos os caminhos são RELATIVOS ao próprio service-worker.js, então funcionam em subpastas
 * (ex.: https://usuario.github.io/nome-do-repositorio/).
 * A versão vem de scripts/version.js (um só lugar para editar). */
importScripts('scripts/version.js');

const VERSION = self.ARENA_RUSH_VERSION || '0.0.0';
const PREFIX = 'arenarush-';
const CACHE = PREFIX + VERSION;

/* Arquivos OBRIGATÓRIOS do pré-cache (a instalação só conclui se todos baixarem). */
const CORE = [
  './', 'index.html', 'offline.html', 'manifest.webmanifest',
  'styles/fonts.css', 'styles/main.css', 'styles/ui.css', 'styles/game.css', 'styles/mobile.css',
  'scripts/version.js', 'scripts/config.js', 'scripts/utils.js', 'scripts/storage.js', 'scripts/audio.js', 'scripts/network.js',
  'scripts/progression.js', 'scripts/missions.js', 'scripts/shop.js', 'scripts/ranking.js', 'scripts/particles.js',
  'scripts/arena.js', 'scripts/abilities.js', 'scripts/fighter.js', 'scripts/combat.js', 'scripts/events.js',
  'scripts/bots.js', 'scripts/game.js', 'scripts/sky-art.js', 'scripts/vex-art.js', 'scripts/render.js', 'scripts/scenes.js',
  'scripts/controls.js', 'scripts/ui.js', 'scripts/screens.js', 'scripts/pwa.js', 'scripts/main.js',
  'assets/images/emblem.svg',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-192.png', 'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png', 'icons/favicon-32.png'
];

/* Resposta que vale a pena guardar? (200 da própria origem; nada de erro, 206 ou opaca) */
const cacheable = (res) => !!res && res.status === 200 && res.type === 'basic';

/* Respostas que passaram por redirecionamento não podem ser entregues a uma navegação: copia limpa. */
async function clean(res) {
  if (!res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // cache: 'reload' ignora o cache HTTP do navegador (o GitHub Pages usa max-age=600) para não guardar arquivo velho
    await cache.addAll(CORE.map((url) => new Request(url, { cache: 'reload' })));
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
  else if (data.type === 'GET_VERSION') {
    const reply = { type: 'VERSION', version: VERSION, cache: CACHE };
    if (event.ports && event.ports[0]) event.ports[0].postMessage(reply);
    else if (event.source) event.source.postMessage(reply);
  }
});

/* Abrir o jogo: sempre a página da versão em cache (consistente com os scripts e estilos dessa versão).
 * Se por algum motivo ela não estiver no cache, tenta a rede; sem rede, mostra offline.html. */
async function handleNavigation(request) {
  const cache = await caches.open(CACHE);
  const hit = (await cache.match('index.html')) || (await cache.match('./'));
  if (hit) return clean(hit);
  try {
    const res = await fetch(request);
    if (cacheable(res)) cache.put('index.html', res.clone()).catch(() => {});
    return res;
  } catch (err) {
    return (await cache.match('offline.html')) || Response.error();
  }
}

/* Demais arquivos: cache primeiro; se faltar, rede (e guarda se a resposta for válida). */
async function handleAsset(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  try {
    const res = await fetch(request);
    if (cacheable(res)) cache.put(request, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    return Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(request.mode === 'navigate' ? handleNavigation(request) : handleAsset(request));
});
