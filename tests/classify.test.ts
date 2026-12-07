// ABOUTME: Contract for reading the meaning of a date link from its line:
// ABOUTME: labels, birth/death keywords, lifespans, and daily-note navigation.

import { describe, expect, it } from 'vitest';
import {
	DEFAULT_KEYWORDS,
	detectKind,
	findDateSpans,
	hasMeaningfulContent,
	isNavigationLine,
	keywordKind,
	labelBefore,
	normalizeLabel,
} from '../src/core/classify';
import { parseLinkDate, TEST_SETTINGS } from './helpers/fake-vault';

const keywords = TEST_SETTINGS.keywords;

function kindsOf(line: string, lifespanPairs = true, sets = keywords): string[] {
	const spans = findDateSpans(line, parseLinkDate);
	return spans.map((span) => detectKind(line, span, spans, sets, lifespanPairs));
}

/** Kinds as a fresh install reads them, with the keywords the plugin starts with. */
function defaultKindsOf(line: string): string[] {
	return kindsOf(line, true, DEFAULT_KEYWORDS);
}

describe('labelBefore', () => {
	const label = (line: string) => labelBefore(line, line.indexOf('[['));

	it('reads the label of a "label: [[date]]" line', () => {
		expect(label('date added: [[2012-03-04]]')).toBe('date added');
		expect(label('first reading: [[2017-12-08]] ')).toBe('first reading');
	});

	it('ignores list markers, emphasis and decoration around the label', () => {
		expect(label('**date**: [[2012-06-21]]')).toBe('date');
		expect(label('    - born: [[1907-04-25]]')).toBe('born');
		expect(label('🗓️ день рождения: [[1990-07-04]]')).toBe('день рождения');
		expect(label('Created: **[[2012-01-05]]**')).toBe('created');
	});

	it('returns null when the link is not right after a label', () => {
		expect(label('March 3, 2012 → [[2012-03-03]]')).toBeNull();
		expect(label('due in a month ([[2012-07-19]])')).toBeNull();
		expect(label('[[1821-05-16]] - [[1894-12-08]]')).toBeNull();
		expect(label('当日: **Thursday**, [[1931-03-12]]')).toBeNull();
	});
});

describe('normalizeLabel', () => {
	it('makes typed settings comparable with labels found in notes', () => {
		expect(normalizeLabel('  Date Added ')).toBe('date added');
		expect(normalizeLabel('**Created**')).toBe('created');
	});
});

describe('keywordKind', () => {
	it('matches whole words in spaced scripts', () => {
		expect(keywordKind('mathematician, born on ', keywords)).toBe('birth');
		expect(keywordKind('a rebirth of interest on ', keywords)).toBeNull();
		expect(keywordKind('birthplace: ', keywords)).toBeNull();
		expect(keywordKind('русский математик, родился ', keywords)).toBe('birth');
		expect(keywordKind('зародился ', keywords)).toBeNull();
	});

	it('matches substrings in scripts without spaces', () => {
		expect(keywordKind('東京で生まれた ', keywords)).toBe('birth');
	});

	it('lets the keyword nearest the link win', () => {
		expect(keywordKind('born in Trieste, died on ', keywords)).toBe('death');
		expect(keywordKind('died young; her daughter was born ', keywords)).toBe('birth');
	});
});

describe('detectKind', () => {
	it('reads two dash-joined dates as a lifespan', () => {
		expect(kindsOf('[[1821-05-16]] - [[1894-12-08]] ')).toEqual(['birth', 'death']);
		expect(kindsOf('Pafnuty Chebyshev ([[1821-05-16]] – [[1894-12-08]])')).toEqual(['birth', 'death']);
	});

	it('does not read short or implausible ranges as a lifespan', () => {
		expect(kindsOf('trip: [[2012-01-02]] - [[2012-01-10]]')).toEqual(['event', 'event']);
		expect(kindsOf('[[1500-01-01]] - [[1900-01-01]]')).toEqual(['event', 'event']);
		expect(kindsOf('[[1894-12-08]] - [[1821-05-16]]')).toEqual(['event', 'event']);
	});

	it('can have lifespan reading switched off', () => {
		expect(kindsOf('[[1821-05-16]] - [[1894-12-08]]', false)).toEqual(['event', 'event']);
	});

	it('uses keywords on the same line, per link', () => {
		expect(kindsOf('born on [[1868-02-11]] in [[trieste]], died on [[1941-10-30]]')).toEqual(['birth', 'death']);
		expect(kindsOf('she was born [[1990-07-04]]')).toEqual(['birth']);
		expect(kindsOf('родилась: [[1931-03-12]]')).toEqual(['birth']);
	});

	it('falls back to a plain event', () => {
		expect(kindsOf('first reading: [[2017-12-08]]')).toEqual(['event']);
		expect(kindsOf('met at the conference on [[2012-06-01]] and again on [[2012-06-03]]')).toEqual(['event', 'event']);
	});
});

