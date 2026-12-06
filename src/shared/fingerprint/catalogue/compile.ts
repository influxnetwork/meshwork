/** Turns the definitions of every maker into the rules the engine runs, the most specific first. */
import type { Condition, Rule, RuleSet } from '../types';
import { definitionKey, makerSlug } from './key';
import type { Definition, DefinitionStatus, MakerFile } from './types';

/** Where every maker's number hangs: an identity is this, the maker's number, then the maker's own numbers. */
const ENTERPRISES = '1.3.6.1.4.1';

/** A definition seen on a real device outranks any written from documentation. */
const CONFIDENCE: Record<DefinitionStatus, number> = { confirmed: 0.95, documented: 0.8 };

/**
 * What the identity of a device must start with to be of a definition: any of these, written in
 * full. The whole of the maker when the definition lists none; undefined when the file has no
 * maker's number, and so any identity will do.
 */
export function identityStarts(file: MakerFile, d: Definition): string[] | undefined {
  if (file.enterprise === undefined) return undefined;
  const maker = `${ENTERPRISES}.${file.enterprise}`;
  return d.identity?.length ? d.identity.map((numbers) => `${maker}.${numbers}`) : [maker];
}

/** The test on the identity: any of the starts the definition accepts. */
function identityCondition(file: MakerFile, d: Definition): Condition | undefined {
  const any = identityStarts(file, d)?.map((objectId): Condition => ({ objectId }));
  if (!any) return undefined;
  return any.length === 1 ? any[0] : { any };
}

/** Everything a reading must meet: the identity, every pattern the description has and none it lacks. */
function condition(file: MakerFile, d: Definition): Condition {
  const identity = identityCondition(file, d);
  const found = (d.description?.has ?? []).map((text): Condition => ({ text }));
  const absent = (d.description?.lacks ?? []).map((text): Condition => ({ not: { text } }));
  const all = [...(identity ? [identity] : []), ...found, ...absent];
  return all.length === 1 ? (all[0] as Condition) : { all };
}

/** The rule of one definition: its key as id, and its type and system as conclusions with one reason. */
function rule(file: MakerFile, d: Definition): Rule {
  const confidence = CONFIDENCE[d.status];
  const why = `identified over SNMP as ${d.name}${d.status === 'documented' ? ' (from documentation)' : ''}`;
  return {
    id: definitionKey(file, d),
    when: condition(file, d),
    ...(d.type ? { type: { is: d.type, confidence, why } } : {}),
    ...(d.system ? { os: { is: d.system, confidence, why } } : {}),
  };
}

/** How many numbers of the maker's the shortest identity of a definition fixes; none fixes zero. */
const numbersFixed = (d: Definition): number => Math.min(...(d.identity?.length ? d.identity.map((numbers) => numbers.split('.').length) : [0]));

/** How many patterns the description must have, and how many it must lack. */
const has = (d: Definition): number => d.description?.has?.length ?? 0;
const lacks = (d: Definition): number => d.description?.lacks?.length ?? 0;

/** Order of two makers' file names; plain comparison, the same on every computer. */
const byName = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The rules of every definition. The engine keeps the earlier of two rules of equal confidence,
 * so the order settles which definition wins among those of one status: the one fixing more
 * numbers of the identity (the shortest it lists counts), then the one with more patterns the
 * description must have, then more it must lack, then by maker and by place in the file.
 */
export function definitionRules(files: readonly MakerFile[], version: string): RuleSet {
  const listed = files.flatMap((file) => file.definitions.map((d, place) => ({ file, d, place, maker: makerSlug(file.maker) })));
  listed.sort((a, b) => numbersFixed(b.d) - numbersFixed(a.d) || has(b.d) - has(a.d) || lacks(b.d) - lacks(a.d) || byName(a.maker, b.maker) || a.place - b.place);
  return { version, rules: listed.map(({ file, d }) => rule(file, d)) };
}
