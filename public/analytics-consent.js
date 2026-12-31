// GA4 Basic Consent Mode: do not fetch Google’s tag (even for consent pings)
// unless this browser has saved a current, explicit opt-in.
(() => {
	'use strict';
	const ui = document.getElementById('hv-consent-ui');
	if (!ui || document.getElementById('hv-consent-panel')) return;

	const id = 'G-4XPWKL4H6N';
	const disable = 'ga-disable-' + id;
	const key = 'hv:analytics:v1';
	const lifetime = 180 * 24 * 60 * 60 * 1000;
	const production = ['hepsiveri.com', 'www.hepsiveri.com'].includes(location.hostname);
	const en = document.documentElement.lang.toLowerCase().startsWith('en');
	const panel = ui.content.querySelector('#hv-consent-panel');
	const settings = ui.content.querySelector('#hv-consent-settings');
	const accept = panel.querySelector('#hv-consent-accept');
	const reject = panel.querySelector('#hv-consent-reject');
	const dismiss = panel.querySelector('#hv-consent-close');
	const status = panel.querySelector('#hv-consent-status');
	let openedFromSettings = false;
	let keepChoice = false;
	let tag = null;
	let timer;
	window[disable] = true;

	if (en) {
		settings.textContent = 'Cookie settings';
		dismiss.setAttribute('aria-label', 'Close');
		panel.querySelector('#hv-consent-title').textContent = 'Analytics cookies';
		panel.querySelector('#hv-consent-copy').textContent =
			'With your permission, we use Google Analytics cookies to measure readership. Google may process visit data outside Türkiye. You can read everything if you decline.';
		panel.querySelector('#hv-consent-details').textContent = 'Cookie policy (TR)';
		panel.querySelector('#hv-consent-notice').textContent = 'Privacy notice (TR)';
	}
	document.body.prepend(panel);
	(document.querySelector('.footer-bottom-inner, .bio-footer') || document.body).append(settings);

	function readChoice() {
		try {
			const saved = JSON.parse(localStorage.getItem(key));
			if (!saved) return null;
			const remaining = saved.expires - Date.now();
			if (typeof saved.allowed === 'boolean' && Number.isSafeInteger(saved.expires) &&
				remaining > 0 && remaining <= lifetime) return saved;
			localStorage.removeItem(key);
		} catch { /* Storage unavailable or malformed: stay off. */ }
		return null;
	}

	function startAnalytics(expires) {
		if (!production || tag) return;
		window[disable] = false;
		window.dataLayer = window.dataLayer || [];
		window.gtag = function () { window.dataLayer.push(arguments); };
		window.gtag('consent', 'default', {
			analytics_storage: 'denied', ad_storage: 'denied',
			ad_user_data: 'denied', ad_personalization: 'denied'
		});
		window.gtag('consent', 'update', { analytics_storage: 'granted' });
		window.gtag('js', new Date());
		window.gtag('config', id, {
			allow_google_signals: false,
			allow_ad_personalization_signals: false,
			cookie_expires: Math.max(1, Math.floor((expires - Date.now()) / 1000)),
			cookie_update: false
		});
		tag = document.createElement('script');
		tag.async = true;
		tag.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
		document.head.append(tag);
	}

	function stopAnalytics(reload) {
		// Disable before pagehide. Do not send a denied-mode event to Google.
		window[disable] = true;
		tag?.remove();
		try {
			for (const entry of document.cookie.split(';')) {
				const name = entry.split('=')[0].trim();
				if (!['_ga', '_ga_4XPWKL4H6N', '_gid', '_gat', '_gat_gtag_G_4XPWKL4H6N'].includes(name)) continue;
				const clear = name + '=; Max-Age=0; Path=/; SameSite=Lax';
				document.cookie = clear;
				if (production) {
					document.cookie = clear + '; Domain=' + location.hostname;
					document.cookie = clear + '; Domain=hepsiveri.com';
				}
			}
		} catch { /* Browser cookie restrictions. */ }
		// A loaded script cannot be unloaded by removing its element alone.
		if (tag && reload) location.reload();
	}

	function show(open) {
		panel.hidden = !open;
		settings.setAttribute('aria-expanded', String(open));
		if (!open && openedFromSettings) {
			openedFromSettings = false;
			settings.focus({ preventScroll: true });
		}
	}

	function sync() {
		const choice = readChoice();
		clearTimeout(timer);
		if (choice) {
			// setTimeout cannot safely represent the full six months.
			timer = setTimeout(sync, Math.min(2_000_000_000, choice.expires - Date.now()));
		}
		keepChoice = Boolean(choice?.allowed);
		status.textContent = !choice ? '' : choice.allowed
			? (en ? 'Analytics allowed.' : 'İstatistik izniniz açık.')
			: (en ? 'Analytics declined.' : 'İstatistik izniniz kapalı.');
		reject.textContent = choice?.allowed
			? (en ? 'Withdraw consent' : 'İzni geri çek')
			: (en ? 'Decline' : 'Reddet');
		accept.textContent = choice?.allowed
			? (en ? 'Keep choice' : 'Tercihi koru')
			: (en ? 'Accept' : 'Kabul et');
		show(!choice);
		if (choice?.allowed) startAnalytics(choice.expires);
		else stopAnalytics(true);
	}

	function choose(allowed) {
		if (!allowed) window[disable] = true;
		try {
			localStorage.setItem(key, JSON.stringify({ allowed, expires: Date.now() + lifetime }));
			if (readChoice()?.allowed !== allowed) throw new Error('Preference not saved');
		} catch {
			// Never start on a failed grant; try to clear a stale opt-in on revocation.
			let cleared = false;
			try {
				localStorage.removeItem(key);
				cleared = localStorage.getItem(key) === null;
			} catch { /* Unavailable. */ }
			stopAnalytics(cleared);
			keepChoice = false;
			reject.textContent = en ? 'Decline' : 'Reddet';
			accept.textContent = en ? 'Accept' : 'Kabul et';
			accept.disabled = Boolean(tag);
			status.textContent = en
				? 'Could not save this choice. Analytics is off on this page.'
				: 'Tercih kaydedilemedi. Bu sayfada istatistik ölçümü kapalı.';
			return;
		}
		sync();
	}

	settings.addEventListener('click', () => {
		openedFromSettings = true;
		show(true);
		panel.focus({ preventScroll: true });
	});
	dismiss.addEventListener('click', () => show(false));
	panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') show(false); });
	reject.addEventListener('click', () => choose(false));
	accept.addEventListener('click', () => {
		if (keepChoice) show(false);
		else choose(true);
	});
	window.addEventListener('storage', e => { if (!e.key || e.key === key) sync(); });
	window.addEventListener('pageshow', e => { if (e.persisted) sync(); });
	sync();
})();
