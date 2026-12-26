describe('Config editor smoke', () => {
	beforeEach(async () => {
		await browser.url('/');
		await browser.waitUntil(
			async () => {
				const readyState = await browser.execute(() => document.readyState);
				return readyState === 'complete';
			},
			{ timeout: 10000, timeoutMsg: 'Page did not load' },
		);
	});

	afterEach(async function () {
		if (this.currentTest && this.currentTest.state === 'failed') {
			console.log('\n=== Test failed - Browser will stay open for 30 seconds for debugging ===');
			console.log('Test:', this.currentTest.title);
			if (this.currentTest.err) {
				console.log('Error:', this.currentTest.err.message);
			}
			await browser.pause(30000);
		}
	});

	const CONFIG_EDITOR_LOAD = {
		clocks: [{ name: 'Tokyo', timezone: 'Asia/Tokyo' }],
		font: 'Courier, monospace',
		size: 14,
		color: '#fff',
		format: 'MM-DD ddd HH:mm',
		locale: 'en',
	};

	const setupConfigEditor = async () => {
		await browser.execute((configPayload) => {
			window.__configEditorSmokeTest = {
				saveCalls: [],
				closeCalls: 0,
			};

			window.__TAURI_INTERNALS__ = window.__TAURI_INTERNALS__ || {};
			window.__TAURI_INTERNALS__.metadata = {
				currentWindow: { label: 'config' },
				currentWebview: { label: 'config', windowLabel: 'config' },
			};
			window.__TAURI_INTERNALS__.transformCallback = function () {
				return Date.now() + Math.random();
			};
			window.__TAURI_INTERNALS__.invoke = async function (cmd, args) {
				if (cmd === 'config_editor_load') {
					return configPayload;
				}
				if (cmd === 'config_editor_save') {
					window.__configEditorSmokeTest.saveCalls.push(JSON.parse(JSON.stringify(args)));
					return;
				}
				if (cmd === 'plugin:window|close') {
					window.__configEditorSmokeTest.closeCalls += 1;
					return;
				}
				if (cmd === 'plugin:event|listen') {
					return Date.now();
				}
				if (cmd === 'plugin:event|unlisten') {
					return;
				}
				return null;
			};
		}, CONFIG_EDITOR_LOAD);

		const error = await browser.execute(async () => {
			try {
				document.documentElement.classList.add('config-editor');
				const mod = await import('/src/config_editor/config_editor.js');
				const mainElement = document.querySelector('#mclocks');
				await mod.configEditorEntry(mainElement);
				return null;
			} catch (e) {
				return e.message;
			}
		});
		if (error) {
			throw new Error(error);
		}

		await browser.waitUntil(
			async () => {
				const ready = await browser.execute(() => {
					const headings = [...document.querySelectorAll('#cfg-form h3')].map((el) => el.textContent);
					return headings.includes('Clocks') && headings.includes('Display');
				});
				return ready;
			},
			{ timeout: 10000, timeoutMsg: 'Config editor form did not load' },
		);
	};

	it('shows shell, loaded clock fields, and footer buttons', async () => {
		await setupConfigEditor();

		const view = await browser.execute(() => {
			const headings = [...document.querySelectorAll('#cfg-form h3')].map((el) => el.textContent);
			const nameInput = [...document.querySelectorAll('#cfg-form .field')].find((field) => {
				return field.querySelector('.k')?.textContent === 'name';
			})?.querySelector('input');
			const tzInput = [...document.querySelectorAll('#cfg-form .field')].find((field) => {
				return field.querySelector('.k')?.textContent?.startsWith('timezone');
			})?.querySelector('input');
			return {
				root: document.querySelector('#mclocks')?.classList.contains('cfg-root') ?? false,
				shell: !!document.querySelector('.cfg-shell'),
				headings,
				name: nameInput instanceof HTMLInputElement ? nameInput.value : null,
				timezone: tzInput instanceof HTMLInputElement ? tzInput.value : null,
				close: document.getElementById('cfg-close')?.textContent ?? null,
				save: document.getElementById('cfg-save')?.textContent ?? null,
				saveRestart: document.getElementById('cfg-save-restart')?.textContent ?? null,
			};
		});

		expect(view.root).toBe(true);
		expect(view.shell).toBe(true);
		expect(view.headings).toEqual(expect.arrayContaining([
			'Clocks',
			'Clock 1',
			'Display',
			'Clipboard History',
			'Web',
		]));
		expect(view.name).toBe('Tokyo');
		expect(view.timezone).toBe('Asia/Tokyo');
		expect(view.close).toBe('Close');
		expect(view.save).toBe('Save');
		expect(view.saveRestart).toBe('Save and restart');
	});

	it('saves the loaded config when Save is clicked', async () => {
		await setupConfigEditor();

		await browser.execute(() => {
			document.getElementById('cfg-save')?.click();
		});

		await browser.waitUntil(
			async () => {
				const calls = await browser.execute(() => window.__configEditorSmokeTest.saveCalls);
				return Array.isArray(calls) && calls.length === 1;
			},
			{ timeout: 5000, timeoutMsg: 'config_editor_save was not called' },
		);

		const saved = await browser.execute(() => window.__configEditorSmokeTest.saveCalls[0]);
		expect(saved.config.clocks[0].name).toBe('Tokyo');
		expect(saved.config.clocks[0].timezone).toBe('Asia/Tokyo');

		const status = await browser.execute(() => document.getElementById('cfg-status')?.textContent ?? '');
		expect(status).toContain('Saved');
	});
});
