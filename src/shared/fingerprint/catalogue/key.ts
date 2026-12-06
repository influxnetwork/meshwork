/** Names a definition across every maker's file. */
import type { Definition, MakerFile } from './types';

/** A maker's name as lower-case words joined by hyphens: "TP-Link" gives "tp-link". Its file bears this name. */
export const makerSlug = (maker: string): string =>
  maker
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** The key of a definition, "maker/id": the id of its rule, and how messages name it. */
export const definitionKey = (file: Pick<MakerFile, 'maker'>, definition: Pick<Definition, 'id'>): string => `${makerSlug(file.maker)}/${definition.id}`;
