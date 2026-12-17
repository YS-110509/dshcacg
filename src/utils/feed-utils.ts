import type { ImageMetadata } from "astro";
import { getImage } from "astro:assets";

export type FeedPost = {
	id: string;
	filePath?: string;
};

type ImageModule = { default: ImageMetadata };
type ImagesGlob = Record<string, () => Promise<ImageModule>>;

/**
 * Resolve a post's directory relative to `src/content/posts`.
 *
 * Astro 6's glob loader no longer includes `/index.md` in `post.id`, so the
 * source file path is needed to locate images referenced relative to the
 * markdown file.
 */
export function getPostAssetDir(post: FeedPost): string {
	const marker = "src/content/posts/";
	const filePath = post.filePath?.replace(/\\/g, "/");
	if (filePath) {
		const markerIndex = filePath.indexOf(marker);
		if (markerIndex !== -1) {
			const relative = filePath.slice(markerIndex + marker.length);
			const lastSlash = relative.lastIndexOf("/");
			return lastSlash === -1 ? "" : relative.slice(0, lastSlash);
		}
	}

	const id = post.id.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
	return id.replace(/\/index\.md$/, "").replace(/\.md$/, "");
}

function normalizeImportPath(path: string): string | null {
	const segments: string[] = [];
	for (const segment of path.split("/")) {
		if (!segment || segment === ".") {
			continue;
		}
		if (segment === "..") {
			if (segments.length === 0) {
				return null;
			}
			segments.pop();
		} else {
			segments.push(segment);
		}
	}
	return `/${segments.join("/")}`;
}

function getImageImportCandidates(src: string, post: FeedPost): string[] {
	const postDir = getPostAssetDir(post);
	const base = postDir
		? `/src/content/posts/${postDir}`
		: "/src/content/posts";
	const candidates = new Set<string>();

	const resolved = normalizeImportPath(`${base}/${src}`);
	if (resolved) {
		candidates.add(resolved);
	}

	if (src.startsWith("../")) {
		// Backwards compatibility: ../assets/... used to be resolved from
		// /src/content directly.
		const legacy = normalizeImportPath(
			`/src/content/${src.replace(/^\.\.\//, "")}`,
		);
		if (legacy) {
			candidates.add(legacy);
		}
	} else {
		// Backwards compatibility for older post ids that pointed directly at
		// files under /src/content/posts.
		const legacy = normalizeImportPath(
			`/src/content/posts/${src.replace(/^\.\//, "")}`,
		);
		if (legacy) {
			candidates.add(legacy);
		}
	}

	return [...candidates];
}

/**
 * Convert a markdown image src into a feed-friendly absolute URL.
 *
 * Relative images are resolved against the post's real source directory,
 * optimized via Astro's image service and converted to an absolute URL.
 * Remote URLs are returned untouched; site-relative URLs are made absolute.
 */
export async function resolveFeedImageSrc(
	src: string,
	post: FeedPost,
	site: URL,
	imagesGlob: ImagesGlob,
): Promise<string> {
	if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(src) || src.startsWith("data:")) {
		return src;
	}
	if (src.startsWith("/")) {
		return new URL(src, site).href;
	}

	const candidates = getImageImportCandidates(src, post);
	for (const importPath of candidates) {
		const loader = imagesGlob[importPath];
		if (!loader) {
			continue;
		}
		const imageMod = (await loader()).default;
		const optimizedImg = await getImage({ src: imageMod });
		return new URL(optimizedImg.src, site).href;
	}

	console.log(
		`Failed to load image: ${candidates[0] ?? src} for post: ${post.id}`,
	);
	return src;
}