describe('detectKind in a sentence', () => {
	it('takes a birthday as an occasion, not a birth', () => {
		expect(defaultKindsOf("we planted the pear tree on Grandpa's birthday, [[1987-04-12]]")).toEqual(['event']);
		expect(defaultKindsOf('a postcard from Lisbon, sent for her birthday on [[2004-09-30]]')).toEqual(['event']);
		expect(defaultKindsOf('грушу посадили в дедушкин день рождения, [[1987-04-12]]')).toEqual(['event']);
		expect(defaultKindsOf('открытка из Лиссабона ко дню её рождения [[2004-09-30]]')).toEqual(['event']);
		expect(defaultKindsOf('пели на дне рождения у соседей, [[2004-09-30]]')).toEqual(['event']);
		expect(defaultKindsOf('祖父の誕生日 [[1987-04-12]] に梨の木を植えた')).toEqual(['event']);
	});

	it('takes a birthday as an occasion with a phrase as the keyword too', () => {
		expect(kindsOf('грушу посадили в дедушкин день рождения, [[1987-04-12]]')).toEqual(['event']);
	});

	it('does not let an earlier keyword speak for a birthday', () => {
		expect(
			defaultKindsOf('born in Graz; the photograph is from his sixtieth birthday, [[1931-08-02]]'),
		).toEqual(['event']);
	});

	it('still reads a birth that the sentence states', () => {
		expect(defaultKindsOf('Finnish composer, born on [[1865-12-08]] in Hämeenlinna')).toEqual(['birth']);
		expect(defaultKindsOf('died young; her daughter was born [[1990-07-04]]')).toEqual(['birth']);
		expect(defaultKindsOf('дата рождения [[1931-03-12]]')).toEqual(['birth']);
		expect(defaultKindsOf('математик, родился [[1821-05-16]] в Окатове')).toEqual(['birth']);
		expect(defaultKindsOf('東京で生まれた [[1931-03-12]]')).toEqual(['birth']);
	});

	it('ignores a keyword from an earlier sentence', () => {
		expect(defaultKindsOf('her grandfather died that winter. the house was sold on [[1974-03-02]]')).toEqual(['event']);
		expect(defaultKindsOf('the twins were born at last! we moved north on [[1999-06-15]]')).toEqual(['event']);
		expect(defaultKindsOf('was it the year he died? the house was sold on [[1974-03-02]]')).toEqual(['event']);
		expect(defaultKindsOf('дед умер той зимой. дом продали [[1974-03-02]]')).toEqual(['event']);
		expect(defaultKindsOf('дед умер той зимой... дом продали [[1974-03-02]]')).toEqual(['event']);
		expect(defaultKindsOf('祖父は冬に死去。家は [[1974-03-02]] に売却')).toEqual(['event']);
	});

	it('reads a keyword in the same sentence as the date', () => {
		expect(defaultKindsOf('the house stood empty. her grandfather died on [[1974-03-02]]')).toEqual(['death']);
		expect(defaultKindsOf('she died at home in [[porto]] after a long illness on [[1974-03-02]]')).toEqual(['death']);
	});

	it('does not end the sentence at an abbreviation, a number or a link', () => {
		expect(defaultKindsOf('born in St. Gallen on [[1901-04-07]]')).toEqual(['birth']);
		expect(defaultKindsOf('died in Washington, D.C. on [[1958-02-10]]')).toEqual(['death']);
		expect(defaultKindsOf('родился в г. Калуге [[1901-04-07]]')).toEqual(['birth']);
		expect(defaultKindsOf('died 10. 2. 1958, see [[1958-02-10]]')).toEqual(['death']);
		expect(defaultKindsOf('died after the premiere of [[the storm. part two]] on [[1958-02-10]]')).toEqual(['death']);
		expect(defaultKindsOf('born (when exactly?) around [[1901-04-07]]')).toEqual(['birth']);
	});

	it('does not find a keyword inside a hyphenated word', () => {
		expect(defaultKindsOf('the Vienna-born conductor first came to Zürich on [[1938-03-20]]')).toEqual(['event']);
		expect(defaultKindsOf('a death-defying climb, finished on [[1953-05-29]]')).toEqual(['event']);
		expect(
			defaultKindsOf('the Vienna-born conductor, born on [[1894-08-28]], came to Zürich on [[1938-03-20]]'),
		).toEqual(['birth', 'event']);
	});

	it('keeps a keyword that a hyphen ties only to a number or to the link', () => {
		expect(defaultKindsOf('born 1907-died [[1987-11-02]]')).toEqual(['death']);
		expect(defaultKindsOf('born-[[1907-04-25]]')).toEqual(['birth']);
	});
});

