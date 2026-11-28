// ABOUTME: The note an embedded block sits in. A block is built once and stays on
// ABOUTME: screen while its note is renamed or moved, so it has to follow the note.

import { noteNameOf, type DateParser, type DayDate } from './dates';

export class BlockHost {
	private current: string;

	constructor(path: string) {
		this.current = path;
	}

	/** Vault path of the note, as it is now. */
	get path(): string {
		return this.current;
	}

	/**
	 * Takes a rename reported by the vault and returns true when it was this
	 * block's note. A renamed folder is reported once more for each note in it,
	 * so only an exact match counts.
	 */
	follow(oldPath: string, newPath: string): boolean {
		if (oldPath !== this.current) return false;
		this.current = newPath;
		return true;
	}

	/**
	 * The date the note is named after, or null. It is read from the name
	 * itself, so it is known the moment the block exists, before the vault
	 * index has caught up with a note that was just created or renamed.
	 */
	ownDate(parse: DateParser): DayDate | null {
		return parse(noteNameOf(this.current));
	}
}
