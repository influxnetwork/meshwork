/** Checks that data read from a maker's file has the shape of definitions, naming what is wrong. */
import { DEVICE_TYPES } from '../../types';
import { definitionKey, makerSlug } from './key';
import type { MakerFile } from './types';

/** Longest regular expression accepted on a description. */
const MAX_PATTERN = 200;
/** Largest number the IANA registry of enterprise numbers can hold. */
const MAX_ENTERPRISE = 4294967295;
/** Numbers separated by dots, none written with leading zeros, as an identity is counted from the maker's number. */
const NUMBERS = /^(0|[1-9]\d*)(\.(0|[1-9]\d*))*$/;
/** A whole identity as a device gives it, with or without a leading dot. */
const IDENTITY = /^\.?\d+(\.\d+)*$/;
/** A group that repeats and is itself repeated: on a long text such a pattern can take very long to fail. */
const REPEATED_REPEAT = /\([^()]*[+*][^()]*\)[+*{]/;
const FILE_FIELDS = ['maker', 'enterprise', 'definitions'];
const DEFINITION_FIELDS = ['id', 'name', 'identity', 'description', 'type', 'system', 'status', 'sources', 'examples', 'notClaimed'];
const EXAMPLE_FIELDS = ['identity', 'description', 'type', 'system'];
const READING_FIELDS = ['identity', 'description'];
/** Lower-case words joined by hyphens. */
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const KNOWN_TYPES = new Set<string>(DEVICE_TYPES);
const STATUSES = new Set<unknown>(['confirmed', 'documented']);

type Fields = Record<string, unknown>;
/** Stops the check, saying why. */
type Fail = (why: string) => never;

const isObject = (x: unknown): x is Fields => typeof x === 'object' && x !== null && !Array.isArray(x);
const isText = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;
const isList = (x: unknown): x is unknown[] => Array.isArray(x) && x.length > 0;

/** Stops the check when the data holds a field that is not one of those known: a misspelt field would go unseen. */
function checkFields(x: Fields, known: string[], fail: Fail): void {
  const unknown = Object.keys(x).find((key) => !known.includes(key));
  if (unknown !== undefined) fail(`unknown field "${unknown}"`);
}

/**
 * True when the text is a regular expression the definitions accept: of a bounded length, not
 * starting with "@" (which the engine reads as the name of a pattern), and with no repeated
 * group that itself repeats.
 */
function isPattern(x: unknown): boolean {
  if (!isText(x) || x.length > MAX_PATTERN || x.startsWith('@') || REPEATED_REPEAT.test(x)) return false;
  try {
    new RegExp(x, 'i');
    return true;
  } catch {
    return false;
  }
}

function checkIdentity(d: Fields, hasMakerNumber: boolean, fail: Fail): void {
  if (d.identity === undefined) return;
  if (!hasMakerNumber) fail('"identity" is counted from the maker\'s number, which this file does not give');
  if (!isList(d.identity) || !d.identity.every((x) => typeof x === 'string' && NUMBERS.test(x))) fail('"identity" needs a list of numbers separated by dots, counted from the maker\'s number');
}

function checkDescription(d: Fields, hasMakerNumber: boolean, fail: Fail): void {
  const { description } = d;
  if (description === undefined) {
    if (!hasMakerNumber) fail('a file with no maker\'s number needs "description.has" on every definition');
    return;
  }
  if (!isObject(description) || Object.keys(description).some((k) => k !== 'has' && k !== 'lacks')) fail('"description" holds "has", "lacks" or both');
  const lists = [description.has, description.lacks].filter((x) => x !== undefined);
  if (lists.length === 0) fail('"description" holds "has", "lacks" or both');
  if (!lists.every((list) => isList(list) && list.every(isPattern)))
    fail(`"description" needs lists of regular expressions of at most ${MAX_PATTERN} characters, not starting with "@" and with no repeated group that repeats`);
  if (!hasMakerNumber && description.has === undefined) fail('a file with no maker\'s number needs "description.has" on every definition');
}

function checkConclusion(d: Fields, fail: Fail): void {
  if (d.type === undefined && d.system === undefined) fail('it gives neither a type nor a system');
  if (d.type !== undefined && !(typeof d.type === 'string' && KNOWN_TYPES.has(d.type))) fail(`unknown device type "${String(d.type)}"`);
  if (d.system !== undefined && !isText(d.system)) fail('"system" must be a name');
}

/** Checks one reading of an example: an identity, a description or both. */
function checkReading(x: unknown, list: string, fail: Fail): asserts x is Fields {
  if (!isObject(x) || (x.identity === undefined && x.description === undefined)) fail(`every entry of "${list}" needs an identity, a description or both`);
  const r = x as Fields;
  checkFields(r, list === 'examples' ? EXAMPLE_FIELDS : READING_FIELDS, fail);
  if (r.identity !== undefined && !(typeof r.identity === 'string' && IDENTITY.test(r.identity))) fail(`an identity in "${list}" is not numbers separated by dots`);
  if (r.description !== undefined && !isText(r.description)) fail(`a description in "${list}" is empty`);
}

function checkExamples(d: Fields, fail: Fail): void {
  if (!isList(d.examples)) fail('it needs at least one example');
  for (const example of d.examples as unknown[]) {
    checkReading(example, 'examples', fail);
    if (example.type === undefined && example.system === undefined) fail('every example expects a type, a system or both');
  }
  if (d.notClaimed !== undefined && !isList(d.notClaimed)) fail('"notClaimed" needs at least one reading');
  for (const other of (d.notClaimed as unknown[] | undefined) ?? []) checkReading(other, 'notClaimed', fail);
  if (d.description !== undefined && d.notClaimed === undefined) fail('a definition that looks at the description needs a reading in "notClaimed" it must not recognise');
}

/** Checks one definition of the maker `maker`, naming it "maker/id" in what it throws. */
function checkDefinition(x: unknown, maker: string, hasMakerNumber: boolean): string {
  const id = isObject(x) && typeof x.id === 'string' ? x.id : '?';
  const fail: Fail = (why) => {
    throw new Error(`Definition ${definitionKey({ maker }, { id })}: ${why}`);
  };
  if (!isObject(x) || !ID.test(id)) fail('it needs an id of lower-case words joined by hyphens');
  const d = x as Fields;
  checkFields(d, DEFINITION_FIELDS, fail);
  if (!isText(d.name)) fail('it needs a name');
  checkIdentity(d, hasMakerNumber, fail);
  checkDescription(d, hasMakerNumber, fail);
  checkConclusion(d, fail);
  if (!STATUSES.has(d.status)) fail('"status" is "confirmed" (seen on a device) or "documented"');
  if (!isList(d.sources) || !d.sources.every(isText)) fail('it needs at least one source');
  checkExamples(d, fail);
  return id;
}

/**
 * Checks a maker's file and returns it typed. Throws, naming the maker and the definition, when
 * a field is missing or malformed, a regular expression does not compile, two definitions share
 * an id, or a definition has no example.
 */
export function checkMakerFile(input: unknown): MakerFile {
  if (!isObject(input) || !isText(input.maker) || !makerSlug(input.maker)) throw new Error('A file of definitions needs the name of its maker, with a letter or a digit in it');
  const { maker, enterprise, definitions } = input;
  const failFile: Fail = (why) => {
    throw new Error(`Definitions of ${maker}: ${why}`);
  };
  checkFields(input, FILE_FIELDS, failFile);
  if (enterprise !== undefined && !(Number.isInteger(enterprise) && (enterprise as number) > 0 && (enterprise as number) <= MAX_ENTERPRISE)) failFile(`the maker's number must be a whole number from 1 to ${MAX_ENTERPRISE}`);
  if (!isList(definitions)) throw new Error(`Definitions of ${maker}: it needs at least one definition`);
  const seen = new Set<string>();
  for (const definition of definitions) {
    const id = checkDefinition(definition, maker, enterprise !== undefined);
    if (seen.has(id)) throw new Error(`Definition ${definitionKey({ maker }, { id })}: the id is used twice`);
    seen.add(id);
  }
  return input as unknown as MakerFile;
}

/**
 * Checks the files of every maker and returns them typed. Besides what `checkMakerFile` refuses,
 * throws when two files are of makers whose names give the same file name: their definitions
 * would bear the same keys.
 */
export function checkDefinitions(inputs: readonly unknown[]): MakerFile[] {
  const files = inputs.map((input) => checkMakerFile(input));
  const seen = new Set<string>();
  for (const { maker } of files) {
    const slug = makerSlug(maker);
    if (seen.has(slug)) throw new Error(`Definitions of ${maker}: another file is of a maker named alike (${slug})`);
    seen.add(slug);
  }
  return files;
}
