// ABOUTME: Contract for how an embedded block keeps track of the note it sits in:
// ABOUTME: it reads the date from the note's name and follows the note when it moves.

import { describe, expect, it } from 'vitest';
import { BlockHost } from '../src/core/block-host';
import { resolveBlockView } from '../src/core/block-options';
import { parseIsoDate } from '../src/core/dates';

describe('BlockHost', () => {
	const today = { year: 2026, month: 11, day: 28 };
	const fourthOfMarch = { year: 2019, month: 3, day: 4 };

	it("reads the date from the note's own name, wherever the note is", () => {
		expect(new BlockHost('2019-03-04.md').ownDate(parseIsoDate)).toEqual(fourthOfMarch);
		expect(new BlockHost('daily/2019-03-04.md').ownDate(parseIsoDate)).toEqual(fourthOfMarch);
	});

	it('finds no date in a note that is not named after one', () => {
		for (const path of ['projects/weather station.md', 'daily/2019-03-04 plans.md', '2019-03-04/plans.md', '']) {
			expect(new BlockHost(path).ownDate(parseIsoDate)).toBeNull();
		}
	});

	it('follows its note when the note is moved to another folder', () => {
		const host = new BlockHost('2019-03-04.md');
		expect(host.follow('2019-03-04.md', 'daily/2019-03-04.md')).toBe(true);
		expect(host.path).toBe('daily/2019-03-04.md');
		expect(host.ownDate(parseIsoDate)).toEqual(fourthOfMarch);
	});

	it('picks up the date when its note is renamed to one, and drops it when renamed away', () => {
		const host = new BlockHost('Untitled.md');
		expect(host.ownDate(parseIsoDate)).toBeNull();
		host.follow('Untitled.md', '2019-03-04.md');
		expect(host.ownDate(parseIsoDate)).toEqual(fourthOfMarch);
		host.follow('2019-03-04.md', 'a quiet monday.md');
		expect(host.ownDate(parseIsoDate)).toBeNull();
	});

	it('ignores other notes being renamed', () => {
		const host = new BlockHost('daily/2019-03-04.md');
		expect(host.follow('daily/2019-03-05.md', 'archive/2019-03-05.md')).toBe(false);
		expect(host.follow('daily', 'journal')).toBe(false);
		expect(host.path).toBe('daily/2019-03-04.md');
	});

	it('keeps a moved daily note on its own day, counted from its own year', () => {
		const host = new BlockHost('2019-03-04.md');
		host.follow('2019-03-04.md', 'daily/2019-03-04.md');
		expect(resolveBlockView({ day: null }, host.ownDate(parseIsoDate), today)).toEqual(fourthOfMarch);
	});
});
