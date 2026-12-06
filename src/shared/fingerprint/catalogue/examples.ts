/** Runs the examples every definition carries against the verdicts the whole set of definitions gives. */
import type { Verdict } from '../types';
import { identityStarts } from './compile';
import { definitionKey } from './key';
import type { Definition, DefinitionExample, MakerFile, Reading } from './types';

/** The verdict on what a device gives about itself over SNMP. */
export type Judge = (read: { sysObjectId?: string; sysDescr?: string }) => Verdict;

const show = (r: Reading): string => [r.identity, r.description ? `"${r.description}"` : undefined].filter(Boolean).join(' ');
const asRead = (r: Reading) => ({ sysObjectId: r.identity, sysDescr: r.description });

/** What is wrong with the verdict on one example of the definition `key`; undefined when it is as expected. */
function exampleFault(key: string, example: DefinitionExample, judge: Judge): string | undefined {
  const verdict = judge(asRead(example));
  if (!verdict.matched.includes(key)) return `does not recognise ${show(example)}`;
  if (example.type && verdict.type !== example.type) return `${show(example)} is given the type ${verdict.type}, not ${example.type}`;
  if (example.system && verdict.os !== example.system) return `${show(example)} is given the system ${verdict.os ?? 'none'}, not ${example.system}`;
  return undefined;
}

/** True when the identity of a reading is one the definition accepts, whatever its description says. */
function identityFits(file: MakerFile, d: Definition, reading: Reading): boolean {
  const starts = identityStarts(file, d);
  if (!starts) return true;
  const given = reading.identity?.replace(/^\./, '');
  return given !== undefined && starts.some((start) => given === start || given.startsWith(`${start}.`));
}

/**
 * What is wrong with the counter-examples of a definition: each one it recognises, and, when it
 * looks at the description, the lack of one with an identity it accepts. Only such a reading shows
 * that the description tells the device from another of the same identity.
 */
function counterExampleFaults(file: MakerFile, d: Definition, key: string, judge: Judge): string[] {
  const others = d.notClaimed ?? [];
  const faults = others.filter((other) => judge(asRead(other)).matched.includes(key)).map((other) => `must not recognise ${show(other)}`);
  if (d.description && !others.some((other) => identityFits(file, d, other))) faults.push('needs a reading in "notClaimed" with an identity it accepts, to show the description tells it apart');
  return faults;
}

/**
 * Every example that does not give what it expects, and every fault of the counter-examples,
 * each as one line naming the definition. Run against all the definitions together,
 * so one definition taking the device of another shows. Empty when all is well.
 */
export function exampleFailures(files: readonly MakerFile[], judge: Judge): string[] {
  const failures: string[] = [];
  for (const file of files) {
    for (const d of file.definitions) {
      const key = definitionKey(file, d);
      const faults = d.examples.map((example) => exampleFault(key, example, judge)).filter((fault) => fault !== undefined);
      failures.push(...[...faults, ...counterExampleFaults(file, d, key, judge)].map((fault) => `${key}: ${fault}`));
    }
  }
  return failures;
}
