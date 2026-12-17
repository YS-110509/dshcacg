/**
 * PWA 安装引导与 Service Worker 注册。
 *
 * beforeinstallprompt 事件通常比按钮脚本更早触发，因此由
 * Layout.astro 头部的内联脚本先行捕获。本模块负责：
 * 1. 注册 Service Worker（生产环境缓存离线资源，开发环境直连网络）
 * 2. 处理“安装 萌资讯App”按钮的点击、状态展示与降级指引
 * 3. 在 Swup 无刷新跳转后恢复按钮状态
 */

const PWA_BUTTON_ID = "installAppBtn";
const PWA_STATUS_ID = "pwaInstallStatus";

const ownsPromptListeners = !window.__pwaInstall;
const pwaState: PwaInstallState =
	window.__pwaInstall ??
	(window.__pwaInstall = { promptEvent: null, installed: false });

const userAgent = window.navigator.userAgent;
const isAppleMobile =
	/iPad|iPhone|iPod/i.test(userAgent) ||
	(/Macintosh/i.test(userAgent) && window.navigator.maxTouchPoints > 1);
const isMobileDevice = /Mobi|Android|iPhone|iPad|iPod|HarmonyOS/i.test(
	userAgent,
);

function isStandaloneDisplay(): boolean {
	return (
		window.matchMedia("(display-mode: standalone)").matches ||
		window.matchMedia("(display-mode: minimal-ui)").matches ||
		(window.navigator as Navigator & { standalone?: boolean })
			.standalone === true
	);
}

function getInstallButton(): HTMLButtonElement | null {
	const element = document.getElementById(PWA_BUTTON_ID);
	return element instanceof HTMLButtonElement ? element : null;
}

function setInstallButtonEnabled(
	button: HTMLButtonElement,
	enabled: boolean,
): void {
	button.disabled = !enabled;
	button.style.opacity = enabled ? "1" : "0.65";
	button.style.cursor = enabled ? "pointer" : "default";
}

function syncInstallUI(message?: string): void {
	const button = getInstallButton();
	const status = document.getElementById(PWA_STATUS_ID);
	if (!button) return;

	if (pwaState.installed || isStandaloneDisplay()) {
		button.textContent = "已安装 萌资讯App";
		setInstallButtonEnabled(button, false);
		if (status) {
			status.textContent = "已安装，可从桌面图标以独立窗口启动";
			status.style.color = "#1A9CD4";
		}
		return;
	}

	button.textContent = "安装 萌资讯App";
	setInstallButtonEnabled(button, true);
	if (!status) return;

	status.style.color = "";
	if (message) {
		status.textContent = message;
	} else if (!window.isSecureContext) {
		status.textContent = "需要在 HTTPS 环境下才能安装应用";
	} else if (pwaState.promptEvent) {
		status.textContent = "点击按钮即可安装到桌面，离线也能打开";
	} else if (isAppleMobile) {
		status.textContent = "iPhone / iPad 请按下方指引添加到主屏幕";
	} else if (isMobileDevice) {
		status.textContent = "适用于 Android / HarmonyOS 等支持 PWA 的浏览器";
	} else {
		status.textContent = "适用于 Chrome / Edge 等支持 PWA 的浏览器";
	}
}

function showManualInstallGuide(): void {
	if (isAppleMobile) {
		window.alert(
			"📱 iPhone / iPad 请按以下步骤添加到主屏幕：\n\n" +
				"1. 点击 Safari 底部的“分享”按钮（方框 + 向上箭头）\n" +
				"2. 向下滑动并选择“添加到主屏幕”\n" +
				"3. 点击“添加”，桌面会出现“大上海萌资讯”图标\n\n" +
				"安装后点击图标即可全屏浏览。",
		);
		return;
	}

	if (isMobileDevice) {
		window.alert(
			"📱 当前浏览器不支持一键安装，请手动操作：\n\n" +
				"1. 点击浏览器菜单（⋮ 或“更多”）\n" +
				"2. 选择“安装应用”或“添加到主屏幕”\n" +
				"3. 按提示完成安装\n\n" +
				"安装后桌面会出现“大上海萌资讯”图标。",
		);
		return;
	}

	window.alert(
		"🖥️ 桌面浏览器安装方法：\n\n" +
			"• Chrome / Edge：点击地址栏右侧的安装图标，或在菜单中找到“安装 大上海萌资讯”\n" +
			"• Firefox：请使用 Chrome / Edge 安装\n\n" +
			"安装后可像原生应用一样从桌面或开始菜单启动。",
	);
}

async function handleInstallClick(event: Event): Promise<void> {
	const target = event.target;
	if (!(target instanceof Element)) return;

	const button = target.closest<HTMLButtonElement>(`#${PWA_BUTTON_ID}`);
	if (!button) return;

	event.preventDefault();
	if (pwaState.installed || isStandaloneDisplay() || button.disabled) {
		return;
	}

	const promptEvent = pwaState.promptEvent;
	if (!promptEvent) {
		showManualInstallGuide();
		return;
	}

	pwaState.promptEvent = null;
	setInstallButtonEnabled(button, false);
	const status = document.getElementById(PWA_STATUS_ID);
	if (status) status.textContent = "正在打开浏览器安装提示…";

	try {
		await promptEvent.prompt();
		const choice = await promptEvent.userChoice;
		if (choice.outcome === "accepted") {
			pwaState.installed = true;
			window.dispatchEvent(new CustomEvent("pwa:installed"));
		} else {
			syncInstallUI(
				"已取消安装。可以再次点击按钮，或刷新页面后重试。",
			);
		}
	} catch (error) {
		console.warn("[PWA] 调用安装提示失败", error);
		syncInstallUI("安装提示打开失败，请按下方指引手动安装");
	}
}

function registerServiceWorker(): void {
	if (!("serviceWorker" in navigator) || !window.isSecureContext) return;

	const serviceWorkerUrl = import.meta.env.DEV
		? "/sw.js?mode=dev"
		: "/sw.js";

	void navigator.serviceWorker
		.register(serviceWorkerUrl, { scope: "/" })
		.catch((error) => {
			console.warn("[PWA] Service Worker 注册失败", error);
		});
}

function setupInstallUI(): void {
	document.addEventListener("click", (event) => {
		void handleInstallClick(event);
	});
	window.addEventListener("pwa:install-available", () => syncInstallUI());
	window.addEventListener("pwa:installed", () => syncInstallUI());
	document.addEventListener("swup:page:view", () => syncInstallUI());
	document.addEventListener("swup:contentReplaced", () => syncInstallUI());
	window.addEventListener("pageshow", () => syncInstallUI());
	window.addEventListener("appinstalled", () => {
		pwaState.installed = true;
		pwaState.promptEvent = null;
		syncInstallUI();
	});

	syncInstallUI();
	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", () => syncInstallUI(), {
			once: true,
		});
	}
}

if (ownsPromptListeners) {
	window.addEventListener("beforeinstallprompt", (event) => {
		const promptEvent = event as PwaInstallPromptEvent;
		promptEvent.preventDefault();
		pwaState.promptEvent = promptEvent;
		window.dispatchEvent(new CustomEvent("pwa:install-available"));
	});
}

setupInstallUI();

if (document.readyState === "complete") {
	registerServiceWorker();
} else {
	window.addEventListener("load", registerServiceWorker, { once: true });
}

export {};
