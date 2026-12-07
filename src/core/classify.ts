// ABOUTME: Reads the line around a date link to decide what the date means:
// ABOUTME: a birth, a death, plain navigation between daily notes, or bookkeeping to skip.

import { CODE_BLOCK_LANGUAGE } from './constants';
import { daysBetween, type DayDate } from './dates';

export type RefKind = 'birth' | 'death' | 'event';

/** Where a link sits on its line: 0-based start column and the column just past it. */
export interface Span {
	col: number;
	endCol: number;
}

export interface DateSpan extends Span {
	date: DayDate;
}

export interface KeywordSets {
	birth: string[];
	death: string[];
}

/** The keywords the plugin starts with: English, Russian and Japanese. */
export const DEFAULT_KEYWORDS: KeywordSets = {
	birth: ['born', 'birth', 'birthday', 'родился', 'родилась', 'рождение', 'рождения', '生まれ', '誕生'],
	death: [
		'died',
		'death',
		'умер',
		'умерла',
		'скончался',
		'скончалась',
		'смерть',
		'смерти',
		'погиб',
		'погибла',
		'死去',
		'逝去',
	],
};

/**
 * A line in a daily note that links only to its own or neighbouring days and
 * carries at most this many other letters or digits is treated as navigation
 * ("yesterday / today / tomorrow"), not as something that happened.
 */
export const NAV_LINE_MAX_OTHER_CHARS = 24;

const MIN_LIFESPAN_DAYS = 365;
const MAX_LIFESPAN_DAYS = 125 * 366;
const MAX_LABEL_LENGTH = 40;

const WIKILINK = /!?\[\[([^\]\n]+?)\]\]/g;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const LETTERS_AND_DIGITS = /[\p{L}\p{N}]/gu;
const OWN_BLOCK_OPEN = new RegExp(`^\\s*(\`{3,}|~{3,})\\s*${CODE_BLOCK_LANGUAGE}\\s*$`);
const RANGE_JOINER = /^\s*[-‐-―−]\s*$/;
// Keywords in scripts that separate words with spaces get whole-word matching.
// Others (Japanese, Chinese) are matched as plain substrings.
const SPACED_SCRIPT = /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}\s.'’-]+$/u;
// A hyphen between letters joins them into one word, as in "Vienna-born".
const HYPHEN = /[-‐‑]/;
const LETTER = /\p{L}/u;
const WHITESPACE = /\s/;
const ALL_DIGITS = /^\p{N}+$/u;
// Marks that end a sentence wherever they stand, and marks that do so before a space.
const FULL_WIDTH_STOP = /[。！？]/;
const STOP_BEFORE_SPACE = /[.!?…]/;
/**
 * Names of the day that comes round every year. In a sentence they say that
 * something fell on a birthday, not that someone was born on the linked date.
 * Each covers the default birth keyword it contains, in the forms that
 * keyword is found in; the phrase itself is the first group.
 */
const BIRTHDAY_PHRASES = [
	/(birthdays?)/gu,
	/(?:^|[^\p{L}\p{N}])(д(?:ень|ня|ню|н[её]м|не|ни|ней|ням|нями|нях)\s+(?:(?:моего|твоего|своего|нашего|вашего|его|её|ее|их)\s+)?рождения)/gu,
	/(誕生日)/gu,
];

