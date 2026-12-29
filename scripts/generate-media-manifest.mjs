import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const UPLOADS_DIR = path.resolve('public/uploads');
const MANIFEST_PATH = path.resolve('public/admin/media-manifest.json');

// 1. Mevcut manifesti oku (eski WordPress arşiv tarihlerini korumak için)
let existingManifest = {};
if (fs.existsSync(MANIFEST_PATH)) {
	try {
		existingManifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
	} catch (err) {
		console.warn('[media-manifest] Mevcut manifest okunamadı, sıfırdan oluşturuluyor:', err.message);
	}
}

// 2. Tek bir git log çağrısıyla public/uploads altındaki dosyaların en son commit tarihlerini çıkar
const gitDates = {};
try {
	const rawLog = execSync(
		'git log --format="COMMIT_DATE:%cI" --name-only --diff-filter=AM -- public/uploads',
		{ encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }
	);
	let currentDate = null;
	for (const rawLine of rawLog.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line) continue;
		if (line.startsWith('COMMIT_DATE:')) {
			currentDate = line.slice('COMMIT_DATE:'.length).trim();
		} else if (currentDate && line.startsWith('public/uploads/')) {
			const fileName = path.basename(line);
			// git log en yeniden eskiye akar; ilk gördüğümüz tarih dosyanın en güncel eklenme/güncellenme tarihidir
			if (!gitDates[fileName]) {
				gitDates[fileName] = currentDate;
			}
		}
	}
} catch (err) {
	console.warn('[media-manifest] Git geçmişi okunamadı, dosya tarihleri kullanılacak:', err.message);
}

// 3. public/uploads klasöründeki tüm gerçek dosyaları tara
const diskFiles = fs.existsSync(UPLOADS_DIR)
	? fs.readdirSync(UPLOADS_DIR).filter((name) => {
			if (name.startsWith('.')) return false;
			const full = path.join(UPLOADS_DIR, name);
			return fs.statSync(full).isFile();
		})
	: [];

const nextManifest = {};
let newlyAdded = 0;

for (const fileName of diskFiles) {
	if (existingManifest[fileName]) {
		// Eski tarihsel kayıt zaten mevcutsa koru
		nextManifest[fileName] = existingManifest[fileName];
	} else if (gitDates[fileName]) {
		nextManifest[fileName] = gitDates[fileName];
		newlyAdded++;
	} else {
		const stat = fs.statSync(path.join(UPLOADS_DIR, fileName));
		nextManifest[fileName] = stat.mtime.toISOString();
		newlyAdded++;
	}
}

// 4. Manifesti en yeni tarihten en eskiye doğru sıralı JSON olarak kaydet
const sortedEntries = Object.entries(nextManifest).sort((a, b) => {
	const tA = new Date(a[1]).getTime() || 0;
	const tB = new Date(b[1]).getTime() || 0;
	if (tA !== tB) return tB - tA;
	return a[0].localeCompare(b[0]);
});

const sortedObj = Object.fromEntries(sortedEntries);
fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
fs.writeFileSync(MANIFEST_PATH, JSON.stringify(sortedObj, null, 2) + '\n', 'utf8');

console.log(
	`[media-manifest] Güncellendi: ${sortedEntries.length} medya dosyası (${newlyAdded} yeni dosya eklendi).`
);
