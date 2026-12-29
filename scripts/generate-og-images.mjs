import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const BLOG_DIR = path.resolve('src/content/blog');
const UPLOADS_DIR = path.resolve('public/uploads');
const OG_DIR = path.resolve('public/og');
const LOGO_PATH = path.resolve('public/logo-horizontal.png');

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;
const MAX_BYTES = 220 * 1024; // WhatsApp 300 KB sınırı altında güvenli pay (220 KB)

function toOgFilename(heroImagePath) {
	const clean = String(heroImagePath || '').split('?')[0].split('#')[0].trim();
	const base = clean.split('/').pop() || '';
	if (!base) return null;
	const safe = base
		.replace(/[^a-zA-Z0-9_-]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.toLowerCase();
	return safe ? `${safe}.jpg` : null;
}

function collectHeroImages() {
	const images = new Set();
	if (!fs.existsSync(BLOG_DIR)) return images;
	const files = fs.readdirSync(BLOG_DIR).filter((f) => f.endsWith('.md') || f.endsWith('.mdx'));
	for (const file of files) {
		const raw = fs.readFileSync(path.join(BLOG_DIR, file), 'utf8');
		const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
		if (!fmMatch) continue;
		const heroMatch = fmMatch[1].match(/^heroImage:\s*["']?([^"'\r\n]+)["']?/m);
		if (heroMatch && heroMatch[1]) {
			const val = heroMatch[1].trim();
			if (val.startsWith('/uploads/') || val.startsWith('uploads/')) {
				images.add(val.startsWith('/') ? val : `/${val}`);
			}
		}
	}
	return images;
}

async function renderOptimizedJpeg(inputPath, outputPath) {
	// Kaliteyi kademeli düşürerek tüm OG görsellerini kesin olarak < 220 KB tut
	const qualities = [80, 72, 64, 56, 48];
	let lastBuf = null;
	for (const quality of qualities) {
		const buf = await sharp(inputPath)
			.rotate()
			.resize(OG_WIDTH, OG_HEIGHT, { fit: 'cover', position: 'centre' })
			.flatten({ background: '#ffffff' })
			.jpeg({ quality, mozjpeg: true, progressive: true })
			.toBuffer();
		lastBuf = buf;
		if (buf.length <= MAX_BYTES) {
			fs.writeFileSync(outputPath, buf);
			return buf.length;
		}
	}
	if (lastBuf) {
		fs.writeFileSync(outputPath, lastBuf);
		return lastBuf.length;
	}
	return 0;
}

async function generateDefaultOg() {
	const outPath = path.join(OG_DIR, 'default.jpg');
	const bgSvg = Buffer.from(`
		<svg width="${OG_WIDTH}" height="${OG_HEIGHT}" xmlns="http://www.w3.org/2000/svg">
			<rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="#fbfbfa"/>
			<rect x="0" y="0" width="${OG_WIDTH}" height="14" fill="#1f9a77"/>
			<rect x="0" y="${OG_HEIGHT - 14}" width="${OG_WIDTH}" height="14" fill="#4c1eb2"/>
			<text x="600" y="450" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="34" font-weight="700" fill="#0f172a">Haberden Veri, Veriden Haber</text>
			<text x="600" y="500" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="24" fill="#475569">Kanita Dayali Bagimsiz Arastirmaci Gazetecilik • hepsiveri.com</text>
		</svg>
	`);

	const composites = [];
	if (fs.existsSync(LOGO_PATH)) {
		const logoBuf = await sharp(LOGO_PATH)
			.resize({ width: 460, height: 180, fit: 'inside' })
			.toBuffer();
		composites.push({ input: logoBuf, top: 170, left: 370 });
	}

	const buf = await sharp(bgSvg)
		.composite(composites)
		.jpeg({ quality: 82, mozjpeg: true, progressive: true })
		.toBuffer();
	fs.writeFileSync(outPath, buf);
}

async function run() {
	fs.mkdirSync(OG_DIR, { recursive: true });
	await generateDefaultOg();

	const heroImages = [...collectHeroImages()];
	let created = 0;
	let skipped = 0;
	let failed = 0;

	const CONCURRENCY = 8;
	let idx = 0;

	async function worker() {
		while (idx < heroImages.length) {
			const heroPath = heroImages[idx++];
			const ogName = toOgFilename(heroPath);
			if (!ogName) continue;

			const srcFile = path.join(UPLOADS_DIR, path.basename(heroPath.split('?')[0]));
			if (!fs.existsSync(srcFile)) continue;

			const outFile = path.join(OG_DIR, ogName);
			try {
				if (fs.existsSync(outFile)) {
					const srcStat = fs.statSync(srcFile);
					const outStat = fs.statSync(outFile);
					if (outStat.mtimeMs >= srcStat.mtimeMs && outStat.size > 0 && outStat.size <= MAX_BYTES) {
						skipped++;
						continue;
					}
				}
				await renderOptimizedJpeg(srcFile, outFile);
				created++;
			} catch (err) {
				failed++;
				console.warn(`[og-images] Atlandı (${path.basename(srcFile)}):`, err.message);
			}
		}
	}

	await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
	console.log(
		`[og-images] Hazır: ${created} yeni üretildi, ${skipped} önbellekten korundu${failed ? `, ${failed} hatalı` : ''}.`
	);
}

run().catch((err) => {
	console.error('[og-images] Hata:', err);
	process.exit(1);
});