describe('detectKind after a label', () => {
	it('reads a birthday label as a birth', () => {
		expect(defaultKindsOf('birthday: [[1990-07-04]]')).toEqual(['birth']);
		expect(defaultKindsOf('- **Birthday:** [[1990-07-04]]')).toEqual(['birth']);
		expect(defaultKindsOf('🗓️ день рождения: [[1990-07-04]]')).toEqual(['birth']);
		expect(defaultKindsOf('誕生日：[[1990-07-04]]')).toEqual(['birth']);
		expect(defaultKindsOf("aunt Marta's birthday: [[1990-07-04]]")).toEqual(['birth']);
		expect(kindsOf('день рождения: [[1990-07-04]]')).toEqual(['birth']);
	});

	it('reads a birthday that labels the date without a colon', () => {
		expect(defaultKindsOf('| Birthday | [[1990-07-04]] |')).toEqual(['birth']);
		expect(defaultKindsOf('День рождения — [[1990-07-04]]')).toEqual(['birth']);
		expect(defaultKindsOf('Marta Lind (birthday [[1990-07-04]])')).toEqual(['birth']);
		expect(defaultKindsOf('Марта Линд, день рождения [[1990-07-04]]')).toEqual(['birth']);
		expect(defaultKindsOf('she turns forty this year. birthday - [[1990-07-04]]')).toEqual(['birth']);
		expect(defaultKindsOf('誕生日 [[1990-07-04]]')).toEqual(['birth']);
	});

	it('does not take a birthday for a label when a word or a link leads into it', () => {
		expect(defaultKindsOf("Marta's birthday [[2004-09-30]]")).toEqual(['event']);
		expect(defaultKindsOf('[[marta lind]] birthday [[2004-09-30]]')).toEqual(['event']);
		expect(defaultKindsOf('birthday dinner, [[2004-09-30]]')).toEqual(['event']);
		expect(defaultKindsOf('誕生日は [[2004-09-30]] に祝った')).toEqual(['event']);
	});

	it('reads hyphenated labels and property names word by word', () => {
		expect(defaultKindsOf('date-of-birth:: [[1990-07-04]]')).toEqual(['birth']);
		expect(defaultKindsOf('(death-date:: [[1958-02-10]])')).toEqual(['death']);
		expect(keywordKind('date-of-birth', DEFAULT_KEYWORDS)).toBe('birth');
		expect(keywordKind('birthday', DEFAULT_KEYWORDS)).toBe('birth');
	});

	it('goes by the sentence when what stands before the colon is too long for a label', () => {
		expect(
			defaultKindsOf('what I wrote down on the morning after her birthday: [[2004-09-30]] was a quiet day'),
		).toEqual(['event']);
	});
});

describe('isNavigationLine', () => {
	it('recognizes lines that only link between days', () => {
		expect(isNavigationLine('前日: [[1894-12-07]]')).toBe(true);
		expect(isNavigationLine('当日: **Saturday**, [[1894-12-08]]')).toBe(true);
		expect(isNavigationLine('<< [[2024-01-01]] | [[2024-01-03]] >>')).toBe(true);
		expect(isNavigationLine('Yesterday: [[2024-01-01]] Tomorrow: [[2024-01-03]]')).toBe(true);
	});

	it('keeps lines that say something', () => {
		expect(isNavigationLine('we walked to the lighthouse on [[2012-08-06]] and it rained the whole way back')).toBe(false);
	});
});

describe('hasMeaningfulContent', () => {
	const own = { year: 1894, month: 12, day: 8 };
	const check = (text: string) => hasMeaningfulContent(text.split('\n'), own, parseLinkDate);

	it('is false for a note that only navigates to its neighbours', () => {
		expect(check('前日: [[1894-12-07]]\n当日: **Saturday**, [[1894-12-08]]\n翌日: [[1894-12-09]]\n\n')).toBe(false);
		expect(check('---\ntags: daily\n---\n前日: [[1894-12-07]]\n')).toBe(false);
		expect(check('')).toBe(false);
	});

	it("does not count the plugin's own code block as content", () => {
		expect(check('前日: [[1894-12-07]]\n\n```recurrent-dates\n```\n')).toBe(false);
		expect(check('前日: [[1894-12-07]]\n```recurrent-dates\ndate: 12-08\n```')).toBe(false);
		expect(check('~~~recurrent-dates\n~~~')).toBe(false);
	});

	it('still counts other code blocks and text around the own block', () => {
		expect(check('```js\nconsole.log(1)\n```')).toBe(true);
		expect(check('```recurrent-dates\n```\nwent for a run')).toBe(true);
	});

	it('is true once the note says anything else', () => {
		expect(check('前日: [[1894-12-07]]\nread about approximation theory')).toBe(true);
		expect(check('前日: [[1894-12-07]]\n- [ ] [[some note]]')).toBe(true);
		expect(check('see also [[1821-05-16]]')).toBe(true);
	});
});