/** Lowercases a label and strips list markers, emphasis and decoration around it. */
export function normalizeLabel(raw: string): string {
	return raw
		.replace(/[*_=~`]/g, '')
		.replace(/^[^\p{L}\p{N}]+/u, '')
		.replace(/[^\p{L}\p{N}]+$/u, '')
		.replace(/\s+/g, ' ')
		.toLowerCase();
}

/**
 * The label of a `label: [[link]]` line, normalized, or null when the link is
 * not directly preceded by a label and a colon.
 */
export function labelBefore(line: string, col: number): string | null {
	const before = line.slice(0, col);
	const match = /^(.*)[:：][\s*_=~"'“«(]*$/.exec(before);
	if (!match) return null;
	const label = normalizeLabel(match[1] ?? '');
	if (label.length === 0 || label.length > MAX_LABEL_LENGTH) return null;
	return label;
}

/**
 * Whether the text from `index` to `end` is tied to a neighbouring word by a
 * hyphen. A number does not tie: in "1907-died" the keyword is its own word.
 */
function isHyphenated(haystack: string, index: number, end: number): boolean {
	const tiedBefore = HYPHEN.test(haystack.charAt(index - 1)) && LETTER.test(haystack.charAt(index - 2));
	const tiedAfter = HYPHEN.test(haystack.charAt(end)) && LETTER.test(haystack.charAt(end + 1));
	return tiedBefore || tiedAfter;
}

/**
 * Last place the keyword stands in `haystack`, or -1. With `ownWord`, half of
 * a hyphenated word such as "Vienna-born" does not count.
 */
function lastKeywordIndex(haystack: string, keyword: string, ownWord: boolean): number {
	if (keyword.length === 0) return -1;
	const wholeWord = SPACED_SCRIPT.test(keyword);
	let from = haystack.length;
	while (from >= 0) {
		const index = haystack.lastIndexOf(keyword, from);
		if (index < 0) return -1;
		if (!wholeWord) return index;
		const end = index + keyword.length;
		const before = index > 0 ? haystack.charAt(index - 1) : '';
		const after = haystack.charAt(end);
		const standsAlone = !LETTER_OR_DIGIT.test(before) && !LETTER_OR_DIGIT.test(after);
		if (standsAlone && !(ownWord && isHyphenated(haystack, index, end))) return index;
		from = index - 1;
	}
	return -1;
}

interface KeywordHit {
	kind: RefKind;
	index: number;
	end: number;
}

/** The keyword closest to the end of `haystack`, which has to be lowercase already. */
function nearestKeyword(haystack: string, keywords: KeywordSets, ownWord: boolean): KeywordHit | null {
	const groups: Array<[RefKind, string[]]> = [
		['birth', keywords.birth],
		['death', keywords.death],
	];
	let best: KeywordHit | null = null;
	for (const [kind, list] of groups) {
		for (const raw of list) {
			const keyword = raw.trim().toLowerCase();
			const index = lastKeywordIndex(haystack, keyword, ownWord);
			if (index < 0) continue;
			const end = index + keyword.length;
			if (!best || end > best.end) best = { kind, index, end };
		}
	}
	return best;
}

/**
 * Kind named by the keyword closest to the end of `text`, if any keyword
 * appears. This is how a label or a property name is read: word by word, with
 * nothing asked of the text around the keyword.
 */
export function keywordKind(text: string, keywords: KeywordSets): RefKind | null {
	return nearestKeyword(text.toLowerCase(), keywords, false)?.kind ?? null;
}

/**
 * Whether the full stop at `at` closes a sentence. After one or two letters it
 * is taken for an abbreviation or an initial ("St. Gallen"), and after digits
 * for part of a number or a date ("10. 2. 1958").
 */
function closesSentence(text: string, at: number): boolean {
	if (text.charAt(at - 1) === '.') return true;
	let start = at;
	while (start > 0 && LETTER_OR_DIGIT.test(text.charAt(start - 1))) start--;
	const word = text.slice(start, at);
	if (word.length === 0) return true;
	if (ALL_DIGITS.test(word)) return false;
	return word.length > 2;
}

/** Where the last sentence of `text` begins: just past the last mark that ends one. */
function lastSentenceStart(text: string): number {
	for (let i = text.length - 1; i >= 0; i--) {
		const char = text.charAt(i);
		if (FULL_WIDTH_STOP.test(char)) return i + 1;
		if (!STOP_BEFORE_SPACE.test(char) || !WHITESPACE.test(text.charAt(i + 1))) continue;
		if (char !== '.' || closesSentence(text, i)) return i + 1;
	}
	return 0;
}

/** The phrase naming a birthday that the keyword found at `hit` is part of, if it is. */
function birthdayPhraseAround(text: string, hit: KeywordHit): Span | null {
	for (const phrase of BIRTHDAY_PHRASES) {
		for (const match of text.matchAll(phrase)) {
			const endCol = (match.index ?? 0) + match[0].length;
			const col = endCol - (match[1] ?? '').length;
			if (col <= hit.index && hit.end <= endCol) return { col, endCol };
		}
	}
	return null;
}

/**
 * Whether a phrase is used the way a label is: no word leads into it, and
 * nothing but punctuation stands between it and the link at the end of `text`.
 */
function standsAsLabel(text: string, phrase: Span): boolean {
	const before = text.slice(0, phrase.col).trimEnd();
	const wordLeadsIn = LETTER_OR_DIGIT.test(before.charAt(before.length - 1));
	const wordFollows = LETTER_OR_DIGIT.test(text.slice(phrase.endCol));
	return !wordLeadsIn && !wordFollows;
}

/**
 * Kind named by a keyword in the text that leads up to a date link.
 *
 * The keyword has to stand in the sentence the link is in, and the one nearest
 * the link decides. After a `label:` the label is taken at its word. Running
 * text is read more strictly: half of a hyphenated word is not a keyword, and
 * a birthday is an occasion ("sent for her birthday on ..."), which says
 * nothing about the linked date being a birth, unless the phrase stands there
 * as a label does ("Birthday | ...").
 */
function keywordBefore(leadUp: string, keywords: KeywordSets, labelled: boolean): RefKind | null {
	const lower = leadUp.toLowerCase();
	// What a link shows is not wording of the sentence around it: a link counts as one word.
	const plain = lower.replace(WIKILINK, (link) => 'x'.repeat(link.length));
	const start = lastSentenceStart(plain);
	const sentence = lower.slice(start);
	const hit = nearestKeyword(sentence, keywords, !labelled);
	if (!hit) return null;
	if (!labelled && hit.kind === 'birth') {
		const phrase = birthdayPhraseAround(sentence, hit);
		if (phrase && !standsAsLabel(plain.slice(start), phrase)) return null;
	}
	return hit.kind;
}

function isLifespan(from: DayDate, to: DayDate): boolean {
	const days = daysBetween(from, to);
	return days >= MIN_LIFESPAN_DAYS && days <= MAX_LIFESPAN_DAYS;
}

/**
 * Decides what a date link means from its own line.
 *
 * Keywords win: the nearest "born"/"died"-style word between the previous date
 * link and this one, in the same sentence as this one. Without a keyword, two
 * date links joined by a dash and 1 to 125 years apart read as a lifespan, so
 * the first is a birth and the second a death. Anything else is a plain event.
 */
export function detectKind(
	line: string,
	target: Span,
	dateSpans: DateSpan[],
	keywords: KeywordSets,
	lifespanPairs: boolean,
): RefKind {
	const sorted = [...dateSpans].sort((a, b) => a.col - b.col);
	const at = sorted.findIndex((span) => span.col === target.col);
	const prev = at > 0 ? sorted[at - 1] : undefined;
	const self = at >= 0 ? sorted[at] : undefined;
	const next = at >= 0 ? sorted[at + 1] : undefined;

	const leadUp = line.slice(prev ? prev.endCol : 0, target.col);
	const labelled = labelBefore(line, target.col) !== null;
	const byKeyword = keywordBefore(leadUp, keywords, labelled);
	if (byKeyword) return byKeyword;

	if (lifespanPairs && self) {
		if (
			next &&
			RANGE_JOINER.test(line.slice(self.endCol, next.col)) &&
			isLifespan(self.date, next.date)
		) {
			return 'birth';
		}
		if (
			prev &&
			RANGE_JOINER.test(line.slice(prev.endCol, self.col)) &&
			isLifespan(prev.date, self.date)
		) {
			return 'death';
		}
	}
	return 'event';
}

/** Every wikilink on the line that points to a dated note, with its columns. */
export function findDateSpans(
	line: string,
	parseLinkDate: (linkTarget: string) => DayDate | null,
): DateSpan[] {
	const spans: DateSpan[] = [];
	for (const match of line.matchAll(WIKILINK)) {
		const target = (match[1] ?? '').split('|')[0] ?? '';
		const date = parseLinkDate(target);
		if (!date) continue;
		const col = match.index ?? 0;
		spans.push({ col, endCol: col + match[0].length, date });
	}
	return spans;
}

/** True when the line has little text besides its links. */
export function isNavigationLine(line: string): boolean {
	const withoutLinks = line.replace(WIKILINK, ' ');
	const others = withoutLinks.match(LETTERS_AND_DIGITS);
	return (others?.length ?? 0) <= NAV_LINE_MAX_OTHER_CHARS;
}

function stripFrontmatter(lines: string[]): string[] {
	if (lines[0]?.trim() !== '---') return lines;
	for (let i = 1; i < lines.length; i++) {
		if (lines[i]?.trim() === '---') return lines.slice(i + 1);
	}
	return lines;
}

/** Drops this plugin's own code blocks, which say nothing about the day. */
function withoutOwnBlocks(lines: string[]): string[] {
	const kept: string[] = [];
	let fence: string | null = null;
	for (const line of lines) {
		if (fence === null) {
			const open = OWN_BLOCK_OPEN.exec(line);
			if (open) fence = open[1] ?? '';
			else kept.push(line);
			continue;
		}
		const text = line.trim();
		const closes = text.length >= fence.length && [...text].every((char) => char === fence?.charAt(0));
		if (closes) fence = null;
	}
	return kept;
}

/**
 * Whether a dated note holds anything beyond navigation to neighbouring days.
 * A daily note that only says "yesterday / today / tomorrow", with or without
 * this plugin's own list embedded, is not worth listing as something written
 * on that day.
 */
export function hasMeaningfulContent(
	lines: string[],
	ownDate: DayDate,
	parseLinkDate: (linkTarget: string) => DayDate | null,
): boolean {
	for (const line of withoutOwnBlocks(stripFrontmatter(lines))) {
		if (line.trim().length === 0) continue;
		const links = [...line.matchAll(WIKILINK)];
		if (links.length === 0) return true;
		const allNeighbours = links.every((match) => {
			const target = (match[1] ?? '').split('|')[0] ?? '';
			const date = parseLinkDate(target);
			return date !== null && Math.abs(daysBetween(ownDate, date)) <= 1;
		});
		if (!allNeighbours || !isNavigationLine(line)) return true;
	}
	return false;
}
