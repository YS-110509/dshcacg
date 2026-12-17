/*
 * 大上海萌资讯 · Service Worker
 *
 * 生产环境：
 *   - 预缓存应用外壳与离线页
 *   - 页面导航：网络优先，成功时写入缓存，离线时回退到已访问页面或离线页
 *   - 静态资源：缓存优先
 * 开发环境（通过 /sw.js?mode=dev 注册）：
 *   - 不缓存资源，只提供离线兜底，避免干扰 Vite HMR
 */

const SW_VERSION = "2026-12-18-1";
const CACHE_PREFIX = "dshmoe-";
const CACHE_NAME = `${CACHE_PREFIX}${SW_VERSION}`;
const OFFLINE_URL = "/offline.html";
const DEV_MODE =
	new URL(self.location.href).searchParams.get("mode") === "dev";

const PRECACHE_URLS = [
	"/",
	OFFLINE_URL,
	"/manifest.json",
	"/icon-192.png",
	"/icon-512.png",
];

self.addEventListener("install", (event) => {
	self.skipWaiting();

	if (!DEV_MODE) {
		event.waitUntil(
			caches
				.open(CACHE_NAME)
				.then((cache) => cache.addAll(PRECACHE_URLS)),
		);
	}
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		(async () => {
			const keys = await caches.keys();
			await Promise.all(
				keys
					.filter(
						(key) =>
							key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME,
					)
					.map((key) => caches.delete(key)),
			);
			await self.clients.claim();
		})(),
	);
});

self.addEventListener("fetch", (event) => {
	const request = event.request;
	if (request.method !== "GET") return;

	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;
	if (request.headers.has("range")) return;
	if (url.pathname === "/sw.js") return;

	const isNavigation =
		request.mode === "navigate" ||
		(request.headers.get("accept") || "").includes("text/html");

	if (DEV_MODE) {
		if (isNavigation) {
			event.respondWith(
				fetch(request).catch(() => createInlineOfflineResponse()),
			);
		}
		return;
	}

	if (isNavigation) {
		event.respondWith(handleNavigationRequest(request));
		return;
	}

	if (isCacheableAsset(url, request)) {
		event.respondWith(handleAssetRequest(request));
	}
});

function isCacheableAsset(url, request) {
	if (url.pathname.startsWith("/assets/music/")) return false;
	if (url.pathname.startsWith("/pagefind/")) return false;
	if (url.pathname.startsWith("/api/")) return false;

	if (
		["style", "script", "image", "font", "manifest"].includes(
			request.destination,
		)
	) {
		return true;
	}

	return /\.(?:css|js|mjs|png|jpe?g|webp|avif|gif|svg|ico|woff2?|ttf|otf|json|xml)$/i.test(
		url.pathname,
	);
}

async function handleNavigationRequest(request) {
	const cache = await caches.open(CACHE_NAME);

	try {
		const response = await fetch(request);
		if (response.ok && !response.redirected) {
			await cache.put(request, response.clone());
		}
		return response;
	} catch {
		const cachedPage = await cache.match(request, {
			ignoreSearch: true,
		});
		if (cachedPage) return cachedPage;

		const offlinePage = await cache.match(OFFLINE_URL);
		if (offlinePage) return offlinePage;

		return createInlineOfflineResponse();
	}
}

async function handleAssetRequest(request) {
	const cache = await caches.open(CACHE_NAME);
	const cached = await cache.match(request);
	if (cached) return cached;

	try {
		const response = await fetch(request);
		if (
			response.ok &&
			response.type === "basic" &&
			!response.redirected
		) {
			await cache.put(request, response.clone());
		}
		return response;
	} catch {
		return Response.error();
	}
}

function createInlineOfflineResponse() {
	return new Response(
		'<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>离线 · 大上海萌资讯</title></head><body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#eef8fd;color:#123244;text-align:center"><div><h1>网络好像开小差了</h1><p>请检查网络连接后重试。</p><a href="/" style="color:#0f7bb0">回到首页</a></div></body></html>',
		{
			status: 503,
			headers: {
				"Content-Type": "text/html; charset=utf-8",
				"Cache-Control": "no-store",
			},
		},
	);
}
