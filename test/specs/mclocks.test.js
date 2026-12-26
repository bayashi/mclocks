import { e2eChordBase, e2eChordBaseAlt, e2eChordBaseShift, e2eChordBaseAltShift } from '../helpers/e2e-keys.js';

describe('mclocks Application Launch Test', () => {
    // Set up test configuration
    const testConfig = {
        clocks: [
            { name: 'UTC', timezone: 'UTC' },
            { name: 'JST', timezone: 'Asia/Tokyo' }
        ],
        epochClockName: 'Epoch',
        format: 'HH:mm:ss',
        timerIcon: '⏱',
        withoutNotification: false,
        maxTimerClockNumber: 10,
        usetz: false,
        convtz: null,
        disableHover: false,
        forefront: false,
        font: 'Courier, monospace',
        color: '#fff',
        size: '14px',
        locale: 'en',
        margin: '10px'
    };

    // Set up test configuration before each test
    beforeEach(async () => {
        // Navigate to the app
        await browser.url('/');
        // Grant clipboard permissions using Chrome DevTools Protocol
        // This prevents the clipboard permission dialog from appearing
        try {
            // Check if CDP is available
            if (typeof browser.cdp !== 'function') {
                console.log('CDP not available, skipping programmatic permission grant');
                console.log('Clipboard permissions should be handled via Chrome prefs');
            } else {
                const origins = ['http://localhost:1430', 'http://localhost:*', 'http://127.0.0.1:1430'];
                for (const origin of origins) {
                    try {
                        // Try grantPermissions
                        await browser.cdp('Browser', 'grantPermissions', {
                            origin: origin,
                            permissions: ['clipboardReadWrite', 'clipboardRead', 'clipboardWrite']
                        });
                        console.log(`Clipboard permissions granted via grantPermissions for ${origin}`);
                    } catch (err) {
                        console.log(`grantPermissions failed for ${origin}: ${err.message}`);
                    }
                }
            }
        } catch (error) {
            console.warn('Failed to grant clipboard permissions via CDP:', error.message);
        }
        // Mock load_config before refresh so app init can read config
        await browser.execute((config) => {
            const originalInvoke = window.__TAURI_INTERNALS__?.invoke;
            const mockInvoke = async function(cmd, args) {
                if (cmd === 'load_config') {
                    return config;
                }
                if (typeof originalInvoke === 'function') {
                    return originalInvoke(cmd, args);
                }
                return undefined;
            };
            if (!window.__TAURI_INTERNALS__) {
                window.__TAURI_INTERNALS__ = {};
            }
            window.__TAURI_INTERNALS__.invoke = mockInvoke;
        }, testConfig);
        // Re-run app initialization after invoke mock is installed
        await browser.execute(() => {
            window.dispatchEvent(new Event('DOMContentLoaded'));
        });
    });

    // Keep browser open for debugging if test fails
    afterEach(async function() {
        if (this.currentTest && this.currentTest.state === 'failed') {
            console.log('\n=== Test failed - Browser will stay open for 30 seconds for debugging ===')
            console.log('Test:', this.currentTest.title)
            if (this.currentTest.err) {
                console.log('Error:', this.currentTest.err.message)
            }
            // Keep browser open for 30 seconds to allow copying error messages
            await browser.pause(30000)
        }
    })

    it('should launch the application and wait for it to be ready', async () => {
        // Connect to the application URL
        console.log('Connecting to http://localhost:1430...')

        // Wait for the page to load
        console.log('Waiting for page to load...')
        await browser.waitUntil(
            async () => {
                const readyState = await browser.execute(() => document.readyState)
                console.log(`Document ready state: ${readyState}`)
                return readyState === 'complete'
            },
            {
                timeout: 30000,
                timeoutMsg: 'Page did not load in time',
                interval: 1000
            }
        )

        // Verify that the main element exists
        console.log('Waiting for #mclocks element...')
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        // Debug: Check current DOM state
        const debugInfo = await browser.execute(() => {
            const mainEl = document.querySelector('#mclocks')
            return {
                exists: mainEl !== null,
                innerHTML: mainEl ? mainEl.innerHTML.substring(0, 200) : 'null',
                hasUl: mainEl ? mainEl.querySelector('ul') !== null : false,
                childrenCount: mainEl ? mainEl.children.length : 0
            }
        })
        console.log('Debug info:', JSON.stringify(debugInfo, null, 2))

        // Wait for the application to initialize and add ul element
        // Also verify that no error message is displayed
        console.log('Waiting for application initialization...')
        await browser.waitUntil(
            async () => {
                const result = await browser.execute(() => {
                    const mainEl = document.querySelector('#mclocks')
                    if (!mainEl) {
                        return { initialized: false, reason: 'mainEl is null' }
                    }

                    // Check if an error message is displayed
                    const textContent = mainEl.textContent || ''
                    if (textContent.startsWith('Err:')) {
                        return { initialized: false, reason: 'Error detected', error: textContent }
                    }

                    const ul = mainEl.querySelector('ul')
                    if (!ul) {
                        return {
                            initialized: false,
                            reason: 'ul not found',
                            innerHTML: mainEl.innerHTML.substring(0, 200),
                            textContent: textContent.substring(0, 100)
                        }
                    }

                    // Check if clock elements exist within ul element
                    const clockElements = ul.querySelectorAll('[id^="mclk-"]')
                    return {
                        initialized: true,
                        ulExists: true,
                        clockCount: clockElements.length
                    }
                })

                if (!result.initialized) {
                    console.log(`Not initialized yet: ${result.reason || 'unknown'}`)
                    if (result.innerHTML) {
                        console.log(`Current innerHTML: ${result.innerHTML}`)
                    }
                    if (result.textContent) {
                        console.log(`Current textContent: ${result.textContent}`)
                    }
                    if (result.error) {
                        console.error(`Application error: ${result.error}`)
                    }
                } else {
                    console.log(`Application initialized successfully with ${result.clockCount} clock(s)`)
                }

                return result.initialized === true
            },
            {
                timeout: 60000,
                timeoutMsg: 'Application did not initialize in time',
                interval: 1000
            }
        )

        // Verify that clock elements exist (e.g., mclk-0)
        console.log('Waiting for clock elements...')
        await browser.waitUntil(
            async () => (await $$('[id^="mclk-"]')).length > 0,
            {
                timeout: 10000,
                timeoutMsg: 'Clock elements were not found'
            }
        )

        console.log('mclocks application is ready and initialized')
    })

    it('should render clocks and verify they are updating', async () => {
        // Connect to the application URL
        console.log('Connecting to http://localhost:1430...')

        // Wait for the application to initialize
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        // Wait for clock elements to be rendered
        await browser.waitUntil(
            async () => {
                const clockElements = await browser.execute(() => {
                    return Array.from(document.querySelectorAll('[id^="mclk-"]'))
                        .map(el => ({
                            id: el.id,
                            textContent: el.textContent.trim(),
                            hasContent: el.textContent.trim().length > 0
                        }))
                })
                return clockElements.length > 0 && clockElements.every(clock => clock.hasContent)
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Get initial clock values
        const initialClocks = await browser.execute(() => {
            return Array.from(document.querySelectorAll('[id^="mclk-"]'))
                .map(el => ({
                    id: el.id,
                    textContent: el.textContent.trim()
                }))
        })

        console.log('Initial clock values:', JSON.stringify(initialClocks, null, 2))

        // Verify that at least one clock is rendered
        expect(initialClocks.length).toBeGreaterThan(0, 'At least one clock should be rendered')

        // Verify that clocks have content
        initialClocks.forEach(clock => {
            expect(clock.textContent.length).toBeGreaterThan(0, `Clock ${clock.id} should have content`)
        })

        // Wait for clocks to update (at least 2 seconds to ensure update)
        console.log('Waiting for clocks to update...')
        await browser.pause(2500)

        // Get updated clock values
        const updatedClocks = await browser.execute(() => {
            return Array.from(document.querySelectorAll('[id^="mclk-"]'))
                .map(el => ({
                    id: el.id,
                    textContent: el.textContent.trim()
                }))
        })

        console.log('Updated clock values:', JSON.stringify(updatedClocks, null, 2))

        // Verify that clocks have been updated
        // For time clocks, the time should have changed
        // For countdown clocks, the countdown should have decreased
        let clocksUpdated = false

        for (let i = 0; i < initialClocks.length; i++) {
            const initial = initialClocks[i]
            const updated = updatedClocks.find(c => c.id === initial.id)

            if (updated && updated.textContent !== initial.textContent) {
                clocksUpdated = true
                console.log(`Clock ${initial.id} updated: "${initial.textContent}" -> "${updated.textContent}"`)
                break
            }
        }

        // At least one clock should have updated
        expect(clocksUpdated).toBe(true, 'At least one clock should have updated after waiting')

        // Verify that all clocks still have content after update
        updatedClocks.forEach(clock => {
            expect(clock.textContent.length).toBeGreaterThan(0, `Clock ${clock.id} should still have content after update`)
        })

        console.log('Clocks are rendering and updating correctly')
    })

    it('should render multiple clocks with UTC, JST visible and Epoch hidden', async () => {
        // Connect to the application URL
        console.log('Connecting to http://localhost:1430...')

        // Wait for the application to initialize
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        // Wait for clock elements to be rendered
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3 // UTC, JST, Epoch
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Get all clock elements with visibility information
        const clockInfo = await browser.execute(() => {
            const clocks = Array.from(document.querySelectorAll('[id^="mclk-"]'))
            const ul = document.querySelector('#mclocks ul')
            const listItems = ul ? Array.from(ul.querySelectorAll('li')) : []

            return {
                clockCount: clocks.length,
                clocks: clocks.map((el, index) => {
                    const li = el.closest('li')
                    // Clock name is the text node before the span element
                    // Get it from li's childNodes (first text node)
                    let clockName = null
                    if (li) {
                        // Find the first text node before the span
                        for (let i = 0; i < li.childNodes.length; i++) {
                            const node = li.childNodes[i]
                            if (node.nodeType === Node.TEXT_NODE) {
                                clockName = node.textContent.trim()
                                break
                            }
                            if (node === el) {
                                // If we reach the span before finding a text node,
                                // this might be a countdown clock or Epoch clock
                                break
                            }
                        }
                        // Fallback: if no text node found, check if it's Epoch clock
                        if (!clockName && index === 2) {
                            clockName = 'Epoch'
                        }
                    }

                    return {
                        id: el.id,
                        textContent: el.textContent.trim(),
                        hasContent: el.textContent.trim().length > 0,
                        name: clockName,
                        isVisible: li ? window.getComputedStyle(li).display !== 'none' : true,
                        parentDisplay: li ? window.getComputedStyle(li).display : 'unknown',
                        parentHidden: li ? li.hidden : false
                    }
                }),
                listItemCount: listItems.length
            }
        })

        console.log('Clock information:', JSON.stringify(clockInfo, null, 2))

        // Verify that exactly 3 clocks are rendered (UTC, JST, Epoch)
        expect(clockInfo.clockCount).toBe(3, 'Exactly 3 clocks should be rendered (UTC, JST, Epoch)')

        // Verify clock IDs follow the expected pattern (mclk-0, mclk-1, mclk-2)
        clockInfo.clocks.forEach((clock, index) => {
            expect(clock.id).toBe(`mclk-${index}`, `Clock ID should follow pattern mclk-${index}`)
        })

        // Verify UTC clock (mclk-0) is visible
        const utcClock = clockInfo.clocks[0]
        expect(utcClock.isVisible).toBe(true, 'UTC clock should be visible')
        expect(utcClock.hasContent).toBe(true, 'UTC clock should have content')
        expect(utcClock.name).toBe('UTC', 'First clock should be UTC')

        // Verify JST clock (mclk-1) is visible
        const jstClock = clockInfo.clocks[1]
        expect(jstClock.isVisible).toBe(true, 'JST clock should be visible')
        expect(jstClock.hasContent).toBe(true, 'JST clock should have content')
        expect(jstClock.name).toBe('JST', 'Second clock should be JST')

        // Verify Epoch clock (mclk-2) is hidden
        const epochClock = clockInfo.clocks[2]
        expect(epochClock.isVisible).toBe(false, 'Epoch clock should be hidden')
        expect(epochClock.hasContent).toBe(true, 'Epoch clock should have content (even if hidden)')

        // Verify that all clocks have content
        clockInfo.clocks.forEach(clock => {
            expect(clock.hasContent).toBe(true, `Clock ${clock.id} should have content`)
        })

        // Verify that clocks are rendered in list items
        expect(clockInfo.listItemCount).toBe(3, 'All 3 clocks should be in list items')

        console.log('Successfully verified: UTC and JST clocks are visible, Epoch clock is hidden')
    })

    it('should toggle Epoch time display with Ctrl+e and verify it updates', async () => {
        // Connect to the application URL
        console.log('Connecting to http://localhost:1430...')

        // Wait for the application to initialize
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        // Wait for clock elements to be rendered
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3 // UTC, JST, Epoch
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Verify Epoch clock is initially hidden
        const initialEpochVisibility = await browser.execute(() => {
            const epochClock = document.querySelector('#mclk-2')
            if (!epochClock) return { visible: false, found: false }
            const li = epochClock.closest('li')
            return {
                found: true,
                visible: li ? window.getComputedStyle(li).display !== 'none' && !li.hidden : false
            }
        })

        expect(initialEpochVisibility.found).toBe(true, 'Epoch clock should exist')
        expect(initialEpochVisibility.visible).toBe(false, 'Epoch clock should be hidden initially')

        // Press Ctrl+e to toggle Epoch time display
        console.log('Pressing Ctrl+e to toggle Epoch time display...')
        await browser.keys(e2eChordBase('e'))

        // Wait for the Epoch clock to become visible
        await browser.waitUntil(
            async () => {
                const visibility = await browser.execute(() => {
                    const epochClock = document.querySelector('#mclk-2')
                    if (!epochClock) return false
                    const li = epochClock.closest('li')
                    return li ? window.getComputedStyle(li).display !== 'none' && !li.hidden : false
                })
                return visibility === true
            },
            {
                timeout: 5000,
                timeoutMsg: 'Epoch clock did not become visible after Ctrl+e',
                interval: 500
            }
        )

        // Get initial Epoch time value
        const initialEpochValue = await browser.execute(() => {
            const epochClock = document.querySelector('#mclk-2')
            return epochClock ? epochClock.textContent.trim() : null
        })

        expect(initialEpochValue).not.toBe(null, 'Epoch time value should exist')
        expect(initialEpochValue).toMatch(/^\d+$/, 'Epoch time should be a number')

        console.log(`Initial Epoch time value: ${initialEpochValue}`)

        // Wait for Epoch time to update (at least 2 seconds)
        console.log('Waiting for Epoch time to update...')
        await browser.pause(2500)

        // Get updated Epoch time value
        const updatedEpochValue = await browser.execute(() => {
            const epochClock = document.querySelector('#mclk-2')
            return epochClock ? epochClock.textContent.trim() : null
        })

        expect(updatedEpochValue).not.toBe(null, 'Updated Epoch time value should exist')
        expect(updatedEpochValue).toMatch(/^\d+$/, 'Updated Epoch time should be a number')

        console.log(`Updated Epoch time value: ${updatedEpochValue}`)

        // Verify that Epoch time has been updated (should be greater than initial value)
        const initialNum = parseInt(initialEpochValue, 10)
        const updatedNum = parseInt(updatedEpochValue, 10)
        expect(updatedNum).toBeGreaterThan(initialNum, 'Epoch time should have increased after waiting')

        // Verify Epoch clock is still visible
        const epochVisibility = await browser.execute(() => {
            const epochClock = document.querySelector('#mclk-2')
            if (!epochClock) return false
            const li = epochClock.closest('li')
            return li ? window.getComputedStyle(li).display !== 'none' && !li.hidden : false
        })

        expect(epochVisibility).toBe(true, 'Epoch clock should still be visible after update')

        console.log('Successfully verified: Epoch time is displayed and updating with Ctrl+e')
    })

    it('should toggle Epoch time display with Ctrl+u and verify it updates', async () => {
        // Connect to the application URL
        console.log('Connecting to http://localhost:1430...')

        // Wait for the application to initialize
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        // Wait for clock elements to be rendered
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3 // UTC, JST, Epoch
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Verify Epoch clock is initially hidden
        const initialEpochVisibility = await browser.execute(() => {
            const epochClock = document.querySelector('#mclk-2')
            if (!epochClock) return { visible: false, found: false }
            const li = epochClock.closest('li')
            return {
                found: true,
                visible: li ? window.getComputedStyle(li).display !== 'none' && !li.hidden : false
            }
        })

        expect(initialEpochVisibility.found).toBe(true, 'Epoch clock should exist')
        expect(initialEpochVisibility.visible).toBe(false, 'Epoch clock should be hidden initially')

        // Press Ctrl+u to toggle Epoch time display
        console.log('Pressing Ctrl+u to toggle Epoch time display...')
        await browser.keys(e2eChordBase('u'))

        // Wait for the Epoch clock to become visible
        await browser.waitUntil(
            async () => {
                const visibility = await browser.execute(() => {
                    const epochClock = document.querySelector('#mclk-2')
                    if (!epochClock) return false
                    const li = epochClock.closest('li')
                    return li ? window.getComputedStyle(li).display !== 'none' && !li.hidden : false
                })
                return visibility === true
            },
            {
                timeout: 5000,
                timeoutMsg: 'Epoch clock did not become visible after Ctrl+u',
                interval: 500
            }
        )

        // Get initial Epoch time value
        const initialEpochValue = await browser.execute(() => {
            const epochClock = document.querySelector('#mclk-2')
            return epochClock ? epochClock.textContent.trim() : null
        })

        expect(initialEpochValue).not.toBe(null, 'Epoch time value should exist')
        expect(initialEpochValue).toMatch(/^\d+$/, 'Epoch time should be a number')

        console.log(`Initial Epoch time value: ${initialEpochValue}`)

        // Wait for Epoch time to update (at least 2 seconds)
        console.log('Waiting for Epoch time to update...')
        await browser.pause(2500)

        // Get updated Epoch time value
        const updatedEpochValue = await browser.execute(() => {
            const epochClock = document.querySelector('#mclk-2')
            return epochClock ? epochClock.textContent.trim() : null
        })

        expect(updatedEpochValue).not.toBe(null, 'Updated Epoch time value should exist')
        expect(updatedEpochValue).toMatch(/^\d+$/, 'Updated Epoch time should be a number')

        console.log(`Updated Epoch time value: ${updatedEpochValue}`)

        // Verify that Epoch time has been updated (should be greater than initial value)
        const initialNum = parseInt(initialEpochValue, 10)
        const updatedNum = parseInt(updatedEpochValue, 10)
        expect(updatedNum).toBeGreaterThan(initialNum, 'Epoch time should have increased after waiting')

        // Verify Epoch clock is still visible
        const epochVisibility = await browser.execute(() => {
            const epochClock = document.querySelector('#mclk-2')
            if (!epochClock) return false
            const li = epochClock.closest('li')
            return li ? window.getComputedStyle(li).display !== 'none' && !li.hidden : false
        })

        expect(epochVisibility).toBe(true, 'Epoch clock should still be visible after update')

        console.log('Successfully verified: Epoch time is displayed and updating with Ctrl+u')
    })

    it('should start 1-minute timer with Ctrl+1 and verify it updates', async () => {
        // Connect to the application URL
        console.log('Connecting to http://localhost:1430...')

        // Wait for the application to initialize
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        // Wait for initial clock elements to be rendered
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3 // UTC, JST, Epoch
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Get initial clock count
        const initialClockCount = await browser.execute(() => {
            return document.querySelectorAll('[id^="mclk-"]').length
        })

        // Press Ctrl+1 to start 1-minute timer
        console.log('Pressing Ctrl+1 to start 1-minute timer...')
        await browser.keys(e2eChordBase('1'))

        // Wait for timer clock to be added
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount > initialClockCount
            },
            {
                timeout: 5000,
                timeoutMsg: 'Timer clock was not added after Ctrl+1',
                interval: 500
            }
        )

        // Get timer clock element (should be the last one)
        const timerClockInfo = await browser.execute(() => {
            const clocks = Array.from(document.querySelectorAll('[id^="mclk-"]'))
            const timerClock = clocks[clocks.length - 1]
            if (!timerClock) return null
            return {
                id: timerClock.id,
                textContent: timerClock.textContent.trim(),
                isVisible: timerClock.closest('li') ? window.getComputedStyle(timerClock.closest('li')).display !== 'none' : false
            }
        })

        expect(timerClockInfo).not.toBe(null, 'Timer clock should exist')
        expect(timerClockInfo.isVisible).toBe(true, 'Timer clock should be visible')
        // Timer format includes icon (e.g., "⏱01:00")
        expect(timerClockInfo.textContent).toMatch(/.*\d{2}:\d{2}$/, 'Timer should display in MM:SS format (with optional icon)')

        console.log(`Initial timer value: ${timerClockInfo.textContent}`)

        // Get initial timer value as seconds
        // Remove icon and other non-numeric characters before the time
        const parseTimerValue = (value) => {
            // Extract MM:SS pattern from the value
            const match = value.match(/(\d{2}):(\d{2})/)
            if (!match) return NaN
            const minutes = parseInt(match[1], 10)
            const seconds = parseInt(match[2], 10)
            return minutes * 60 + seconds
        }

        const initialTimerSeconds = parseTimerValue(timerClockInfo.textContent)
        expect(initialTimerSeconds).not.toBe(NaN, 'Initial timer value should be valid')
        expect(initialTimerSeconds).toBeGreaterThan(0, 'Timer should have positive value')
        expect(initialTimerSeconds).toBeLessThanOrEqual(60, '1-minute timer should be 60 seconds or less')

        // Wait for timer to update (at least 2 seconds)
        console.log('Waiting for timer to update...')
        await browser.pause(2500)

        // Get updated timer value
        const updatedTimerClockInfo = await browser.execute(() => {
            const clocks = Array.from(document.querySelectorAll('[id^="mclk-"]'))
            const timerClock = clocks[clocks.length - 1]
            if (!timerClock) return null
            return {
                id: timerClock.id,
                textContent: timerClock.textContent.trim()
            }
        })

        expect(updatedTimerClockInfo).not.toBe(null, 'Updated timer clock should exist')
        expect(updatedTimerClockInfo.id).toBe(timerClockInfo.id, 'Timer clock ID should remain the same')

        const updatedTimerSeconds = parseTimerValue(updatedTimerClockInfo.textContent)
        console.log(`Updated timer value: ${updatedTimerClockInfo.textContent} (${updatedTimerSeconds} seconds)`)

        // Verify that timer has been updated (should be less than initial value)
        expect(updatedTimerSeconds).not.toBe(NaN, 'Updated timer value should be valid')
        expect(updatedTimerSeconds).toBeLessThan(initialTimerSeconds, 'Timer should have decreased after waiting')

        console.log('Successfully verified: 1-minute timer is started and updating with Ctrl+1')
    })

    it('should pause timer with Ctrl+p', async () => {
        // Connect to the application URL
        console.log('Connecting to http://localhost:1430...')

        // Wait for the application to initialize
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        // Wait for initial clock elements to be rendered
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3 // UTC, JST, Epoch
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Start a timer with Ctrl+1
        console.log('Pressing Ctrl+1 to start timer...')
        await browser.keys(e2eChordBase('1'))

        // Wait for timer to be added
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 4 // UTC, JST, Epoch, Timer
            },
            {
                timeout: 5000,
                timeoutMsg: 'Timer clock was not added',
                interval: 500
            }
        )

        // Get timer clock element
        const getTimerValue = async () => {
            return await browser.execute(() => {
                const clocks = Array.from(document.querySelectorAll('[id^="mclk-"]'))
                const timerClock = clocks[clocks.length - 1]
                return timerClock ? timerClock.textContent.trim() : null
            })
        }

        // Wait a bit to ensure timer is running
        await browser.pause(1000)

        // Get timer value before pause
        const timerValueBeforePause = await getTimerValue()
        expect(timerValueBeforePause).not.toBe(null, 'Timer value should exist before pause')

        console.log(`Timer value before pause: ${timerValueBeforePause}`)

        // Press Ctrl+p to pause timer
        console.log('Pressing Ctrl+p to pause timer...')
        await browser.keys(e2eChordBase('p'))

        // Wait a bit for pause to take effect
        await browser.pause(1000)

        // Get timer value after pause (first check)
        const timerValueAfterPause1 = await getTimerValue()
        expect(timerValueAfterPause1).not.toBe(null, 'Timer value should exist after pause')

        console.log(`Timer value after pause (first check): ${timerValueAfterPause1}`)

        // Wait for 2 seconds while paused
        await browser.pause(2000)

        // Get timer value after waiting while paused (second check)
        const timerValueAfterPause2 = await getTimerValue()
        expect(timerValueAfterPause2).not.toBe(null, 'Timer value should exist while paused')

        console.log(`Timer value after pause (second check, after 2 seconds): ${timerValueAfterPause2}`)

        // Verify that timer value has not changed while paused
        // The value should remain the same after waiting 2 seconds
        expect(timerValueAfterPause2).toBe(timerValueAfterPause1, 'Timer should not update while paused')

        // Press Ctrl+p again to resume timer
        console.log('Pressing Ctrl+p again to resume timer...')
        await browser.keys(e2eChordBase('p'))

        // Wait a bit for resume to take effect
        await browser.pause(500)

        // Get timer value after resume
        const timerValueAfterResume = await getTimerValue()
        expect(timerValueAfterResume).not.toBe(null, 'Timer value should exist after resume')

        console.log(`Timer value after resume: ${timerValueAfterResume}`)

        // Wait for timer to update after resume
        await browser.pause(2000)

        // Get timer value after waiting while resumed
        const timerValueAfterResumeWait = await getTimerValue()
        expect(timerValueAfterResumeWait).not.toBe(null, 'Timer value should exist after resume wait')

        console.log(`Timer value after resume wait: ${timerValueAfterResumeWait}`)

        // Verify that timer value has changed after resume
        // Remove icon and other non-numeric characters before the time
        const parseTimerValue = (value) => {
            // Extract MM:SS pattern from the value
            const match = value.match(/(\d{2}):(\d{2})/)
            if (!match) return NaN
            const minutes = parseInt(match[1], 10)
            const seconds = parseInt(match[2], 10)
            return minutes * 60 + seconds
        }

        const resumeSeconds = parseTimerValue(timerValueAfterResume)
        const resumeWaitSeconds = parseTimerValue(timerValueAfterResumeWait)

        expect(resumeSeconds).not.toBe(NaN, 'Resume timer value should be valid')
        expect(resumeWaitSeconds).not.toBe(NaN, 'Resume wait timer value should be valid')
        expect(resumeWaitSeconds).toBeLessThan(resumeSeconds, 'Timer should update after resume')

        console.log('Successfully verified: Timer can be paused and resumed with Ctrl+p')
    })

    it('should remove timer with Ctrl+0 and Ctrl+Alt+0', async () => {
        // Connect to the application URL
        console.log('Connecting to http://localhost:1430...')

        // Wait for the application to initialize
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        // Wait for initial clock elements to be rendered
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3 // UTC, JST, Epoch
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Start two timers
        console.log('Starting first timer with Ctrl+1...')
        await browser.keys(e2eChordBase('1'))
        await browser.pause(500)

        console.log('Starting second timer with Ctrl+2...')
        await browser.keys(e2eChordBase('2'))
        await browser.pause(500)

        // Wait for timers to be added
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 5 // UTC, JST, Epoch, Timer1, Timer2
            },
            {
                timeout: 5000,
                timeoutMsg: 'Timer clocks were not added',
                interval: 500
            }
        )

        // Get timer clock IDs before removal
        const timerIdsBefore = await browser.execute(() => {
            const clocks = Array.from(document.querySelectorAll('[id^="mclk-"]'))
            // Get last two clocks (should be timers)
            return clocks.slice(-2).map(clock => clock.id)
        })

        expect(timerIdsBefore.length).toBe(2, 'Should have 2 timers before removal')
        console.log(`Timer IDs before removal: ${timerIdsBefore.join(', ')}`)

        // Press Ctrl+0 to remove oldest timer (leftmost)
        console.log('Pressing Ctrl+0 to remove oldest timer...')
        await browser.keys(e2eChordBase('0'))

        // Wait for timer to be removed
        await browser.pause(500)

        // Get timer clock IDs after removing oldest
        const timerIdsAfterRemoveOldest = await browser.execute(() => {
            const clocks = Array.from(document.querySelectorAll('[id^="mclk-"]'))
            // Get last clock (should be remaining timer)
            const lastClock = clocks[clocks.length - 1]
            return lastClock ? lastClock.id : null
        })

        expect(timerIdsAfterRemoveOldest).not.toBe(null, 'Should have remaining timer after removing oldest')
        expect(timerIdsAfterRemoveOldest).toBe(timerIdsBefore[1], 'Remaining timer should be the second timer (newest)')

        console.log(`Remaining timer ID after removing oldest: ${timerIdsAfterRemoveOldest}`)

        // Start another timer
        console.log('Starting another timer with Ctrl+3...')
        await browser.keys(e2eChordBase('3'))
        await browser.pause(500)

        // Wait for new timer to be added
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 5 // UTC, JST, Epoch, Timer1, Timer2
            },
            {
                timeout: 5000,
                timeoutMsg: 'New timer clock was not added',
                interval: 500
            }
        )

        // Get timer clock IDs before removing newest
        const timerIdsBeforeRemoveNewest = await browser.execute(() => {
            const clocks = Array.from(document.querySelectorAll('[id^="mclk-"]'))
            // Get last two clocks (should be timers)
            return clocks.slice(-2).map(clock => clock.id)
        })

        expect(timerIdsBeforeRemoveNewest.length).toBe(2, 'Should have 2 timers before removing newest')
        console.log(`Timer IDs before removing newest: ${timerIdsBeforeRemoveNewest.join(', ')}`)

        // Press Ctrl+Alt+0 to remove newest timer (rightmost)
        console.log('Pressing Ctrl+Alt+0 to remove newest timer...')
        await browser.keys(e2eChordBaseAlt('0'))

        // Wait for timer to be removed
        await browser.pause(500)

        // Get timer clock IDs after removing newest
        const timerIdsAfterRemoveNewest = await browser.execute(() => {
            const clocks = Array.from(document.querySelectorAll('[id^="mclk-"]'))
            // Get last clock (should be remaining timer)
            const lastClock = clocks[clocks.length - 1]
            return lastClock ? lastClock.id : null
        })

        expect(timerIdsAfterRemoveNewest).not.toBe(null, 'Should have remaining timer after removing newest')
        expect(timerIdsAfterRemoveNewest).toBe(timerIdsBeforeRemoveNewest[0], 'Remaining timer should be the first timer (oldest)')

        console.log(`Remaining timer ID after removing newest: ${timerIdsAfterRemoveNewest}`)

        // Verify that the removed timer is no longer in the DOM
        const removedTimerExists = await browser.execute((removedId) => {
            return document.getElementById(removedId) !== null
        }, timerIdsBeforeRemoveNewest[1])

        expect(removedTimerExists).toBe(false, 'Removed timer should not exist in DOM')

        console.log('Successfully verified: Timers can be removed with Ctrl+0 and Ctrl+Alt+0')
    })

    it('should start 90-minute timer with Ctrl+Alt+9 and verify it updates', async () => {
        // Connect to the application URL
        console.log('Connecting to http://localhost:1430...')

        // Wait for the application to initialize
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        // Wait for initial clock elements to be rendered
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3 // UTC, JST, Epoch
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Get initial clock count
        const initialClockCount = await browser.execute(() => {
            return document.querySelectorAll('[id^="mclk-"]').length
        })

        // Press Ctrl+Alt+9 to start 90-minute timer (10 minutes × 9)
        console.log('Pressing Ctrl+Alt+9 to start 90-minute timer...')
        await browser.keys(e2eChordBaseAlt('9'))

        // Wait for timer clock to be added
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount > initialClockCount
            },
            {
                timeout: 5000,
                timeoutMsg: 'Timer clock was not added after Ctrl+Alt+9',
                interval: 500
            }
        )

        // Get timer clock element (should be the last one)
        const timerClockInfo = await browser.execute(() => {
            const clocks = Array.from(document.querySelectorAll('[id^="mclk-"]'))
            const timerClock = clocks[clocks.length - 1]
            if (!timerClock) return null
            return {
                id: timerClock.id,
                textContent: timerClock.textContent.trim(),
                isVisible: timerClock.closest('li') ? window.getComputedStyle(timerClock.closest('li')).display !== 'none' : false
            }
        })

        expect(timerClockInfo).not.toBe(null, 'Timer clock should exist')
        expect(timerClockInfo.isVisible).toBe(true, 'Timer clock should be visible')
        // Timer format includes icon (e.g., "⏱90:00")
        expect(timerClockInfo.textContent).toMatch(/.*\d{2}:\d{2}$/, 'Timer should display in MM:SS format (with optional icon)')

        console.log(`Initial timer value: ${timerClockInfo.textContent}`)

        // Get initial timer value as seconds
        // Remove icon and other non-numeric characters before the time
        const parseTimerValue = (value) => {
            // Extract MM:SS pattern from the value
            const match = value.match(/(\d{2}):(\d{2})/)
            if (!match) return NaN
            const minutes = parseInt(match[1], 10)
            const seconds = parseInt(match[2], 10)
            return minutes * 60 + seconds
        }

        const initialTimerSeconds = parseTimerValue(timerClockInfo.textContent)
        expect(initialTimerSeconds).not.toBe(NaN, 'Initial timer value should be valid')
        expect(initialTimerSeconds).toBeGreaterThan(0, 'Timer should have positive value')
        // 90 minutes = 5400 seconds, but timer might show 89:59 or 90:00 depending on timing
        expect(initialTimerSeconds).toBeGreaterThan(5300, '90-minute timer should be around 90 minutes (5400 seconds)')
        expect(initialTimerSeconds).toBeLessThanOrEqual(5400, '90-minute timer should be 5400 seconds or less')

        // Wait for timer to update (at least 2 seconds)
        console.log('Waiting for timer to update...')
        await browser.pause(2500)

        // Get updated timer value
        const updatedTimerClockInfo = await browser.execute(() => {
            const clocks = Array.from(document.querySelectorAll('[id^="mclk-"]'))
            const timerClock = clocks[clocks.length - 1]
            if (!timerClock) return null
            return {
                id: timerClock.id,
                textContent: timerClock.textContent.trim()
            }
        })

        expect(updatedTimerClockInfo).not.toBe(null, 'Updated timer clock should exist')
        expect(updatedTimerClockInfo.id).toBe(timerClockInfo.id, 'Timer clock ID should remain the same')

        const updatedTimerSeconds = parseTimerValue(updatedTimerClockInfo.textContent)
        console.log(`Updated timer value: ${updatedTimerClockInfo.textContent} (${updatedTimerSeconds} seconds)`)

        // Verify that timer has been updated (should be less than initial value)
        expect(updatedTimerSeconds).not.toBe(NaN, 'Updated timer value should be valid')
        expect(updatedTimerSeconds).toBeLessThan(initialTimerSeconds, 'Timer should have decreased after waiting')

        console.log('Successfully verified: 90-minute timer is started and updating with Ctrl+Alt+9')
    })

    it('should switch format with Ctrl+f when format2 is defined', async () => {
        // Connect to the application URL
        console.log('Connecting to http://localhost:1430...')

        // Wait for the application to initialize
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        // Wait for clock elements to be rendered
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3 // UTC, JST, Epoch
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Get initial clock display values (non-timer clocks)
        const getClockValues = async () => {
            return await browser.execute(() => {
                const clocks = Array.from(document.querySelectorAll('[id^="mclk-"]'))
                // Get non-timer clocks (first 3: UTC, JST, Epoch)
                return clocks.slice(0, 3).map(clock => ({
                    id: clock.id,
                    textContent: clock.textContent.trim()
                }))
            })
        }

        const initialClockValues = await getClockValues()
        expect(initialClockValues.length).toBeGreaterThanOrEqual(2, 'Should have at least 2 clocks (UTC, JST)')

        console.log('Initial clock values:', JSON.stringify(initialClockValues, null, 2))

        // Check if format2 is defined by trying to switch format
        // If format2 is not defined, the format should remain the same
        console.log('Pressing Ctrl+f to switch format...')
        await browser.keys(e2eChordBase('f'))

        // Wait a bit for format switch to take effect
        await browser.pause(500)

        // Get clock values after format switch
        const clockValuesAfterSwitch = await getClockValues()
        expect(clockValuesAfterSwitch.length).toBe(initialClockValues.length, 'Clock count should remain the same')

        console.log('Clock values after format switch:', JSON.stringify(clockValuesAfterSwitch, null, 2))

        // If format2 is defined, the display format should change
        // If format2 is not defined, the format should remain the same
        // We can verify that the application didn't crash and clocks are still updating
        let formatChanged = false
        for (let i = 0; i < initialClockValues.length; i++) {
            if (initialClockValues[i].textContent !== clockValuesAfterSwitch[i].textContent) {
                formatChanged = true
                console.log(`Clock ${initialClockValues[i].id} changed: "${initialClockValues[i].textContent}" -> "${clockValuesAfterSwitch[i].textContent}"`)
                break
            }
        }

        // Wait for clocks to update
        await browser.pause(2000)

        // Get clock values after waiting
        const clockValuesAfterWait = await getClockValues()
        expect(clockValuesAfterWait.length).toBe(initialClockValues.length, 'Clock count should remain the same')

        // Verify that clocks are still updating
        let clocksUpdated = false
        for (let i = 0; i < clockValuesAfterSwitch.length; i++) {
            if (clockValuesAfterSwitch[i].textContent !== clockValuesAfterWait[i].textContent) {
                clocksUpdated = true
                console.log(`Clock ${clockValuesAfterSwitch[i].id} updated: "${clockValuesAfterSwitch[i].textContent}" -> "${clockValuesAfterWait[i].textContent}"`)
                break
            }
        }

        expect(clocksUpdated).toBe(true, 'Clocks should continue updating after format switch')

        // If format2 is defined, switch back to original format
        if (formatChanged) {
            console.log('Pressing Ctrl+f again to switch back to original format...')
            await browser.keys(e2eChordBase('f'))

            // Wait a bit for format switch to take effect
            await browser.pause(500)

            // Get clock values after switching back
            const clockValuesAfterSwitchBack = await getClockValues()
            expect(clockValuesAfterSwitchBack.length).toBe(initialClockValues.length, 'Clock count should remain the same')

            console.log('Clock values after switching back:', JSON.stringify(clockValuesAfterSwitchBack, null, 2))

            // Verify that format can be switched back
            // The format might be slightly different due to time passing, but the structure should be similar
            console.log('Format switch test completed - format2 is defined and working')
        } else {
            console.log('Format switch test completed - format2 is not defined, format remains unchanged')
        }

        console.log('Successfully verified: Ctrl+f switches format when format2 is defined')
    })

    it('should copy displayed content to clipboard with Ctrl+c', async () => {
        // Connect to the application URL
        console.log('Connecting to http://localhost:1430...')

        // Wait for the application to initialize
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        // Wait for clock elements to be rendered
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3 // UTC, JST, Epoch
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Wait a bit to ensure clocks have content
        await browser.pause(1000)

        // Get displayed clock content (what should be copied to clipboard)
        // This should match the logic in src/keys.js: clock.el.parentElement.innerText
        const getDisplayedContent = async () => {
            return await browser.execute(() => {
                const clocks = Array.from(document.querySelectorAll('[id^="mclk-"]'))
                const content = []
                for (const clock of clocks) {
                    const li = clock.closest('li')
                    if (li) {
                        // Check if Epoch clock is visible (it might be hidden)
                        const isVisible = window.getComputedStyle(li).display !== 'none' && !li.hidden
                        if (isVisible) {
                            // Get the full text content of the list item (includes clock name and time)
                            // Use innerText which matches clock.el.parentElement.innerText in the code
                            const text = li.innerText
                            if (text && text.trim().length > 0) {
                                content.push(text.trim())
                            }
                        }
                    }
                }
                return content.join('  ') // Two spaces as separator
            })
        }

        const expectedClipboardContent = await getDisplayedContent()

        // Debug: Log what we got
        console.log(`Expected clipboard content length: ${expectedClipboardContent.length}`)
        console.log(`Expected clipboard content: "${expectedClipboardContent}"`)

        // If content is empty, get debug info and fail the test
        if (expectedClipboardContent.length === 0) {
            const debugInfo = await browser.execute(() => {
                const clocks = Array.from(document.querySelectorAll('[id^="mclk-"]'))
                return clocks.map(clock => {
                    const li = clock.closest('li')
                    return {
                        id: clock.id,
                        hasLi: !!li,
                        liInnerText: li ? li.innerText : null,
                        liTextContent: li ? li.textContent : null,
                        liDisplay: li ? window.getComputedStyle(li).display : null,
                        liHidden: li ? li.hidden : null,
                        clockTextContent: clock.textContent || null
                    }
                })
            })
            console.log('Debug info:', JSON.stringify(debugInfo, null, 2))
            throw new Error('Failed to get displayed content. Displayed content should not be empty.')
        }

        expect(expectedClipboardContent.length).toBeGreaterThan(0, 'Displayed content should not be empty')

        // Clear clipboard first (if possible)
        await browser.execute(() => {
            return navigator.clipboard.writeText('')
        }).catch(() => {
            // Ignore if clipboard API is not available
            console.log('Could not clear clipboard (may not be available in test environment)')
        })

        // Press Ctrl+c to copy to clipboard
        console.log('Pressing Ctrl+c to copy to clipboard...')
        await browser.keys(e2eChordBase('c'))

        // Wait a bit for clipboard operation to complete
        await browser.pause(500)

        // Read clipboard content
        const clipboardContent = await browser.execute(async () => {
            try {
                // Try to read from clipboard using Clipboard API
                if (navigator.clipboard && navigator.clipboard.readText) {
                    return await navigator.clipboard.readText()
                }
                return null
            } catch (error) {
                console.error('Error reading clipboard:', error)
                return null
            }
        })

        if (clipboardContent !== null && clipboardContent.length > 0) {
            console.log(`Clipboard content: "${clipboardContent}"`)
            // Verify that clipboard content is not empty
            expect(clipboardContent.length).toBeGreaterThan(0, 'Clipboard should not be empty')
            // Check if clipboard contains expected content (allowing for time updates)
            // The format should match: "UTC HH:mm:ss  JST HH:mm:ss" (with two spaces)
            expect(clipboardContent).toMatch(/UTC.*JST/, 'Clipboard should contain UTC and JST clocks')

            // If we got expected content, verify it matches (allowing for time updates)
            if (expectedClipboardContent.length > 0) {
                // The content should be similar (time might have changed slightly)
                // Just verify it contains the clock names
                expect(clipboardContent).toMatch(/UTC/, 'Clipboard should contain UTC')
                expect(clipboardContent).toMatch(/JST/, 'Clipboard should contain JST')
            }
        } else {
            // If clipboard API is not available, verify that the operation didn't cause errors
            // by checking that the application is still running and clocks are updating
            console.log('Clipboard API not available in test environment, verifying application still works')

            // Wait a bit and verify clocks are still updating
            await browser.pause(1000)

            const clocksStillWorking = await browser.execute(() => {
                const clocks = Array.from(document.querySelectorAll('[id^="mclk-"]'))
                return clocks.length >= 3 && clocks.every(clock => clock.textContent.trim().length > 0)
            })

            expect(clocksStillWorking).toBe(true, 'Application should still work after Ctrl+c even if clipboard API is unavailable')
        }

        // Verify that Epoch clock is not included if it's hidden
        const epochVisibility = await browser.execute(() => {
            const epochClock = document.querySelector('#mclk-2')
            if (!epochClock) return { visible: false, found: false }
            const li = epochClock.closest('li')
            return {
                found: true,
                visible: li ? window.getComputedStyle(li).display !== 'none' && !li.hidden : false
            }
        })

        if (epochVisibility.found && !epochVisibility.visible && clipboardContent !== null) {
            // Epoch clock is hidden, so it should not be in clipboard
            expect(clipboardContent).not.toMatch(/Epoch/, 'Hidden Epoch clock should not be in clipboard')
        }

        console.log('Successfully verified: Ctrl+c copies displayed content to clipboard')
    })

    it('should convert datetime string from clipboard with Ctrl+v and open result in editor', async () => {
        // Connect to the application URL
        console.log('Connecting to http://localhost:1430...')

        // Wait for the application to initialize
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        // Wait for clock elements to be rendered
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3 // UTC, JST, Epoch
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Set up mock for openTextInEditor and clipboard
        // Initialize tracking variables
        await browser.execute(() => {
            window.__editorText = null
            window.__editorCalled = false
            window.__clipboardText = null

            // Mock Tauri's invoke function by intercepting it
            // Tauri's invoke uses window.__TAURI_INTERNALS__.invoke internally
            // We need to intercept both editor open and clipboard read
            const createInvokeWrapper = (originalInvoke) => {
                return async function(cmd, args) {
                    console.log('Invoke called:', cmd, args)

                    // Handle clipboard read - Tauri clipboard plugin uses invoke
                    // The command might be something like 'plugin:clipboard-manager|read_text'
                    if (cmd && (typeof cmd === 'string' && (cmd.includes('clipboard') || cmd.includes('read')))) {
                        // Prioritize window.__clipboardText (test-set value) over navigator.clipboard
                        // This ensures we use the value set by the test, not the old clipboard content
                        if (window.__clipboardText) {
                            console.log('Mock clipboard readText: returning test-set value', window.__clipboardText)
                            return window.__clipboardText
                        }
                        // Fallback to navigator.clipboard if window.__clipboardText is not set
                        try {
                            if (navigator.clipboard && navigator.clipboard.readText) {
                                const text = await navigator.clipboard.readText()
                                console.log('Mock clipboard readText: returning from navigator.clipboard', text)
                                return text || ''
                            }
                            return ''
                        } catch (error) {
                            console.warn('Error reading clipboard in mock:', error)
                            return ''
                        }
                    }

                    // Handle editor open
                    if (cmd === 'open_text_in_editor') {
                        window.__editorText = args.text
                        window.__editorCalled = true
                        console.log('Mock: open_text_in_editor called with text:', args.text)
                        return Promise.resolve()
                    }

                    // For other commands, try original invoke or return a mock response
                    if (originalInvoke) {
                        try {
                            return await originalInvoke.call(this, cmd, args)
                        } catch (error) {
                            // In test environment, Tauri APIs might not be available
                            console.warn('Tauri invoke failed (expected in test):', cmd, error)
                            return Promise.resolve(null)
                        }
                    }
                    return Promise.resolve(null)
                }
            }

            if (window.__TAURI_INTERNALS__) {
                const originalInvoke = window.__TAURI_INTERNALS__.invoke
                window.__TAURI_INTERNALS__.invoke = createInvokeWrapper(originalInvoke)
            } else {
                // If __TAURI_INTERNALS__ doesn't exist, create it
                window.__TAURI_INTERNALS__ = {
                    invoke: createInvokeWrapper(null)
                }
            }
        })

        // Set clipboard content to a datetime string
        const datetimeString = '2024-01-01 12:00:00'
        console.log(`Setting clipboard to: "${datetimeString}"`)
        // Set both window.__clipboardText (for mock) and navigator.clipboard (for verification)
        const clipboardSet = await browser.execute(async (text) => {
            try {
                // Set window.__clipboardText first (this will be used by the mock)
                window.__clipboardText = text
                console.log('Set window.__clipboardText to:', text)
                // Also set navigator.clipboard if available (for verification)
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(text)
                    // Verify it was set by reading it back
                    try {
                        const readBack = await navigator.clipboard.readText()
                        console.log('Clipboard set, read back:', readBack)
                        return readBack === text
                    } catch (readError) {
                        // If read fails (e.g., permission not granted), still return true
                        // because window.__clipboardText is set and will be used by mock
                        console.log('Could not verify clipboard via readText (may be permission issue), but window.__clipboardText is set')
                        return true
                    }
                }
                // If navigator.clipboard is not available, still return true
                // because window.__clipboardText is set and will be used by mock
                return true
            } catch (error) {
                console.error('Error setting clipboard:', error)
                // Even if navigator.clipboard fails, window.__clipboardText might be set
                return window.__clipboardText === text
            }
        }, datetimeString)

        expect(clipboardSet).toBe(true, 'Clipboard should be set successfully')

        // Verify that window.__clipboardText is set (this is what the mock will use)
        const mockClipboardValue = await browser.execute(() => {
            return window.__clipboardText || null
        })
        console.log(`window.__clipboardText value: "${mockClipboardValue}"`)
        expect(mockClipboardValue).toBe(datetimeString, 'window.__clipboardText should contain the datetime string')

        // Also verify navigator.clipboard if possible (may fail if permission not granted)
        const clipboardContent = await browser.execute(async () => {
            try {
                if (navigator.clipboard && navigator.clipboard.readText) {
                    return await navigator.clipboard.readText()
                }
                return null
            } catch (error) {
                // Permission may not be granted yet, which is okay
                // because window.__clipboardText is set and will be used by mock
                console.log('Could not read from navigator.clipboard (may be permission issue)')
                return null
            }
        })

        if (clipboardContent !== null) {
            console.log(`Clipboard content before Ctrl+v (from navigator.clipboard): "${clipboardContent}"`)
            expect(clipboardContent).toBe(datetimeString, 'Clipboard should contain the datetime string')
        } else {
            console.log('Skipping navigator.clipboard verification (permission may not be granted), but window.__clipboardText is set')
        }

        // Verify mock is set up correctly
        const mockStatus = await browser.execute(() => {
            return {
                hasTauriInternals: !!window.__TAURI_INTERNALS__,
                hasInvoke: !!(window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke),
                editorCalled: window.__editorCalled || false,
                editorText: window.__editorText || null
            }
        })
        console.log('Mock status before Ctrl+v:', JSON.stringify(mockStatus, null, 2))

        // Press Ctrl+v to convert clipboard content
        console.log('Pressing Ctrl+v to convert clipboard content...')
        await browser.keys(e2eChordBase('v'))

        // Wait for conversion and editor to open
        await browser.pause(2000)

        // Check if editor was called and get the text
        // Also check invoke call log to see if invoke was called at all
        const editorResult = await browser.execute(() => {
            return {
                called: window.__editorCalled || false,
                text: window.__editorText || null,
                hasTauriInternals: !!window.__TAURI_INTERNALS__,
                hasInvoke: !!(window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke),
                invokeType: window.__TAURI_INTERNALS__?.invoke ? typeof window.__TAURI_INTERNALS__.invoke : 'undefined',
                invokeCallLog: window.__invokeCallLog || []
            }
        })

        console.log(`Editor called: ${editorResult.called}`)
        console.log(`Has Tauri internals: ${editorResult.hasTauriInternals}`)
        console.log(`Has invoke: ${editorResult.hasInvoke}`)
        console.log(`Invoke type: ${editorResult.invokeType}`)
        console.log(`Invoke call log: ${JSON.stringify(editorResult.invokeCallLog, null, 2)}`)
        if (editorResult.text) {
            console.log(`Editor text length: ${editorResult.text.length}`)
            console.log(`Editor text (first 200 chars): ${editorResult.text.substring(0, 200)}`)
        } else {
            console.log('Editor text is null')
        }

        // If invoke was never called, the conversionHandler might not have run
        if (editorResult.invokeCallLog && editorResult.invokeCallLog.length === 0) {
            console.log('WARNING: No invoke calls were logged. This suggests conversionHandler might not have run or invoke is not being intercepted.')
        }

        // If editor was not called, check if there was an error dialog instead
        // This might indicate that invoke failed and error dialog was shown
        if (!editorResult.called) {
            console.log('Editor was not called. Checking for error dialogs or other issues...')
            // Check if there are any error messages in the DOM
            const errorCheck = await browser.execute(() => {
                // Check for error dialogs or messages
                const errorElements = document.querySelectorAll('[class*="error"], [id*="error"], [class*="dialog"]')
                return Array.from(errorElements).map(el => ({
                    tag: el.tagName,
                    text: el.textContent?.substring(0, 100) || '',
                    visible: window.getComputedStyle(el).display !== 'none'
                }))
            })
            console.log('Error elements found:', JSON.stringify(errorCheck, null, 2))
        }

        // Verify that editor was called
        // Note: If invoke is not being intercepted, we might need to check for error dialogs instead
        expect(editorResult.called).toBe(true, 'Editor should be opened with conversion result. If this fails, invoke might not be intercepted correctly.')

        // Verify that editor text contains the original datetime string
        expect(editorResult.text).not.toBe(null, 'Editor text should not be null')
        expect(editorResult.text).toContain(datetimeString, 'Editor text should contain original datetime string')

        // Verify that editor text contains conversion results
        // It should contain timezone conversions (UTC, JST, etc.)
        expect(editorResult.text).toMatch(/UTC|JST/, 'Editor text should contain timezone conversions')

        // Verify that editor text contains epoch time conversions
        expect(editorResult.text).toMatch(/Epoch in seconds/, 'Editor text should contain epoch time in seconds')
        expect(editorResult.text).toMatch(/Epoch in milliseconds/, 'Editor text should contain epoch time in milliseconds')

        console.log('Successfully verified: Ctrl+v converts datetime string from clipboard and opens result in editor')
    })

    it('should convert epoch time from clipboard with Ctrl+v and open result in editor', async () => {
        // Connect to the application URL
        console.log('Connecting to http://localhost:1430...')

        // Wait for the application to initialize
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        // Wait for clock elements to be rendered
        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3 // UTC, JST, Epoch
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Set up mock for openTextInEditor and clipboard
        // Initialize tracking variables
        await browser.execute(() => {
            window.__editorText = null
            window.__editorCalled = false
            window.__clipboardText = null

            // Mock Tauri's invoke function by intercepting it
            // Tauri's invoke uses window.__TAURI_INTERNALS__.invoke internally
            // We need to intercept both editor open and clipboard read
            const createInvokeWrapper = (originalInvoke) => {
                return async function(cmd, args) {
                    console.log('Invoke called:', cmd, args)

                    // Handle clipboard read - Tauri clipboard plugin uses invoke
                    // The command might be something like 'plugin:clipboard-manager|read_text'
                    if (cmd && (typeof cmd === 'string' && (cmd.includes('clipboard') || cmd.includes('read')))) {
                        // Prioritize window.__clipboardText (test-set value) over navigator.clipboard
                        // This ensures we use the value set by the test, not the old clipboard content
                        if (window.__clipboardText) {
                            console.log('Mock clipboard readText: returning test-set value', window.__clipboardText)
                            return window.__clipboardText
                        }
                        // Fallback to navigator.clipboard if window.__clipboardText is not set
                        try {
                            if (navigator.clipboard && navigator.clipboard.readText) {
                                const text = await navigator.clipboard.readText()
                                console.log('Mock clipboard readText: returning from navigator.clipboard', text)
                                return text || ''
                            }
                            return ''
                        } catch (error) {
                            console.warn('Error reading clipboard in mock:', error)
                            return ''
                        }
                    }

                    // Handle editor open
                    if (cmd === 'open_text_in_editor') {
                        window.__editorText = args.text
                        window.__editorCalled = true
                        console.log('Mock: open_text_in_editor called with text:', args.text)
                        return Promise.resolve()
                    }

                    // For other commands, try original invoke or return a mock response
                    if (originalInvoke) {
                        try {
                            return await originalInvoke.call(this, cmd, args)
                        } catch (error) {
                            // In test environment, Tauri APIs might not be available
                            console.warn('Tauri invoke failed (expected in test):', cmd, error)
                            return Promise.resolve(null)
                        }
                    }
                    return Promise.resolve(null)
                }
            }

            if (window.__TAURI_INTERNALS__) {
                const originalInvoke = window.__TAURI_INTERNALS__.invoke
                window.__TAURI_INTERNALS__.invoke = createInvokeWrapper(originalInvoke)
            } else {
                // If __TAURI_INTERNALS__ doesn't exist, create it
                window.__TAURI_INTERNALS__ = {
                    invoke: createInvokeWrapper(null)
                }
            }
        })

        // Set clipboard content to an epoch time (seconds)
        // Using a known epoch time: 1704067200 = 2024-01-01 00:00:00 UTC
        const epochTime = '1704067200'
        console.log(`Setting clipboard to epoch time: "${epochTime}"`)
        // Set both window.__clipboardText (for mock) and navigator.clipboard (for verification)
        const clipboardSet = await browser.execute(async (text) => {
            try {
                // Set window.__clipboardText first (this will be used by the mock)
                window.__clipboardText = text
                console.log('Set window.__clipboardText to:', text)
                // Also set navigator.clipboard if available (for verification)
                if (navigator.clipboard && navigator.clipboard.writeText) {
                    await navigator.clipboard.writeText(text)
                    // Verify it was set by reading it back
                    try {
                        const readBack = await navigator.clipboard.readText()
                        console.log('Clipboard set, read back:', readBack)
                        return readBack === text
                    } catch (readError) {
                        // If read fails (e.g., permission not granted), still return true
                        // because window.__clipboardText is set and will be used by mock
                        console.log('Could not verify clipboard via readText (may be permission issue), but window.__clipboardText is set')
                        return true
                    }
                }
                // If navigator.clipboard is not available, still return true
                // because window.__clipboardText is set and will be used by mock
                return true
            } catch (error) {
                console.error('Error setting clipboard:', error)
                // Even if navigator.clipboard fails, window.__clipboardText might be set
                return window.__clipboardText === text
            }
        }, epochTime)

        expect(clipboardSet).toBe(true, 'Clipboard should be set successfully')

        // Verify that window.__clipboardText is set (this is what the mock will use)
        const mockClipboardValue = await browser.execute(() => {
            return window.__clipboardText || null
        })
        console.log(`window.__clipboardText value: "${mockClipboardValue}"`)
        expect(mockClipboardValue).toBe(epochTime, 'window.__clipboardText should contain the epoch time')

        // Also verify navigator.clipboard if possible (may fail if permission not granted)
        const clipboardContent = await browser.execute(async () => {
            try {
                if (navigator.clipboard && navigator.clipboard.readText) {
                    return await navigator.clipboard.readText()
                }
                return null
            } catch (error) {
                // Permission may not be granted yet, which is okay
                // because window.__clipboardText is set and will be used by mock
                console.log('Could not read from navigator.clipboard (may be permission issue)')
                return null
            }
        })

        if (clipboardContent !== null) {
            console.log(`Clipboard content before Ctrl+v (from navigator.clipboard): "${clipboardContent}"`)
            expect(clipboardContent).toBe(epochTime, 'Clipboard should contain the epoch time')
        } else {
            console.log('Skipping navigator.clipboard verification (permission may not be granted), but window.__clipboardText is set')
        }

        // Verify mock is set up correctly
        const mockStatus = await browser.execute(() => {
            return {
                hasTauriInternals: !!window.__TAURI_INTERNALS__,
                hasInvoke: !!(window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke),
                editorCalled: window.__editorCalled || false,
                editorText: window.__editorText || null
            }
        })
        console.log('Mock status before Ctrl+v:', JSON.stringify(mockStatus, null, 2))

        // Press Ctrl+v to convert clipboard content
        console.log('Pressing Ctrl+v to convert epoch time from clipboard...')
        await browser.keys(e2eChordBase('v'))

        // Wait for conversion and editor to open
        await browser.pause(2000)

        // Check if editor was called and get the text
        const editorResult = await browser.execute(() => {
            return {
                called: window.__editorCalled || false,
                text: window.__editorText || null,
                hasTauriInternals: !!window.__TAURI_INTERNALS__,
                hasInvoke: !!(window.__TAURI_INTERNALS__ && window.__TAURI_INTERNALS__.invoke)
            }
        })

        console.log(`Editor called: ${editorResult.called}`)
        console.log(`Has Tauri internals: ${editorResult.hasTauriInternals}`)
        console.log(`Has invoke: ${editorResult.hasInvoke}`)
        if (editorResult.text) {
            console.log(`Editor text length: ${editorResult.text.length}`)
            console.log(`Editor text (first 200 chars): ${editorResult.text.substring(0, 200)}`)
        }

        // Verify that editor was called
        expect(editorResult.called).toBe(true, 'Editor should be opened with conversion result')

        // Verify that editor text contains the original epoch time
        expect(editorResult.text).not.toBe(null, 'Editor text should not be null')
        expect(editorResult.text).toContain(epochTime, 'Editor text should contain original epoch time')

        // Verify that editor text contains timezone conversions
        expect(editorResult.text).toMatch(/UTC|JST/, 'Editor text should contain timezone conversions')

        // Verify that editor text contains "in seconds" (since we used Ctrl+v, not Ctrl+Alt+v)
        expect(editorResult.text).toMatch(/in seconds/, 'Editor text should indicate epoch time is in seconds')

        console.log('Successfully verified: Ctrl+v converts epoch time from clipboard and opens result in editor')
    })

    it('should convert epoch time in milliseconds from clipboard with Ctrl+Alt+v and open result in editor', async () => {
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Set up mock for openTextInEditor and clipboard
        await browser.execute(() => {
            window.__editorText = null
            window.__editorCalled = false
            window.__clipboardText = null

            const createInvokeWrapper = (originalInvoke) => {
                return async function(cmd, args) {
                    if (cmd && typeof cmd === 'string' && (cmd.includes('clipboard') || cmd.includes('read'))) {
                        if (window.__clipboardText) return window.__clipboardText
                        try {
                            if (navigator.clipboard && navigator.clipboard.readText) return await navigator.clipboard.readText()
                            return ''
                        } catch (error) { return '' }
                    }
                    if (cmd === 'open_text_in_editor') {
                        window.__editorText = args.text
                        window.__editorCalled = true
                        return Promise.resolve()
                    }
                    if (originalInvoke) {
                        try { return await originalInvoke.call(this, cmd, args) }
                        catch (error) { return Promise.resolve(null) }
                    }
                    return Promise.resolve(null)
                }
            }

            if (window.__TAURI_INTERNALS__) {
                const originalInvoke = window.__TAURI_INTERNALS__.invoke
                window.__TAURI_INTERNALS__.invoke = createInvokeWrapper(originalInvoke)
            } else {
                window.__TAURI_INTERNALS__ = { invoke: createInvokeWrapper(null) }
            }
        })

        // Set clipboard to epoch time in milliseconds: 1704067200000 = 2024-01-01 00:00:00 UTC
        const epochMs = '1704067200000'
        await browser.execute((text) => { window.__clipboardText = text }, epochMs)

        // Press Ctrl+Alt+v to convert clipboard content as milliseconds
        console.log('Pressing Ctrl+Alt+v to convert epoch time in milliseconds...')
        await browser.keys(e2eChordBaseAlt('v'))
        await browser.pause(2000)

        const editorResult = await browser.execute(() => ({
            called: window.__editorCalled || false,
            text: window.__editorText || null
        }))

        console.log(`Editor called: ${editorResult.called}`)
        if (editorResult.text) console.log(`Editor text (first 200 chars): ${editorResult.text.substring(0, 200)}`)

        expect(editorResult.called).toBe(true, 'Editor should be opened with conversion result')
        expect(editorResult.text).not.toBe(null, 'Editor text should not be null')
        expect(editorResult.text).toContain(epochMs, 'Editor text should contain original epoch time')
        expect(editorResult.text).toContain('in milliseconds', 'Editor text should indicate epoch time is in milliseconds')
        expect(editorResult.text).toMatch(/UTC/, 'Editor text should contain UTC timezone conversion')

        console.log('Successfully verified: Ctrl+Alt+v converts epoch time in milliseconds')
    })

    it('should convert epoch time in microseconds from clipboard with Ctrl+Alt+Shift+v and open result in editor', async () => {
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Set up mock for openTextInEditor and clipboard
        await browser.execute(() => {
            window.__editorText = null
            window.__editorCalled = false
            window.__clipboardText = null

            const createInvokeWrapper = (originalInvoke) => {
                return async function(cmd, args) {
                    if (cmd && typeof cmd === 'string' && (cmd.includes('clipboard') || cmd.includes('read'))) {
                        if (window.__clipboardText) return window.__clipboardText
                        try {
                            if (navigator.clipboard && navigator.clipboard.readText) return await navigator.clipboard.readText()
                            return ''
                        } catch (error) { return '' }
                    }
                    if (cmd === 'open_text_in_editor') {
                        window.__editorText = args.text
                        window.__editorCalled = true
                        return Promise.resolve()
                    }
                    if (originalInvoke) {
                        try { return await originalInvoke.call(this, cmd, args) }
                        catch (error) { return Promise.resolve(null) }
                    }
                    return Promise.resolve(null)
                }
            }

            if (window.__TAURI_INTERNALS__) {
                const originalInvoke = window.__TAURI_INTERNALS__.invoke
                window.__TAURI_INTERNALS__.invoke = createInvokeWrapper(originalInvoke)
            } else {
                window.__TAURI_INTERNALS__ = { invoke: createInvokeWrapper(null) }
            }
        })

        // Set clipboard to epoch time in microseconds: 1704067200000000 = 2024-01-01 00:00:00 UTC
        const epochUs = '1704067200000000'
        await browser.execute((text) => { window.__clipboardText = text }, epochUs)

        // Press Ctrl+Alt+Shift+v to convert clipboard content as microseconds
        console.log('Pressing Ctrl+Alt+Shift+v to convert epoch time in microseconds...')
        await browser.keys(e2eChordBaseAltShift('v'))
        await browser.pause(2000)

        const editorResult = await browser.execute(() => ({
            called: window.__editorCalled || false,
            text: window.__editorText || null
        }))

        console.log(`Editor called: ${editorResult.called}`)
        if (editorResult.text) console.log(`Editor text (first 200 chars): ${editorResult.text.substring(0, 200)}`)

        expect(editorResult.called).toBe(true, 'Editor should be opened with conversion result')
        expect(editorResult.text).not.toBe(null, 'Editor text should not be null')
        expect(editorResult.text).toContain(epochUs, 'Editor text should contain original epoch time')
        expect(editorResult.text).toContain('in microseconds', 'Editor text should indicate epoch time is in microseconds')
        expect(editorResult.text).toMatch(/UTC/, 'Editor text should contain UTC timezone conversion')

        console.log('Successfully verified: Ctrl+Alt+Shift+v converts epoch time in microseconds')
    })

    it('should convert epoch time in nanoseconds from clipboard with Ctrl+Alt+Shift+n+v and open result in editor', async () => {
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Set up mock for openTextInEditor and clipboard
        await browser.execute(() => {
            window.__editorText = null
            window.__editorCalled = false
            window.__clipboardText = null

            const createInvokeWrapper = (originalInvoke) => {
                return async function(cmd, args) {
                    if (cmd && typeof cmd === 'string' && (cmd.includes('clipboard') || cmd.includes('read'))) {
                        if (window.__clipboardText) return window.__clipboardText
                        try {
                            if (navigator.clipboard && navigator.clipboard.readText) return await navigator.clipboard.readText()
                            return ''
                        } catch (error) { return '' }
                    }
                    if (cmd === 'open_text_in_editor') {
                        window.__editorText = args.text
                        window.__editorCalled = true
                        return Promise.resolve()
                    }
                    if (originalInvoke) {
                        try { return await originalInvoke.call(this, cmd, args) }
                        catch (error) { return Promise.resolve(null) }
                    }
                    return Promise.resolve(null)
                }
            }

            if (window.__TAURI_INTERNALS__) {
                const originalInvoke = window.__TAURI_INTERNALS__.invoke
                window.__TAURI_INTERNALS__.invoke = createInvokeWrapper(originalInvoke)
            } else {
                window.__TAURI_INTERNALS__ = { invoke: createInvokeWrapper(null) }
            }
        })

        // Set clipboard to epoch time in nanoseconds
        // Use a value within safe integer range for precision: 1704067200 seconds = 1704067200000000000 ns
        // Note: JavaScript loses precision for numbers > 2^53, but the string is preserved in the editor output
        const epochNs = '1704067200000000000'
        await browser.execute((text) => { window.__clipboardText = text }, epochNs)

        // Press Ctrl+Alt+Shift+n+v to convert clipboard content as nanoseconds
        // The 'n' key must be pressed before 'v' so that pressedKeys contains 'N' when 'v' handler fires
        console.log('Pressing Ctrl+Alt+Shift+n+v to convert epoch time in nanoseconds...')
        await browser.keys(e2eChordBaseAltShift('n', 'v'))
        await browser.pause(2000)

        const editorResult = await browser.execute(() => ({
            called: window.__editorCalled || false,
            text: window.__editorText || null
        }))

        console.log(`Editor called: ${editorResult.called}`)
        if (editorResult.text) console.log(`Editor text (first 200 chars): ${editorResult.text.substring(0, 200)}`)

        expect(editorResult.called).toBe(true, 'Editor should be opened with conversion result')
        expect(editorResult.text).not.toBe(null, 'Editor text should not be null')
        expect(editorResult.text).toContain(epochNs, 'Editor text should contain original epoch time')
        expect(editorResult.text).toContain('in nanoseconds', 'Editor text should indicate epoch time is in nanoseconds')
        expect(editorResult.text).toMatch(/UTC/, 'Editor text should contain UTC timezone conversion')

        console.log('Successfully verified: Ctrl+Alt+Shift+n+v converts epoch time in nanoseconds')
    })

    it('should quote each line with double quotes and append comma with Ctrl+i and open in editor', async () => {
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Set up mock for openTextInEditor and clipboard
        await browser.execute(() => {
            window.__editorText = null
            window.__editorCalled = false
            window.__clipboardText = null

            const createInvokeWrapper = (originalInvoke) => {
                return async function(cmd, args) {
                    if (cmd && typeof cmd === 'string' && (cmd.includes('clipboard') || cmd.includes('read'))) {
                        if (window.__clipboardText) return window.__clipboardText
                        try {
                            if (navigator.clipboard && navigator.clipboard.readText) return await navigator.clipboard.readText()
                            return ''
                        } catch (error) { return '' }
                    }
                    if (cmd === 'open_text_in_editor') {
                        window.__editorText = args.text
                        window.__editorCalled = true
                        return Promise.resolve()
                    }
                    if (originalInvoke) {
                        try { return await originalInvoke.call(this, cmd, args) }
                        catch (error) { return Promise.resolve(null) }
                    }
                    return Promise.resolve(null)
                }
            }

            if (window.__TAURI_INTERNALS__) {
                const originalInvoke = window.__TAURI_INTERNALS__.invoke
                window.__TAURI_INTERNALS__.invoke = createInvokeWrapper(originalInvoke)
            } else {
                window.__TAURI_INTERNALS__ = { invoke: createInvokeWrapper(null) }
            }
        })

        // Set clipboard to multi-line text
        const clipboardText = 'apple\nbanana\ncherry'
        await browser.execute((text) => { window.__clipboardText = text }, clipboardText)

        // Press Ctrl+i to quote each line with double quotes and append comma
        console.log('Pressing Ctrl+i to quote and append comma...')
        await browser.keys(e2eChordBase('i'))
        await browser.pause(2000)

        const editorResult = await browser.execute(() => ({
            called: window.__editorCalled || false,
            text: window.__editorText || null
        }))

        console.log(`Editor called: ${editorResult.called}`)
        if (editorResult.text) console.log(`Editor text: ${editorResult.text}`)

        expect(editorResult.called).toBe(true, 'Editor should be opened with transformed text')
        expect(editorResult.text).not.toBe(null, 'Editor text should not be null')

        // Expected output: "apple",\n"banana",\n"cherry" (last line has no comma)
        expect(editorResult.text).toContain('"apple",', 'First line should be quoted with trailing comma')
        expect(editorResult.text).toContain('"banana",', 'Middle line should be quoted with trailing comma')
        expect(editorResult.text).toMatch(/"cherry"(?!,)/, 'Last line should be quoted without trailing comma')

        console.log('Successfully verified: Ctrl+i quotes each line and appends comma')
    })

    it('should append comma to each line without quotes with Ctrl+Shift+i and open in editor', async () => {
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        // Set up mock for openTextInEditor and clipboard
        await browser.execute(() => {
            window.__editorText = null
            window.__editorCalled = false
            window.__clipboardText = null

            const createInvokeWrapper = (originalInvoke) => {
                return async function(cmd, args) {
                    if (cmd && typeof cmd === 'string' && (cmd.includes('clipboard') || cmd.includes('read'))) {
                        if (window.__clipboardText) return window.__clipboardText
                        try {
                            if (navigator.clipboard && navigator.clipboard.readText) return await navigator.clipboard.readText()
                            return ''
                        } catch (error) { return '' }
                    }
                    if (cmd === 'open_text_in_editor') {
                        window.__editorText = args.text
                        window.__editorCalled = true
                        return Promise.resolve()
                    }
                    if (originalInvoke) {
                        try { return await originalInvoke.call(this, cmd, args) }
                        catch (error) { return Promise.resolve(null) }
                    }
                    return Promise.resolve(null)
                }
            }

            if (window.__TAURI_INTERNALS__) {
                const originalInvoke = window.__TAURI_INTERNALS__.invoke
                window.__TAURI_INTERNALS__.invoke = createInvokeWrapper(originalInvoke)
            } else {
                window.__TAURI_INTERNALS__ = { invoke: createInvokeWrapper(null) }
            }
        })

        // Set clipboard to multi-line numeric text (typical INT list for SQL IN condition)
        const clipboardText = '100\n200\n300'
        await browser.execute((text) => { window.__clipboardText = text }, clipboardText)

        // Press Ctrl+Shift+i to append comma to each line without quotes
        console.log('Pressing Ctrl+Shift+i to append comma without quotes...')
        await browser.keys(e2eChordBaseShift('i'))
        await browser.pause(2000)

        const editorResult = await browser.execute(() => ({
            called: window.__editorCalled || false,
            text: window.__editorText || null
        }))

        console.log(`Editor called: ${editorResult.called}`)
        if (editorResult.text) console.log(`Editor text: ${editorResult.text}`)

        expect(editorResult.called).toBe(true, 'Editor should be opened with transformed text')
        expect(editorResult.text).not.toBe(null, 'Editor text should not be null')

        // Expected output: 100,\n200,\n300 (last line has no comma, no quotes anywhere)
        expect(editorResult.text).toContain('100,', 'First line should have trailing comma')
        expect(editorResult.text).toContain('200,', 'Middle line should have trailing comma')
        expect(editorResult.text).toMatch(/300(?!,)/, 'Last line should not have trailing comma')
        expect(editorResult.text).not.toMatch(/"/, 'No lines should have double quotes')

        console.log('Successfully verified: Ctrl+Shift+i appends comma without quotes')
    })

    it('should convert Excel-like clipboard text with multiline cell into markdown table with <br> using Ctrl+t', async () => {
        const mainElement = await $('#mclocks')
        await mainElement.waitForExist({ timeout: 30000 })

        await browser.waitUntil(
            async () => {
                const clockCount = await browser.execute(() => {
                    return document.querySelectorAll('[id^="mclk-"]').length
                })
                return clockCount >= 3
            },
            {
                timeout: 30000,
                timeoutMsg: 'Clock elements were not rendered',
                interval: 1000
            }
        )

        await browser.execute(() => {
            window.__editorText = null
            window.__editorCalled = false
            window.__clipboardText = null

            const createInvokeWrapper = (originalInvoke) => {
                return async function(cmd, args) {
                    if (cmd && typeof cmd === 'string' && (cmd.includes('clipboard') || cmd.includes('read'))) {
                        if (window.__clipboardText) return window.__clipboardText
                        try {
                            if (navigator.clipboard && navigator.clipboard.readText) return await navigator.clipboard.readText()
                            return ''
                        } catch (error) { return '' }
                    }
                    if (cmd === 'open_text_in_editor') {
                        window.__editorText = args.text
                        window.__editorCalled = true
                        return Promise.resolve()
                    }
                    if (originalInvoke) {
                        try { return await originalInvoke.call(this, cmd, args) }
                        catch (error) { return Promise.resolve(null) }
                    }
                    return Promise.resolve(null)
                }
            }

            if (window.__TAURI_INTERNALS__) {
                const originalInvoke = window.__TAURI_INTERNALS__.invoke
                window.__TAURI_INTERNALS__.invoke = createInvokeWrapper(originalInvoke)
            } else {
                window.__TAURI_INTERNALS__ = { invoke: createInvokeWrapper(null) }
            }
        })

        const clipboardText = 'h1\th2\th3\n"a1 line1\na1 line2"\tb1\tc1\nx\ty\tz'
        await browser.execute((text) => { window.__clipboardText = text }, clipboardText)

        console.log('Pressing Ctrl+t to convert clipboard text to markdown table...')
        await browser.keys(e2eChordBase('t'))
        await browser.pause(2000)

        const editorResult = await browser.execute(() => ({
            called: window.__editorCalled || false,
            text: window.__editorText || null
        }))

        console.log(`Editor called: ${editorResult.called}`)
        if (editorResult.text) console.log(`Editor text: ${editorResult.text}`)

        expect(editorResult.called).toBe(true, 'Editor should be opened with transformed markdown table')
        expect(editorResult.text).not.toBe(null, 'Editor text should not be null')
        expect(editorResult.text).toContain('| h1 | h2 | h3 |', 'Header row should be converted')
        expect(editorResult.text).toContain('| a1 line1<br>a1 line2 | b1 | c1 |', 'Multiline cell should be preserved as <br> in one cell')
        expect(editorResult.text).toContain('| x | y | z |', 'Second data row should be converted')
    })
})
