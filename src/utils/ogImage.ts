import fs from 'node:fs';
import path from 'node:path';

export function toOgFilename(heroImagePath?: string): string | null {
	if (!heroImagePath) return null;
	const clean = String(heroImagePath).split('?')[0].split('#')[0].trim();
	const base = clean.split('/').pop() || '';
	if (!base) return null;
	const safe = base
		.replace(/[^a-zA-Z0-9_-]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.toLowerCase();
	return safe ? `${safe}.jpg` : null;
}

export function resolveSocialImageUrl(
	image: string | { src: string } | undefined,
	siteOrigin = 'https://hepsiveri.com'
): { url: string; width?: number; height?: number; type: string } {
	const origin = siteOrigin.replace(/\/+$/, '');

	if (typeof image === 'string' && image.trim()) {
		const trimmed = image.trim();
		if (trimmed.startsWith('/uploads/') || trimmed.startsWith('uploads/')) {
			const ogFile = toOgFilename(trimmed);
			if (ogFile && fs.existsSync(path.resolve('public/og', ogFile))) {
				return {
					url: `${origin}/og/${ogFile}`,
					width: 1200,
					height: 630,
					type: 'image/jpeg',
				};
			}
		}
		if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
			return { url: trimmed, type: 'image/jpeg' };
		}
		return {
			url: new URL(trimmed, origin).href,
			type: trimmed.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg',
		};
	}

	if (image && typeof image === 'object' && 'src' in image && image.src) {
		return {
			url: new URL(image.src, origin).href,
			type: 'image/jpeg',
		};
	}

	if (fs.existsSync(path.resolve('public/og/default.jpg'))) {
		return {
			url: `${origin}/og/default.jpg`,
			width: 1200,
			height: 630,
			type: 'image/jpeg',
		};
	}

	return {
		url: `${origin}/logo-horizontal.png`,
		width: 569,
		height: 222,
		type: 'image/png',
	};
}
