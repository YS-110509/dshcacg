<script lang="ts">
	/**
	 * Local Icon component for Svelte
	 * Uses icons from @iconify-json packages installed locally - no CDN required
	 */
	interface Props {
		icon: string;
		class?: string;
	}

	const { icon, class: className = "" }: Props = $props();

	const iconSetMap: Record<string, string> = {
		"material-symbols": "@iconify-json/material-symbols",
		"material-symbols-outlined": "@iconify-json/material-symbols",
		mdi: "@iconify-json/mdi",
		"fa7-solid": "@iconify-json/fa7-solid",
		"fa7-regular": "@iconify-json/fa7-regular",
		"fa7-brands": "@iconify-json/fa7-brands",
		"simple-icons": "@iconify-json/simple-icons",
	};

	let svgContent = $state("");
	const [collection, name] = $derived(
		icon.includes(":") ? icon.split(":") : ["mdi", icon],
	);

	$effect(() => {
		const packageName = iconSetMap[collection];
		const iconName = name;
		const iconClass = className;
		const iconLabel = icon;

		if (!packageName) {
			svgContent = "";
			return;
		}

		let cancelled = false;

		(async () => {
			try {
				const iconsData = await import(
					/* @vite-ignore */ `${packageName}/icons.json`
				);
				if (cancelled) {
					return;
				}

				const icons = iconsData.icons || {};
				const iconData = icons[iconName];

				if (iconData?.body) {
					const viewBox = iconData.viewBox || "0 0 24 24";
					svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" class="${iconClass}">${iconData.body}</svg>`;
				} else {
					svgContent = "";
				}
			} catch (e) {
				if (!cancelled) {
					console.warn(
						`Failed to load icon ${iconLabel} from ${packageName}:`,
						e,
					);
				}
			}
		})();

		return () => {
			cancelled = true;
		};
	});
</script>

{#if svgContent}
	{@html svgContent}
{:else}
	<span class={className}>●</span>
{/if}
